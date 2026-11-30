import { Router } from 'express';
import { FileController } from '../controllers/file.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Storage metrics
router.get('/stats/storage', FileController.getStorageStats);

// Media file CRUD and streaming
router.get('/', FileController.listFiles);
router.get('/:id', FileController.getFileDetails);
router.get('/:id/stream', FileController.streamFile);
router.get('/:id/download', FileController.downloadFile);
router.get('/:id/thumbnail', FileController.getThumbnail);
router.patch('/:id', FileController.updateFile);
router.delete('/:id', FileController.deleteFile);

export default router;
