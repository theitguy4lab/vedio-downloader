import { Router } from 'express';
import { CollectionController } from '../controllers/collection.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';

const router = Router();

// All routes require authentication
router.use(authenticate);

// Collections CRUD
router.post('/', CollectionController.createCollection);
router.get('/', CollectionController.listCollections);
router.get('/:id', CollectionController.getCollection);
router.patch('/:id', CollectionController.updateCollection);
router.delete('/:id', CollectionController.deleteCollection);

// Add/remove media items from collection
router.post('/:id/files', CollectionController.addFileToCollection);
router.delete('/:id/files/:fileId', CollectionController.removeFileFromCollection);

export default router;
