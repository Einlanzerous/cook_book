import express, { Router } from 'express';
import { HttpError } from '../services/recipeWrite.js';
import { MAX_PHOTO_BYTES, PHOTO_TYPES } from '../services/photos.js';

/**
 * POST /api/photos: the raw image as the request body (COOK-19). Behind the
 * write guard, which lets an image through on this path alone. Answers
 * { url }, to be saved as a recipe's imageUrl or a cook's portraitUrl.
 */
export function createPhotosRouter({ photos }) {
  const router = Router();

  // Can this server take photos? The form asks before offering to.
  router.get('/', (req, res) => res.json({ enabled: photos.enabled, maxBytes: MAX_PHOTO_BYTES }));

  const readImage = express.raw({ type: PHOTO_TYPES, limit: MAX_PHOTO_BYTES });
  router.post('/', (req, res, next) => {
    if (!photos.enabled) return res.status(503).json({ error: 'Photo uploads are not set up on this server' });
    readImage(req, res, async (err) => {
      try {
        if (err?.status === 413) throw new HttpError(413, `That photo is too large (at most ${MAX_PHOTO_BYTES / 1024 / 1024} MB)`);
        if (err) throw err;
        res.status(201).json({ url: await photos.save(req.body) });
      } catch (error) {
        next(error);
      }
    });
  });

  return router;
}
