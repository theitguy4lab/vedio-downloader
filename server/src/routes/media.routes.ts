import { Router } from 'express';
import { inspectMedia, getSources } from '../controllers/media.controller.js';
import { mediaActionLimiter } from '../middlewares/rateLimiter.js';

const router = Router();

router.post('/inspect', mediaActionLimiter, inspectMedia);
router.get('/sources', getSources);

export default router;
