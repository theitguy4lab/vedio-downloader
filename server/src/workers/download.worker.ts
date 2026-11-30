import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import { DownloadJob, IDownloadJobDocument } from '../models/downloadJob.model.js';
import { MediaFile } from '../models/mediaFile.model.js';
import { User } from '../models/user.model.js';
import { StorageService } from '../services/storage.service.js';
import { SocketService } from '../services/socket.service.js';
import { TranscodeService } from '../services/transcode.service.js';
import { validateSafeUrl } from '../utils/urlValidator.js';
import { env } from '../config/env.js';

export class DownloadWorker {
  public static async processJob(
    job: IDownloadJobDocument,
    abortSignal?: AbortSignal
  ): Promise<void> {
    const rawDownloadedPath = StorageService.getTempFilePath(job.selectedFormat.container);
    let finalProcessingPath = rawDownloadedPath;
    let finalContainer = job.selectedFormat.container.toLowerCase();
    const userId = job.userId.toString();
    const jobId = job._id.toString();

    try {
      // 1. Transition state: processing -> downloading
      job.status = 'downloading';
      job.progress = {
        percentage: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        speed: 0,
        eta: 0,
      };
      await job.save();

      // Emit download:started event
      SocketService.emitToUser(userId, 'download:started', {
        jobId,
        status: 'downloading',
      });

      // 2. Validate URL safety before connecting
      const validated = await validateSafeUrl(job.originalUrl);

      // 3. Initiate HTTP download stream
      const response = await fetch(validated.parsedUrl.toString(), {
        signal: abortSignal,
        headers: {
          'User-Agent': 'VideoDownloader/1.0 (+https://videodownloader.local)',
        },
      });

      if (!response.ok || !response.body) {
        throw new Error(`Remote server responded with HTTP ${response.status} ${response.statusText}`);
      }

      const contentLengthHeader = response.headers.get('content-length');
      const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;
      job.progress.totalBytes = totalBytes;

      if (totalBytes > env.MAX_FILE_SIZE_BYTES) {
        throw new Error(
          `File size (${totalBytes} bytes) exceeds maximum allowed limit (${env.MAX_FILE_SIZE_BYTES} bytes)`
        );
      }

      // 4. Stream response body to disk while tracking progress
      const fileWriteStream = fs.createWriteStream(rawDownloadedPath);
      let downloadedBytes = 0;
      let lastTime = Date.now();
      let lastBytes = 0;
      let lastDbUpdate = Date.now();

      // Convert Web ReadableStream to Node.js Readable
      const nodeReadable = Readable.fromWeb(response.body as any);

      nodeReadable.on('data', (chunk: Buffer) => {
        downloadedBytes += chunk.length;

        if (downloadedBytes > env.MAX_FILE_SIZE_BYTES) {
          nodeReadable.destroy(new Error('Download exceeded maximum file size limit'));
          return;
        }

        const now = Date.now();
        // Update speed and progress metrics every 400ms
        if (now - lastDbUpdate >= 400) {
          const timeDiffSec = (now - lastTime) / 1000;
          const bytesDiff = downloadedBytes - lastBytes;
          const currentSpeed = timeDiffSec > 0 ? Math.round(bytesDiff / timeDiffSec) : 0;

          const percentage =
            totalBytes > 0
              ? Math.min(85, Math.round((downloadedBytes / totalBytes) * 100))
              : 0;

          const remainingBytes = totalBytes > downloadedBytes ? totalBytes - downloadedBytes : 0;
          const eta = currentSpeed > 0 ? Math.round(remainingBytes / currentSpeed) : 0;

          job.progress.percentage = percentage;
          job.progress.downloadedBytes = downloadedBytes;
          job.progress.speed = currentSpeed;
          job.progress.eta = eta;

          // Non-blocking save to MongoDB
          job.save().catch(() => {});

          // Emit real-time progress via WebSocket
          SocketService.emitToUser(userId, 'download:progress', {
            jobId,
            status: 'downloading',
            percentage,
            downloadedBytes,
            totalBytes,
            speed: currentSpeed,
            eta,
          });

          lastTime = now;
          lastBytes = downloadedBytes;
          lastDbUpdate = now;
        }
      });

      await pipeline(nodeReadable, fileWriteStream);

      // Check if job was cancelled while downloading
      const currentJob = await DownloadJob.findById(job._id);
      if (currentJob?.status === 'cancelled') {
        await StorageService.deleteFile(rawDownloadedPath);
        return;
      }

      // 5. Media Transcoding Stage (FFmpeg)
      const isAudioExtraction =
        job.selectedFormat.audioOnly || job.selectedFormat.container === 'mp3';
      const isMp4Remux =
        job.selectedFormat.container === 'mp4' && !isAudioExtraction;

      let thumbnailPath = '';

      if (isAudioExtraction) {
        job.status = 'converting';
        job.progress.percentage = 90;
        await job.save();

        SocketService.emitToUser(userId, 'download:progress', {
          jobId,
          status: 'converting',
          percentage: 90,
          speed: 0,
          eta: 5,
        });

        const audioOutPath = StorageService.getTempFilePath('mp3');
        await TranscodeService.extractAudio(rawDownloadedPath, audioOutPath, '320k', (pct) => {
          job.progress.percentage = 90 + Math.round((pct / 100) * 8);
          job.save().catch(() => {});
        });

        // Clean up raw source file
        await StorageService.deleteFile(rawDownloadedPath);
        finalProcessingPath = audioOutPath;
        finalContainer = 'mp3';

        SocketService.emitToUser(userId, 'conversion:completed', {
          jobId,
          targetFormat: 'mp3',
        });
      } else if (isMp4Remux) {
        // Try generating thumbnail before remuxing or finalizing
        const thumbFilename = `thumb_${job._id}.jpg`;
        const thumbFolder = path.resolve(process.cwd(), env.STORAGE_DIR, 'media', userId, 'thumbs');
        thumbnailPath = await TranscodeService.generateThumbnail(
          rawDownloadedPath,
          thumbFolder,
          thumbFilename
        );
      }

      // 6. Promote temp file to permanent user storage
      const promoted = await StorageService.promoteTempToMedia(
        finalProcessingPath,
        userId,
        finalContainer
      );

      // 7. Create MediaFile record in MongoDB
      const mediaFile = await MediaFile.create({
        userId: job.userId,
        jobId: job._id,
        title: job.mediaInfo.title || 'Downloaded Media',
        originalFilename: `${job.mediaInfo.title || 'media'}.${finalContainer}`,
        storageKey: promoted.storageKey,
        container: finalContainer,
        mimeType:
          finalContainer === 'mp3'
            ? 'audio/mpeg'
            : response.headers.get('content-type') || 'application/octet-stream',
        fileSizeBytes: promoted.fileSizeBytes,
        thumbnailPath: thumbnailPath || undefined,
      });

      // 8. Update User storage quota
      await User.findByIdAndUpdate(job.userId, {
        $inc: { storageUsageBytes: promoted.fileSizeBytes },
      });

      // 9. Mark job completed
      job.status = 'completed';
      job.resultFileId = mediaFile._id;
      job.progress = {
        percentage: 100,
        downloadedBytes: promoted.fileSizeBytes,
        totalBytes: promoted.fileSizeBytes,
        speed: 0,
        eta: 0,
      };
      await job.save();

      // Emit download:completed event
      SocketService.emitToUser(userId, 'download:completed', {
        jobId,
        status: 'completed',
        fileId: mediaFile._id.toString(),
        fileSizeBytes: promoted.fileSizeBytes,
        thumbnailPath,
      });
    } catch (err: any) {
      // Clean up temp files on failure
      await StorageService.deleteFile(rawDownloadedPath);
      if (finalProcessingPath !== rawDownloadedPath) {
        await StorageService.deleteFile(finalProcessingPath);
      }

      // Check if this was a user-initiated cancellation
      const latestJob = await DownloadJob.findById(job._id);
      if (latestJob?.status === 'cancelled') {
        return;
      }

      const errorCode = err.name === 'AbortError' ? 'DOWNLOAD_CANCELLED' : 'DOWNLOAD_FAILED';
      const errorMessage = err.message || 'An error occurred during download processing';

      job.status = 'failed';
      job.error = {
        code: errorCode,
        message: errorMessage,
      };
      await job.save();

      // Emit download:failed event
      SocketService.emitToUser(userId, 'download:failed', {
        jobId,
        status: 'failed',
        error: {
          code: errorCode,
          message: errorMessage,
        },
      });
    }
  }
}
