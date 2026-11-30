import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { Types } from 'mongoose';
import { CleanupService } from '../services/cleanup.service.js';
import { StorageService } from '../services/storage.service.js';
import { MediaFile } from '../models/mediaFile.model.js';
import { User } from '../models/user.model.js';

describe('Cleanup & Retention Service Tests', () => {
  const tempDir = path.resolve(process.cwd(), './storage/temp');

  beforeEach(() => {
    vi.restoreAllMocks();
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
  });

  afterEach(() => {
    // Clean up test temp files
    if (fs.existsSync(tempDir)) {
      const files = fs.readdirSync(tempDir);
      for (const f of files) {
        if (f.startsWith('test_')) {
          try {
            fs.unlinkSync(path.join(tempDir, f));
          } catch {}
        }
      }
    }
  });

  it('should purge temp files older than specified max age', async () => {
    const testFile = path.join(tempDir, `test_old_${Date.now()}.tmp`);
    fs.writeFileSync(testFile, 'dummy stale buffer data');

    // Set mtime to 2 hours ago
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    fs.utimesSync(testFile, twoHoursAgo, twoHoursAgo);

    const result = await CleanupService.purgeStaleTempFiles(60 * 60 * 1000);

    expect(result.count).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(testFile)).toBe(false);
  });

  it('should retain fresh temp files whose age is below max age threshold', async () => {
    const freshFile = path.join(tempDir, `test_fresh_${Date.now()}.tmp`);
    fs.writeFileSync(freshFile, 'dummy fresh buffer data');

    const result = await CleanupService.purgeStaleTempFiles(60 * 60 * 1000);

    expect(fs.existsSync(freshFile)).toBe(true);

    // Clean up
    fs.unlinkSync(freshFile);
  });

  it('should purge expired media records and decrement user storage usage', async () => {
    const mockUserId = new Types.ObjectId();
    const expiredMedia = [
      {
        _id: new Types.ObjectId(),
        userId: mockUserId,
        storageKey: 'media/user123/expired.mp4',
        fileSizeBytes: 5000000,
        isDeleted: false,
        save: vi.fn().mockResolvedValue(true),
      },
    ];

    vi.spyOn(MediaFile, 'find').mockResolvedValueOnce(expiredMedia as any);
    vi.spyOn(StorageService, 'deleteFile').mockResolvedValueOnce(true);
    vi.spyOn(User, 'findByIdAndUpdate').mockResolvedValueOnce({} as any);

    const purgedCount = await CleanupService.purgeExpiredMediaFiles();

    expect(purgedCount).toBe(1);
    expect(StorageService.deleteFile).toHaveBeenCalledWith('media/user123/expired.mp4');
    expect(expiredMedia[0].isDeleted).toBe(true);
    expect(User.findByIdAndUpdate).toHaveBeenCalledWith(mockUserId, {
      $inc: { storageUsageBytes: -5000000 },
    });
  });
});
