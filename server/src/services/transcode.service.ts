import ffmpeg from 'fluent-ffmpeg';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import path from 'path';
import fs from 'fs';
import { AppError } from '../middlewares/errorHandler.js';

// Configure static standalone binary paths so host environment requires zero external PATH installation
if (ffmpegInstaller && ffmpegInstaller.path) {
  ffmpeg.setFfmpegPath(ffmpegInstaller.path);
}
if (ffprobeInstaller && ffprobeInstaller.path) {
  ffmpeg.setFfprobePath(ffprobeInstaller.path);
}

export interface ProbeResult {
  duration?: number;
  width?: number;
  height?: number;
  format?: string;
  videoCodec?: string;
  audioCodec?: string;
  bitrate?: number;
}

export class TranscodeService {
  /**
   * Inspects media properties and codecs using FFprobe
   */
  public static async probeMedia(inputPath: string): Promise<ProbeResult> {
    if (!fs.existsSync(inputPath)) {
      throw new AppError('Media file not found for probe inspection', 404, 'FILE_NOT_FOUND');
    }

    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(inputPath, (err, metadata) => {
        if (err) {
          return reject(
            new AppError(`FFprobe failed to inspect media: ${err.message}`, 422, 'FFPROBE_FAILED')
          );
        }

        const videoStream = metadata.streams.find((s) => s.codec_type === 'video');
        const audioStream = metadata.streams.find((s) => s.codec_type === 'audio');

        resolve({
          duration: metadata.format.duration,
          format: metadata.format.format_name,
          bitrate: metadata.format.bit_rate,
          width: videoStream?.width,
          height: videoStream?.height,
          videoCodec: videoStream?.codec_name,
          audioCodec: audioStream?.codec_name,
        });
      });
    });
  }

  /**
   * Extracts audio stream to high-quality MP3 (default 320 kbps)
   */
  public static async extractAudio(
    inputPath: string,
    outputPath: string,
    bitrate = '320k',
    onProgress?: (percentage: number) => void
  ): Promise<string> {
    if (!fs.existsSync(inputPath)) {
      throw new AppError('Input file for audio extraction does not exist', 404, 'FILE_NOT_FOUND');
    }

    return new Promise((resolve, reject) => {
      let command = ffmpeg(inputPath)
        .noVideo()
        .audioCodec('libmp3lame')
        .audioBitrate(bitrate)
        .format('mp3');

      if (onProgress) {
        command = command.on('progress', (progress) => {
          if (progress && typeof progress.percent === 'number') {
            onProgress(Math.min(99, Math.round(progress.percent)));
          }
        });
      }

      command
        .on('end', () => resolve(outputPath))
        .on('error', (err) =>
          reject(new AppError(`Audio extraction failed: ${err.message}`, 500, 'TRANSCODE_FAILED'))
        )
        .save(outputPath);
    });
  }

  /**
   * Remuxes/transcodes video into a web-optimized MP4 container
   */
  public static async remuxToMp4(
    inputPath: string,
    outputPath: string,
    onProgress?: (percentage: number) => void
  ): Promise<string> {
    if (!fs.existsSync(inputPath)) {
      throw new AppError('Input file for remuxing does not exist', 404, 'FILE_NOT_FOUND');
    }

    return new Promise((resolve, reject) => {
      let command = ffmpeg(inputPath)
        .format('mp4')
        .videoCodec('libx264')
        .audioCodec('aac')
        .outputOptions(['-preset fast', '-movflags +faststart']);

      if (onProgress) {
        command = command.on('progress', (progress) => {
          if (progress && typeof progress.percent === 'number') {
            onProgress(Math.min(99, Math.round(progress.percent)));
          }
        });
      }

      command
        .on('end', () => resolve(outputPath))
        .on('error', (err) =>
          reject(new AppError(`MP4 remuxing failed: ${err.message}`, 500, 'TRANSCODE_FAILED'))
        )
        .save(outputPath);
    });
  }

  /**
   * Generates a video thumbnail frame at 1 second mark
   */
  public static async generateThumbnail(
    inputPath: string,
    outputFolder: string,
    filename: string
  ): Promise<string> {
    if (!fs.existsSync(inputPath)) {
      throw new AppError('Input file for thumbnail generation does not exist', 404, 'FILE_NOT_FOUND');
    }

    if (!fs.existsSync(outputFolder)) {
      fs.mkdirSync(outputFolder, { recursive: true });
    }

    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .screenshots({
          timestamps: ['00:00:01'],
          folder: outputFolder,
          filename,
          size: '640x360',
        })
        .on('end', () => resolve(path.join(outputFolder, filename)))
        .on('error', (err) => {
          console.warn(`[TranscodeService] Thumbnail generation error: ${err.message}`);
          resolve(''); // Non-fatal: resolve empty string if thumbnail extraction fails
        });
    });
  }
}
