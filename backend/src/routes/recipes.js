import { Router } from 'express';
import { recipeInclude, presentRecipe } from '../services/recipeShape.js';
import {
  HttpError,
  normalizeSource,
  processTags,
  tagConnect,
  prepareDirections,
  prepareIngredients,
  scalarData
} from '../services/recipeWrite.js';
import { boundedString, MAX_LIST_RESULTS, MAX_TAG_LENGTH } from '../middleware/readLimits.js';
import { getRecipe, createRecipe, assertWithinLimits } from '../services/recipes.js';
import { assertCanEdit, assertCanDelete } from '../services/ownership.js';

const router = Router();

// List all recipes with optional tag filter. Default order is updatedAt;
// ?sort=createdAt gives "Recently added".
router.get('/', async (req, res, next) => {
  try {
    const tag = boundedString(req.query.tag, 'tag', MAX_TAG_LENGTH);
    const { sort } = req.query;

    const where = tag ? {
      tags: { some: { name: { equals: tag, mode: 'insensitive' } } }
    } : {};

    const recipes = await req.prisma.recipe.findMany({
      where,
      include: recipeInclude,
      orderBy: sort === 'createdAt' ? { createdAt: 'desc' } : { updatedAt: 'desc' },
      take: MAX_LIST_RESULTS
    });

    res.json(recipes.map(presentRecipe));
  } catch (error) {
    next(error);
  }
});

// Get single recipe
router.get('/:id', async (req, res, next) => {
  try {
    const recipe = await getRecipe(req.prisma, req.params.id);
    if (!recipe) {
      return res.status(404).json({ error: 'Recipe not found' });
    }
    res.json(recipe);
  } catch (error) {
    next(error);
  }
});

// Create recipe. Attribution comes from the signed-in caller; a contributorId
// in the body is ignored, never trusted (see createRecipe).
router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await createRecipe(req.prisma, req.contributor, req.body, { photos: req.photos }));
  } catch (error) {
    next(error);
  }
});

// Update recipe: a partial update in one transaction. Omitted fields are
// unchanged; ingredients, directions and tags are replaced only when supplied.
router.put('/:id', async (req, res, next) => {
  try {
    const body = req.body;
    assertWithinLimits(body);
    const tags = processTags(body.tags);

    // Copying an imported photo is a download, so it happens before the
    // transaction, and only for someone who may make this edit.
    let photo;
    if (body.imageUrl !== undefined) {
      const target = await req.prisma.recipe.findUnique({ where: { id: req.params.id }, select: { id: true, contributorId: true } });
      if (!target) throw new HttpError(404, 'Recipe not found');
      assertCanEdit(req.contributor, target);
      photo = await req.photos.localise(body.imageUrl);
    }

    let replacedPhoto = null;
    const recipe = await req.prisma.$transaction(async (tx) => {
      const existing = await tx.recipe.findUnique({
        where: { id: req.params.id },
        include: { directions: true }
      });
      if (!existing) throw new HttpError(404, 'Recipe not found');
      assertCanEdit(req.contributor, existing);

      const data = scalarData(body, existing);
      if (photo !== undefined) {
        data.imageUrl = photo;
        if (photo !== existing.imageUrl) replacedPhoto = existing.imageUrl;
      }
      if (body.source !== undefined) data.source = normalizeSource(body.source);
      // Attribution is immutable: a contributorId in the body is ignored (200).

      if (body.ingredients !== undefined) {
        await tx.ingredient.deleteMany({ where: { recipeId: existing.id } });
        data.ingredients = { create: prepareIngredients(body.ingredients) };
      }
      if (body.directions !== undefined) {
        await tx.direction.deleteMany({ where: { recipeId: existing.id } });
        data.directions = { create: prepareDirections(body.directions, existing.directions) };
      }
      if (tags !== undefined) {
        data.tags = { set: [], connectOrCreate: tagConnect(tags) };
      }

      return tx.recipe.update({
        where: { id: existing.id },
        data,
        include: recipeInclude
      });
    }).catch(async (err) => {
      if (photo !== body.imageUrl) await req.photos.removeIfUnused(req.prisma, photo);
      throw err;
    });

    await req.photos.removeIfUnused(req.prisma, replacedPhoto);
    res.json(presentRecipe(recipe));
  } catch (error) {
    next(error);
  }
});

// Delete recipe
router.delete('/:id', async (req, res, next) => {
  try {
    // Read first: a missing recipe is 404 BEFORE any ownership check (recipe
    // ids are already public through GET, so this leaks nothing), then 403.
    const existing = await req.prisma.recipe.findUnique({
      where: { id: req.params.id },
      select: { id: true, contributorId: true, imageUrl: true }
    });
    if (!existing) throw new HttpError(404, 'Recipe not found');
    assertCanDelete(req.contributor, existing);

    await req.prisma.recipe.delete({
      where: { id: existing.id }
    });
    await req.photos.removeIfUnused(req.prisma, existing.imageUrl);

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

export default router;
