import fs from 'fs';
import path from 'path';
import { StorageService } from './storage.service.js';
import { MediaFile } from '../models/mediaFile.model.js';
import { User } from '../models/user.model.js';
import { env } from '../config/env.js';

export interface CleanupResult {
  tempFilesPurged: number;
  tempBytesReclaimed: number;
  expiredFilesPurged: number;
}

export class CleanupService {
  private static tempDir: string = path.resolve(process.cwd(), env.STORAGE_DIR, 'temp');

  /**
   * Purges temporary download chunks older than maxAgeMs (default: 1 hour)
   */
  public static async purgeStaleTempFiles(maxAgeMs = 60 * 60 * 1000): Promise<{ count: number; bytes: number }> {
    if (!fs.existsSync(this.tempDir)) {
      return { count: 0, bytes: 0 };
    }

    let count = 0;
    let bytes = 0;
    const now = Date.now();

    try {
      const files = await fs.promises.readdir(this.tempDir);

      for (const file of files) {
        const filePath = path.join(this.tempDir, file);
        try {
          const stats = await fs.promises.stat(filePath);
          const age = now - stats.mtimeMs;

          if (age > maxAgeMs) {
            bytes += stats.size;
            await fs.promises.unlink(filePath);
            count++;
          }
        } catch {
          // Ignore individual file errors (e.g. actively locked file)
        }
      }
    } catch (err: any) {
      console.warn(`[CleanupService] Error scanning temp directory: ${err.message}`);
    }

    return { count, bytes };
  }

  /**
   * Purges expired user media files based on MongoDB TTL records
   */
  public static async purgeExpiredMediaFiles(): Promise<number> {
    const now = new Date();
    let purgedCount = 0;

    try {
      const expiredFiles = await MediaFile.find({
        expiresAt: { $lte: now },
        isDeleted: false,
      });

      for (const media of expiredFiles) {
        await StorageService.deleteFile(media.storageKey);
        media.isDeleted = true;
        await media.save();

        // Decrement user storage usage
        await User.findByIdAndUpdate(media.userId, {
          $inc: { storageUsageBytes: -media.fileSizeBytes },
        });

        purgedCount++;
      }
    } catch (err: any) {
      console.warn(`[CleanupService] Error purging expired media: ${err.message}`);
    }

    return purgedCount;
  }

  /**
   * Executes a full maintenance sweep
   */
  public static async runMaintenanceSweep(): Promise<CleanupResult> {
    const tempResult = await this.purgeStaleTempFiles();
    const expiredCount = await this.purgeExpiredMediaFiles();

    return {
      tempFilesPurged: tempResult.count,
      tempBytesReclaimed: tempResult.bytes,
      expiredFilesPurged: expiredCount,
    };
  }
}
