/**
 * Recipe photos and contributor portraits (COOK-19).
 *
 * Files live in PHOTO_DIR, a mounted volume; the database keeps only the URL
 * (`/photos/<hash>.webp`) in Recipe.imageUrl or Contributor.portraitUrl, beside
 * the outside links those columns already hold, so there is no migration.
 *
 * Every photo is decoded and written again as WebP at each width in WIDTHS. That
 * gives the pages small files, turns the picture upright, and drops the metadata,
 * which on a phone photo includes where it was taken. The name is a hash of the
 * uploaded bytes, so the same photo twice is one set of files.
 *
 * PHOTO_DIR unset, or not writable, turns photo storage OFF: uploads answer 503,
 * the form hides them, imports keep the outside link, and the app still boots.
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import axios from 'axios';
import { HttpError } from './recipeWrite.js';
import { isHelloFreshUrl } from './helloFreshUrl.js';

export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
/** Largest first. The largest is the plain name; the others carry their width. */
export const WIDTHS = [1920, 960, 480];
const MAX_PIXELS = 50_000_000; // a decompression bomb is refused before it is decoded
const FETCH_TIMEOUT_MS = 10_000;

const FILE_NAME = /^[0-9a-f]{32}(-960|-480)?\.webp$/;
const LOCAL_URL = /^\/photos\/([0-9a-f]{32})\.webp$/;

export const isLocalPhoto = (url) => typeof url === 'string' && LOCAL_URL.test(url);
const fileName = (hash, width) => (width === WIDTHS[0] ? `${hash}.webp` : `${hash}-${width}.webp`);

/**
 * Is this one of PHOTO_TYPES, by its first bytes? The declared type is only a
 * claim, and libvips would happily open other formats, SVG among them.
 */
export function looksLikePhoto(b) {
  const ascii = (from, to) => b.toString('latin1', from, to);
  return (
    (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
    ascii(0, 8) === '\x89PNG\r\n\x1a\n' ||
    (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') ||
    (ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12)))
  );
}

/** Storage that is off: every method is safe to call. */
export const noPhotoStore = {
  enabled: false,
  async save() {
    throw new Error('photo storage is off');
  },
  async localise(url) {
    return url;
  },
  async has() {
    return false;
  },
  async removeIfUnused() {}
};

/** Open PHOTO_DIR, or say why not and carry on without it. Never throws. */
export async function openPhotoStore({ dir, publicOrigin, log = console.log }) {
  if (!dir) {
    log('photos: disabled (PHOTO_DIR unset)');
    return noPhotoStore;
  }
  try {
    // Imported here so a missing native build costs photos, not the boot.
    const { default: sharp } = await import('sharp');
    // tmp/ is on the same filesystem, so the rename is atomic; the estate's
    // volume backup skips a directory of that name.
    await mkdir(path.join(dir, 'tmp'), { recursive: true });
    const probe = path.join(dir, 'tmp', randomUUID());
    await writeFile(probe, '');
    await unlink(probe);
    log(`photos: storing in ${dir}`);
    return createPhotoStore({ dir: path.resolve(dir), publicOrigin, sharp, log });
  } catch (err) {
    log(`photos: ERROR, disabled: cannot use PHOTO_DIR=${dir} (${err.code ?? err.message})`);
    return noPhotoStore;
  }
}

