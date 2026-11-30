import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { MediaFile } from '../models/mediaFile.model.js';
import { User } from '../models/user.model.js';
import { StorageService } from '../services/storage.service.js';
import { AppError } from '../middlewares/errorHandler.js';

export class FileController {
  /**
   * List completed media files for authenticated user with search, filtering, and pagination
   */
  public static async listFiles(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
      const skip = (page - 1) * limit;

      const filter: Record<string, any> = {
        userId,
        isDeleted: false,
      };

      if (req.query.search) {
        const searchRegex = new RegExp(String(req.query.search).trim(), 'i');
        filter.$or = [{ title: searchRegex }, { originalFilename: searchRegex }];
      }

      if (req.query.favorite === 'true') {
        filter.isFavorite = true;
      }

      if (req.query.container) {
        filter.container = String(req.query.container).toLowerCase();
      }

      const sortBy = String(req.query.sortBy || 'createdAt');
      const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;
      const allowedSortFields = ['createdAt', 'fileSizeBytes', 'title', 'duration'];
      const sortField = allowedSortFields.includes(sortBy) ? sortBy : 'createdAt';

      const [items, total] = await Promise.all([
        MediaFile.find(filter)
          .sort({ [sortField]: sortOrder })
          .skip(skip)
          .limit(limit)
          .lean(),
        MediaFile.countDocuments(filter),
      ]);

      res.status(200).json({
        success: true,
        data: {
          items,
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get storage statistics for authenticated user
   */
  public static async getStorageStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const user = await User.findById(userId).lean();
      if (!user) {
        throw new AppError('User not found', 404, 'USER_NOT_FOUND');
      }

      const aggregate = await MediaFile.aggregate([
        { $match: { userId: user._id, isDeleted: false } },
        {
          $group: {
            _id: null,
            totalBytes: { $sum: '$fileSizeBytes' },
            totalFiles: { $sum: 1 },
          },
        },
      ]);

      const totalFiles = aggregate[0]?.totalFiles || 0;
      const totalSizeBytes = aggregate[0]?.totalBytes || 0;
      const quotaBytes = user.storageQuotaBytes || 5 * 1024 * 1024 * 1024; // 5GB default
      const usedPercentage = quotaBytes > 0 ? Math.min(100, Math.round((totalSizeBytes / quotaBytes) * 100)) : 0;

      res.status(200).json({
        success: true,
        data: {
          totalFiles,
          totalSizeBytes,
          quotaBytes,
          usedPercentage,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get single media file details
   */
  public static async getFileDetails(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;

      const file = await MediaFile.findOne({ _id: id, userId, isDeleted: false });
      if (!file) {
        throw new AppError('Media file not found', 404, 'FILE_NOT_FOUND');
      }

      res.status(200).json({
        success: true,
        data: file,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Stream media file with HTTP 206 Partial Content Range support
   */
  public static async streamFile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;

      const file = await MediaFile.findOne({ _id: id, userId, isDeleted: false });
      if (!file) {
        throw new AppError('Media file not found', 404, 'FILE_NOT_FOUND');
      }

      const stats = await StorageService.getFileStats(file.storageKey);
      const fileSize = stats.size;
      const range = req.headers.range;

      const mimeType = file.mimeType || (file.container === 'mp3' ? 'audio/mpeg' : 'video/mp4');

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

        if (isNaN(start) || start >= fileSize || (parts[1] && end < start)) {
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          res.status(416).send('Requested range not satisfiable');
          return;
        }

        const safeEnd = Math.min(end, fileSize - 1);
        const chunkSize = safeEnd - start + 1;

        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${safeEnd}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': mimeType,
        });

        const stream = StorageService.createReadStream(file.storageKey, { start, end: safeEnd });
        stream.pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Length': fileSize,
          'Content-Type': mimeType,
          'Accept-Ranges': 'bytes',
        });

        const stream = StorageService.createReadStream(file.storageKey);
        stream.pipe(res);
      }
    } catch (error) {
      next(error);
    }
  }

  /**
   * Download media file attachment
   */
  public static async downloadFile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;

      const file = await MediaFile.findOne({ _id: id, userId, isDeleted: false });
      if (!file) {
        throw new AppError('Media file not found', 404, 'FILE_NOT_FOUND');
      }

      const stats = await StorageService.getFileStats(file.storageKey);
      const filename = file.originalFilename || `${file.title}.${file.container}`;
      const encodedFilename = encodeURIComponent(filename);

      res.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${encodedFilename}`);
      res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
      res.setHeader('Content-Length', stats.size);

      const stream = StorageService.createReadStream(file.storageKey);
      stream.pipe(res);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Serve thumbnail image for media file
   */
  public static async getThumbnail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;

      const file = await MediaFile.findOne({ _id: id, userId, isDeleted: false });
      if (!file || !file.thumbnailPath) {
        throw new AppError('Thumbnail not found', 404, 'THUMBNAIL_NOT_FOUND');
      }

      const absPath = StorageService.getAbsolutePath(file.thumbnailPath);
      if (!fs.existsSync(absPath)) {
        throw new AppError('Thumbnail file missing on disk', 404, 'THUMBNAIL_NOT_FOUND');
      }

      res.setHeader('Content-Type', 'image/jpeg');
      fs.createReadStream(absPath).pipe(res);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Update file metadata (rename, favorite)
   */
  public static async updateFile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;
      const { title, isFavorite } = req.body;

      const updateData: Record<string, any> = {};

      if (typeof title === 'string') {
        const trimmed = title.trim();
        if (!trimmed) {
          throw new AppError('Title cannot be empty', 400, 'INVALID_INPUT');
        }
        updateData.title = trimmed;
      }

      if (typeof isFavorite === 'boolean') {
        updateData.isFavorite = isFavorite;
      }

      const updated = await MediaFile.findOneAndUpdate(
        { _id: id, userId, isDeleted: false },
        { $set: updateData },
        { new: true }
      );

      if (!updated) {
        throw new AppError('Media file not found', 404, 'FILE_NOT_FOUND');
      }

      res.status(200).json({
        success: true,
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Delete media file and reclaim user storage
   */
  public static async deleteFile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;

      const file = await MediaFile.findOne({ _id: id, userId, isDeleted: false });
      if (!file) {
        throw new AppError('Media file not found', 404, 'FILE_NOT_FOUND');
      }

      // 1. Mark deleted in database
      file.isDeleted = true;
      await file.save();

      // 2. Delete physical storage media file
      await StorageService.deleteFile(file.storageKey);

      // 3. Delete thumbnail if present
      if (file.thumbnailPath) {
        await StorageService.deleteFile(file.thumbnailPath);
      }

      // 4. Reclaim storage quota
      await User.findByIdAndUpdate(userId, {
        $inc: { storageUsageBytes: -file.fileSizeBytes },
      });

      res.status(200).json({
        success: true,
        message: 'File deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }
}
