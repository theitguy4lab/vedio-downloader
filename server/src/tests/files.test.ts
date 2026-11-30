import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import { createApp } from '../app.js';
import { MediaFile } from '../models/mediaFile.model.js';
import { User } from '../models/user.model.js';
import { StorageService } from '../services/storage.service.js';
import { env } from '../config/env.js';

describe('Media File Management & Streaming Tests', () => {
  const app = createApp();
  const mockUserId = new Types.ObjectId();
  const otherUserId = new Types.ObjectId();

  const userToken = jwt.sign(
    { userId: mockUserId.toString(), email: 'mediauser@example.com', role: 'user' },
    env.JWT_SECRET,
    { expiresIn: '15m' }
  );

  const mockFileId = new Types.ObjectId();
  const mockFile = {
    _id: mockFileId,
    userId: mockUserId,
    jobId: new Types.ObjectId(),
    title: 'Sample Nature Video',
    originalFilename: 'nature.mp4',
    storageKey: `media/${mockUserId.toString()}/nature.mp4`,
    container: 'mp4',
    mimeType: 'video/mp4',
    fileSizeBytes: 1024,
    duration: 60,
    isFavorite: false,
    isDeleted: false,
    save: vi.fn().mockResolvedValue(true),
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('GET /api/v1/files', () => {
    it('should reject unauthenticated request with 401', async () => {
      const res = await request(app).get('/api/v1/files');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should return paginated files for authenticated user', async () => {
      const mockQuery = {
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue([mockFile]),
      };
      vi.spyOn(MediaFile, 'find').mockReturnValue(mockQuery as any);
      vi.spyOn(MediaFile, 'countDocuments').mockResolvedValue(1 as any);

      const res = await request(app)
        .get('/api/v1/files?page=1&limit=10')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.total).toBe(1);
      expect(res.body.data.page).toBe(1);
      expect(res.body.data.totalPages).toBe(1);
    });

    it('should filter by favorite when requested', async () => {
      const mockQuery = {
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue([]),
      };
      const findSpy = vi.spyOn(MediaFile, 'find').mockReturnValue(mockQuery as any);
      vi.spyOn(MediaFile, 'countDocuments').mockResolvedValue(0 as any);

      await request(app)
        .get('/api/v1/files?favorite=true')
        .set('Authorization', `Bearer ${userToken}`);

      expect(findSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockUserId.toString(),
          isDeleted: false,
          isFavorite: true,
        })
      );
    });
  });

  describe('GET /api/v1/files/stats/storage', () => {
    it('should return storage metrics for user', async () => {
      vi.spyOn(User, 'findById').mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: mockUserId,
          storageQuotaBytes: 1073741824, // 1 GB
        }),
      } as any);

      vi.spyOn(MediaFile, 'aggregate').mockResolvedValue([
        { _id: null, totalBytes: 524288000, totalFiles: 5 }, // 500 MB
      ]);

      const res = await request(app)
        .get('/api/v1/files/stats/storage')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalFiles).toBe(5);
      expect(res.body.data.totalSizeBytes).toBe(524288000);
      expect(res.body.data.quotaBytes).toBe(1073741824);
      expect(res.body.data.usedPercentage).toBe(49);
    });
  });

  describe('GET /api/v1/files/:id', () => {
    it('should return 404 if file does not exist or belongs to another user', async () => {
      vi.spyOn(MediaFile, 'findOne').mockResolvedValue(null);

      const res = await request(app)
        .get(`/api/v1/files/${new Types.ObjectId()}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('FILE_NOT_FOUND');
    });

    it('should return file details for owner', async () => {
      vi.spyOn(MediaFile, 'findOne').mockResolvedValue(mockFile as any);

      const res = await request(app)
        .get(`/api/v1/files/${mockFileId}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('Sample Nature Video');
    });
  });

  describe('GET /api/v1/files/:id/stream (HTTP Range Streaming)', () => {
    it('should support full stream (HTTP 200) when no Range header is provided', async () => {
      vi.spyOn(MediaFile, 'findOne').mockResolvedValue(mockFile as any);
      vi.spyOn(StorageService, 'getFileStats').mockResolvedValue({ size: 1024 } as any);

      const { Readable } = await import('stream');
      const fakeStream = Readable.from([Buffer.alloc(1024, 'x')]);
      vi.spyOn(StorageService, 'createReadStream').mockReturnValue(fakeStream as any);

      const res = await request(app)
        .get(`/api/v1/files/${mockFileId}/stream`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-length']).toBe('1024');
      expect(res.headers['content-type']).toBe('video/mp4');
      expect(res.headers['accept-ranges']).toBe('bytes');
    });

    it('should support range requests (HTTP 206 Partial Content)', async () => {
      vi.spyOn(MediaFile, 'findOne').mockResolvedValue(mockFile as any);
      vi.spyOn(StorageService, 'getFileStats').mockResolvedValue({ size: 1024 } as any);

      const { Readable } = await import('stream');
      const fakeStream = Readable.from([Buffer.alloc(500, 'y')]);
      const createStreamSpy = vi
        .spyOn(StorageService, 'createReadStream')
        .mockReturnValue(fakeStream as any);

      const res = await request(app)
        .get(`/api/v1/files/${mockFileId}/stream`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('Range', 'bytes=0-499');

      expect(res.status).toBe(206);
      expect(res.headers['content-range']).toBe('bytes 0-499/1024');
      expect(res.headers['content-length']).toBe('500');
      expect(res.headers['accept-ranges']).toBe('bytes');
      expect(createStreamSpy).toHaveBeenCalledWith(mockFile.storageKey, { start: 0, end: 499 });
    });

    it('should return 416 Range Not Satisfiable when range start is beyond file size', async () => {
      vi.spyOn(MediaFile, 'findOne').mockResolvedValue(mockFile as any);
      vi.spyOn(StorageService, 'getFileStats').mockResolvedValue({ size: 1024 } as any);

      const res = await request(app)
        .get(`/api/v1/files/${mockFileId}/stream`)
        .set('Authorization', `Bearer ${userToken}`)
        .set('Range', 'bytes=2000-3000');

      expect(res.status).toBe(416);
      expect(res.headers['content-range']).toBe('bytes */1024');
    });
  });

  describe('GET /api/v1/files/:id/download', () => {
    it('should send attachment headers for direct file download', async () => {
      vi.spyOn(MediaFile, 'findOne').mockResolvedValue(mockFile as any);
      vi.spyOn(StorageService, 'getFileStats').mockResolvedValue({ size: 1024 } as any);

      const { Readable } = await import('stream');
      const fakeStream = Readable.from([Buffer.alloc(1024, 'z')]);
      vi.spyOn(StorageService, 'createReadStream').mockReturnValue(fakeStream as any);

      const res = await request(app)
        .get(`/api/v1/files/${mockFileId}/download`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.headers['content-disposition']).toContain('nature.mp4');
      expect(res.headers['content-length']).toBe('1024');
    });
  });

  describe('PATCH /api/v1/files/:id', () => {
    it('should update title and favorite status', async () => {
      const updatedDoc = { ...mockFile, title: 'Renamed Video', isFavorite: true };
      vi.spyOn(MediaFile, 'findOneAndUpdate').mockResolvedValue(updatedDoc as any);

      const res = await request(app)
        .patch(`/api/v1/files/${mockFileId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ title: 'Renamed Video', isFavorite: true });

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe('Renamed Video');
      expect(res.body.data.isFavorite).toBe(true);
    });

    it('should reject empty title with 400', async () => {
      const res = await request(app)
        .patch(`/api/v1/files/${mockFileId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ title: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_INPUT');
    });
  });

  describe('DELETE /api/v1/files/:id', () => {
    it('should soft delete file in DB, remove physical file from disk, and decrement user quota', async () => {
      const fileToDel = { ...mockFile, isDeleted: false, save: vi.fn().mockResolvedValue(true) };
      vi.spyOn(MediaFile, 'findOne').mockResolvedValue(fileToDel as any);
      const delStorageSpy = vi.spyOn(StorageService, 'deleteFile').mockResolvedValue(true);
      const decUserSpy = vi.spyOn(User, 'findByIdAndUpdate').mockResolvedValue({} as any);

      const res = await request(app)
        .delete(`/api/v1/files/${mockFileId}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(fileToDel.isDeleted).toBe(true);
      expect(fileToDel.save).toHaveBeenCalled();
      expect(delStorageSpy).toHaveBeenCalledWith(mockFile.storageKey);
      expect(decUserSpy).toHaveBeenCalledWith(mockUserId.toString(), {
        $inc: { storageUsageBytes: -mockFile.fileSizeBytes },
      });
    });
  });
});