export function createPhotoStore({ dir, publicOrigin = '', sharp, log = console.log, fetchImage = fetchHelloFreshImage }) {
  const exists = (hash) => stat(path.join(dir, fileName(hash, WIDTHS[0]))).then(() => true, () => false);

  async function write(name, bytes) {
    const tmp = path.join(dir, 'tmp', randomUUID());
    try {
      await writeFile(tmp, bytes, { mode: 0o644 });
      await rename(tmp, path.join(dir, name));
    } finally {
      await rm(tmp, { force: true });
    }
  }

  async function save(bytes) {
    if (!Buffer.isBuffer(bytes) || !looksLikePhoto(bytes)) {
      throw new HttpError(415, 'That file is not a JPEG, PNG, WebP or AVIF photo');
    }
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
    const url = `/photos/${fileName(hash, WIDTHS[0])}`;
    if (await exists(hash)) return url;

    let sizes;
    try {
      const resize = (input, width) =>
        sharp(input, { limitInputPixels: MAX_PIXELS }).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      const largest = await resize(bytes, WIDTHS[0]);
      sizes = [[WIDTHS[0], largest]];
      for (const width of WIDTHS.slice(1)) sizes.push([width, await resize(largest, width)]);
    } catch (err) {
      log(`photos: cannot read an image (${err.message})`);
      throw new HttpError(400, 'That photo could not be read. It may be damaged or too large.');
    }
    // The largest is written last: `exists` looks for it, so it means "all here".
    for (const [width, data] of sizes.reverse()) await write(fileName(hash, width), data);
    return url;
  }

  /**
   * One of our own photos by another address (the full link an agent is given, or
   * a smaller size copied from a page), as the one form removeIfUnused counts.
   * Anything else comes back as it was.
   */
  function canonical(url) {
    const own = publicOrigin && url.startsWith(`${publicOrigin}/`) ? url.slice(publicOrigin.length) : url;
    const hash = /^\/photos\/([0-9a-f]{32})(?:-960|-480)?\.webp$/.exec(own)?.[1];
    return hash ? `/photos/${fileName(hash, WIDTHS[0])}` : url;
  }

  /**
   * The imageUrl to store. An imported HelloFresh photo becomes a local copy. Any other link is kept as
   * written: fetching whatever address a person typed would let them make this
   * server call hosts inside the network. A failed copy keeps the link too, since
   * a recipe with a linked photo is better than a refused recipe.
   */
  async function localise(url) {
    if (typeof url !== 'string') return url;
    if (!isHelloFreshUrl(url)) return canonical(url);
    try {
      return await save(await fetchImage(url));
    } catch (err) {
      log(`photos: kept the outside link, could not copy it (${err.message})`);
      return url;
    }
  }

  /** Delete the files behind `url` unless something still shows them. Never throws. */
  async function removeIfUnused(prisma, url) {
    const hash = LOCAL_URL.exec(url ?? '')?.[1];
    if (!hash) return;
    try {
      const [recipes, people] = await Promise.all([
        prisma.recipe.count({ where: { imageUrl: url } }),
        prisma.contributor.count({ where: { portraitUrl: url } })
      ]);
      if (recipes + people > 0) return;
      for (const width of WIDTHS) await rm(path.join(dir, fileName(hash, width)), { force: true });
    } catch (err) {
      log(`photos: could not clean up ${hash} (${err.message})`);
    }
  }

  return {
    enabled: true,
    dir,
    save,
    localise,
    removeIfUnused,
    has: async (url) => isLocalPhoto(url) && exists(LOCAL_URL.exec(url)[1])
  };
}

async function fetchHelloFreshImage(url) {
  const { data } = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: FETCH_TIMEOUT_MS,
    maxContentLength: MAX_PHOTO_BYTES,
    maxRedirects: 0 // a redirect could lead off hellofresh.com
  });
  return Buffer.from(data);
}

/**
 * GET /photos/<file>. Public, like the recipes that show them. `private` and a
 * day, not `immutable`: a photo someone deletes must not live on in the edge cache.
 */
export function servePhotos(photos) {
  return (req, res, next) => {
    const missing = () => res.status(404).json({ error: 'Photo not found' });
    if (!photos.enabled || !FILE_NAME.test(req.params.file)) return missing();
    res.sendFile(
      req.params.file,
      { root: photos.dir, cacheControl: false, headers: { 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } },
      (err) => {
        if (!err) return;
        if (res.headersSent) return next(err);
        res.removeHeader('Cache-Control');
        return err.status === 404 ? missing() : next(err);
      }
    );
  };
}
