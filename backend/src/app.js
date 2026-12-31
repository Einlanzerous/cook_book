import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import randomRouter from './routes/random.js';
import recipesRouter from './routes/recipes.js';
import searchRouter from './routes/search.js';
import tagsRouter from './routes/tags.js';
import importRouter from './routes/import.js';
import importPreviewRouter from './routes/importPreview.js';
import importJsonLdRouter from './routes/importJsonLd.js';
import contributorsRouter from './routes/contributors.js';
import { createAuthRouter, createMeRouter } from './routes/auth.js';
import { createWriteGuard } from './middleware/writeGuard.js';
import { errorHandler } from './middleware/errorHandler.js';
import { queryShapeGuard } from './middleware/readLimits.js';
import { resolveBuildIdentity } from './buildIdentity.js';
import { createHealthzHandler } from './health.js';
import { createPhotosRouter } from './routes/photos.js';
import { noPhotoStore, servePhotos } from './services/photos.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * One api router plus a registry of what was mounted on it. The write-gate
 * test walks the registry (each router's own `stack`; the routers are not
 * nested) to prove every write route is closed, and that a new one fails the
 * test until someone lists it.
 */
export function createApiRegistry() {
  const apiRouter = express.Router();
  const registry = [];
  function mountApi(routePath, router) {
    registry.push({ path: routePath, router });
    apiRouter.use(routePath, router);
  }
  return { apiRouter, mountApi, registry };
}

/**
 * Build the express app around a Prisma client, the validated auth config
 * (config.js) and its Access verifier (boot.js). Nothing here listens or
 * reads the environment at import, so tests can mount it with supertest (and
 * a scratch-database client); src/index.js is the process entry that owns
 * the real PrismaClient, the port and shutdown.
 *
 * `migrations` is what readMigrations() found at boot; `null` (unread) is the
 * default so an app built without it never claims a count.
 *
 * `jsonParser` is injectable only so a test can prove the write guard rejects
 * a request before any body is parsed.
 */
export function createApp({ prisma, config, verifyAccess, jsonParser = express.json(), log = console.log, mcpStatus = async () => ({ enabled: false }), migrations = null, photos = noPhotoStore }) {
  const app = express();

  // No cors(): the SPA is same-origin, so no Access-Control-Allow-Origin is
  // ever sent (COOK-23, "Cross-origin reads" ruling).

  // Indexing ruling (COOK-41): the public site is not for search engines.
  app.use((req, res, next) => {
    res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });
  app.get('/robots.txt', (req, res) => {
    res.type('text/plain').send('User-agent: *\nDisallow: /\n');
  });
  // The estate health contract. Ahead of the body parser, so nothing a caller
  // sends can change the answer, and of the SPA catch-all, which would serve
  // index.html here.
  app.get('/healthz', createHealthzHandler({ prisma, migrations }));

  // Make prisma and the photo store available to routes and the guard.
  app.use((req, res, next) => {
    req.prisma = prisma;
    req.photos = photos;
    next();
  });

  // The write gate runs BEFORE express.json(), on /api and on logout.
  app.use('/api', createWriteGuard({ config, log }));
  app.post('/auth/logout', createWriteGuard({ config, log, requireSession: false }));

  app.use(jsonParser);

  // Non-string query values (?tag[a]=b, ?q[]=x, repeated keys) are 400 before
  // any route or Prisma sees them.
  app.use('/api', queryShapeGuard);

  // Sign-in lives outside /api and ahead of the SPA catch-all below.
  app.use('/auth', createAuthRouter({ config, verifyAccess, log }));

  // Routes
  const { apiRouter, mountApi, registry } = createApiRegistry();
  app.locals.apiRegistry = registry;
  // Before recipesRouter, or '/:id' would swallow 'random'.
  mountApi('/recipes/random', randomRouter);
  mountApi('/recipes', recipesRouter);
  mountApi('/search', searchRouter);
  mountApi('/tags', tagsRouter);
  mountApi('/import', importPreviewRouter);
  mountApi('/import', importRouter);
  mountApi('/import', importJsonLdRouter);
  mountApi('/contributors', contributorsRouter);
  mountApi('/me', createMeRouter({ config }));
  mountApi('/photos', createPhotosRouter({ photos }));
  // Connect screen (COOK-15): public read, no input, reveals a boolean and tool counts.
  const mcpRouter = express.Router();
  mcpRouter.get('/status', async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      const s = await mcpStatus();
      res.json(s.enabled ? { enabled: true, tools: s.tools, bundles: s.bundles } : { enabled: false });
    } catch (err) {
      next(err);
    }
  });
  mountApi('/mcp', mcpRouter);
  app.use('/api', apiRouter);

  // Liveness plus build identity (SERV-128, SWY-192), without touching the
  // database: the Connect screen, CI's boot check and the rollback script read
  // it. /healthz above is the one that answers 503 when the database is gone.
  //
  // Resolved per request rather than once at boot so the value cannot be captured
  // before the environment is fully populated; it is two env reads.
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', ...resolveBuildIdentity() });
  });

  // Ahead of the SPA catch-all, which would answer a missing photo with a page.
  app.get('/photos/:file', servePhotos(photos));

  // Serve frontend static files in production
  app.use(express.static(path.join(__dirname, '../public')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
  });

  // Error handler
  app.use(errorHandler);

  return app;
}
