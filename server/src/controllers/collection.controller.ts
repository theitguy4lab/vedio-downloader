import { Request, Response, NextFunction } from 'express';
import { Collection } from '../models/collection.model.js';
import { MediaFile } from '../models/mediaFile.model.js';
import { AppError } from '../middlewares/errorHandler.js';

export class CollectionController {
  /**
   * Create a new collection
   */
  public static async createCollection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { name, description } = req.body;

      if (!name || typeof name !== 'string' || !name.trim()) {
        throw new AppError('Collection name is required', 400, 'INVALID_INPUT');
      }

      const collection = await Collection.create({
        userId,
        name: name.trim(),
        description: typeof description === 'string' ? description.trim() : undefined,
        files: [],
      });

      res.status(201).json({
        success: true,
        data: collection,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * List collections for authenticated user
   */
  public static async listCollections(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;

      const collections = await Collection.find({ userId })
        .populate({
          path: 'files',
          match: { isDeleted: false },
        })
        .sort({ updatedAt: -1 })
        .lean();

      res.status(200).json({
        success: true,
        data: collections,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Get single collection by ID
   */
  public static async getCollection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;

      const collection = await Collection.findOne({ _id: id, userId })
        .populate({
          path: 'files',
          match: { isDeleted: false },
        })
        .lean();

      if (!collection) {
        throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
      }

      res.status(200).json({
        success: true,
        data: collection,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Update collection name or description
   */
  public static async updateCollection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;
      const { name, description } = req.body;

      const updateData: Record<string, any> = {};

      if (typeof name === 'string') {
        const trimmed = name.trim();
        if (!trimmed) {
          throw new AppError('Collection name cannot be empty', 400, 'INVALID_INPUT');
        }
        updateData.name = trimmed;
      }

      if (typeof description === 'string') {
        updateData.description = description.trim();
      }

      const collection = await Collection.findOneAndUpdate(
        { _id: id, userId },
        { $set: updateData },
        { new: true }
      );

      if (!collection) {
        throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
      }

      res.status(200).json({
        success: true,
        data: collection,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Delete collection
   */
  public static async deleteCollection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;

      const result = await Collection.findOneAndDelete({ _id: id, userId });
      if (!result) {
        throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
      }

      res.status(200).json({
        success: true,
        message: 'Collection deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Add a media file to collection
   */
  public static async addFileToCollection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id } = req.params;
      const { fileId } = req.body;

      if (!fileId) {
        throw new AppError('fileId is required', 400, 'INVALID_INPUT');
      }

      // Verify file exists and belongs to user
      const file = await MediaFile.findOne({ _id: fileId, userId, isDeleted: false });
      if (!file) {
        throw new AppError('Media file not found or unauthorized', 404, 'FILE_NOT_FOUND');
      }

      const collection = await Collection.findOneAndUpdate(
        { _id: id, userId },
        { $addToSet: { files: file._id } },
        { new: true }
      ).populate({
        path: 'files',
        match: { isDeleted: false },
      });

      if (!collection) {
        throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
      }

      res.status(200).json({
        success: true,
        data: collection,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Remove a media file from collection
   */
  public static async removeFileFromCollection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = (req as any).user?.userId || (req as any).user?.id;
      const { id, fileId } = req.params;

      const collection = await Collection.findOneAndUpdate(
        { _id: id, userId },
        { $pull: { files: fileId } },
        { new: true }
      ).populate({
        path: 'files',
        match: { isDeleted: false },
      });

      if (!collection) {
        throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
      }

      res.status(200).json({
        success: true,
        data: collection,
      });
    } catch (error) {
      next(error);
    }
  }
}
