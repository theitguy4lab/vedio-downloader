import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import { Collection } from '../models/collection.model.js';
import { MediaFile } from '../models/mediaFile.model.js';
import { env } from '../config/env.js';

describe('Collection Management Tests', () => {
  const app = createApp();
  const mockUserId = new Types.ObjectId();
  const userToken = jwt.sign(
    { userId: mockUserId.toString(), email: 'collector@example.com', role: 'user' },
    env.JWT_SECRET,
    { expiresIn: '15m' }
  );

  const mockCollectionId = new Types.ObjectId();
  const mockFileId = new Types.ObjectId();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('POST /api/v1/collections', () => {
    it('should reject unauthenticated request with 401', async () => {
      const res = await request(app).post('/api/v1/collections').send({ name: 'Favorites' });
      expect(res.status).toBe(401);
    });

    it('should reject missing or empty collection name with 400', async () => {
      const res = await request(app)
        .post('/api/v1/collections')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_INPUT');
    });

    it('should create new collection', async () => {
      vi.spyOn(Collection, 'create').mockResolvedValue({
        _id: mockCollectionId,
        userId: mockUserId,
        name: 'Nature Clips',
        description: 'Landscape and nature videos',
        files: [],
      } as any);

      const res = await request(app)
        .post('/api/v1/collections')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Nature Clips', description: 'Landscape and nature videos' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Nature Clips');
    });
  });

  describe('GET /api/v1/collections', () => {
    it('should return user collections', async () => {
      const mockQuery = {
        populate: vi.fn().mockReturnThis(),
        sort: vi.fn().mockReturnThis(),
        lean: vi.fn().mockResolvedValue([
          { _id: mockCollectionId, name: 'Nature Clips', files: [] },
        ]),
      };
      vi.spyOn(Collection, 'find').mockReturnValue(mockQuery as any);

      const res = await request(app)
        .get('/api/v1/collections')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
    });
  });

  describe('POST /api/v1/collections/:id/files', () => {
    it('should reject adding a file if file is missing or not owned by user', async () => {
      vi.spyOn(MediaFile, 'findOne').mockResolvedValue(null);

      const res = await request(app)
        .post(`/api/v1/collections/${mockCollectionId}/files`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ fileId: mockFileId.toString() });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('FILE_NOT_FOUND');
    });

    it('should add media file to collection', async () => {
      vi.spyOn(MediaFile, 'findOne').mockResolvedValue({
        _id: mockFileId,
        userId: mockUserId,
        isDeleted: false,
      } as any);

      const mockPopulate = {
        populate: vi.fn().mockResolvedValue({
          _id: mockCollectionId,
          name: 'Nature Clips',
          files: [{ _id: mockFileId, title: 'Nature clip 1' }],
        }),
      };
      vi.spyOn(Collection, 'findOneAndUpdate').mockReturnValue(mockPopulate as any);

      const res = await request(app)
        .post(`/api/v1/collections/${mockCollectionId}/files`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ fileId: mockFileId.toString() });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.files).toHaveLength(1);
    });
  });

  describe('DELETE /api/v1/collections/:id/files/:fileId', () => {
    it('should remove media file from collection', async () => {
      const mockPopulate = {
        populate: vi.fn().mockResolvedValue({
          _id: mockCollectionId,
          name: 'Nature Clips',
          files: [],
        }),
      };
      vi.spyOn(Collection, 'findOneAndUpdate').mockReturnValue(mockPopulate as any);

      const res = await request(app)
        .delete(`/api/v1/collections/${mockCollectionId}/files/${mockFileId}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('DELETE /api/v1/collections/:id', () => {
    it('should delete collection', async () => {
      vi.spyOn(Collection, 'findOneAndDelete').mockResolvedValue({
        _id: mockCollectionId,
      } as any);

      const res = await request(app)
        .delete(`/api/v1/collections/${mockCollectionId}`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});
