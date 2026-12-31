/**
 * COOK-19: photo storage. Upload, the sized variants, imports copied locally,
 * portraits, and clean-up when the last thing showing a photo goes away.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import sharp from 'sharp';
import { createPhotoStore, openPhotoStore, noPhotoStore, looksLikePhoto, isLocalPhoto, MAX_PHOTO_BYTES } from '../src/services/photos.js';
import { createRecipe } from '../src/services/recipes.js';
import { describeDb, createScratchDb } from './helpers/db.js';
import { createTestApp, authed } from './helpers/auth.js';

const picture = (width, height, colour = '#a63') => sharp({ create: { width, height, channels: 3, background: colour } });
const files = async (dir) => (await readdir(dir)).filter((f) => f !== 'tmp').sort();
const quiet = () => {};
const HF = 'https://img.hellofresh.com/f_auto/hellofresh_s3/image/made-up.jpg';

describe('photo store', () => {
  let dir; let store;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'cook-photos-'));
    store = await openPhotoStore({ dir, log: quiet });
    return () => rm(dir, { recursive: true, force: true });
  });
  const fileOf = (url, suffix = '') => path.join(dir, path.basename(url).replace('.webp', `${suffix}.webp`));

  it('writes one WebP per width, never enlarging, and leaves nothing in tmp', async () => {
    const url = await store.save(await picture(2400, 1800).jpeg().toBuffer());
    expect(url).toMatch(/^\/photos\/[0-9a-f]{32}\.webp$/);
    const widths = [];
    for (const s of ['', '-960', '-480']) {
      const m = await sharp(fileOf(url, s)).metadata();
      widths.push([m.format, m.width]);
    }
    expect(widths).toEqual([['webp', 1920], ['webp', 960], ['webp', 480]]);
    expect(await readdir(path.join(dir, 'tmp'))).toEqual([]);

    const small = await store.save(await picture(300, 200).png().toBuffer());
    expect((await sharp(fileOf(small)).metadata()).width).toBe(300);
  });

  it('turns the picture upright and drops its metadata, location included', async () => {
    const withExif = await picture(400, 200)
      .withExif({ IFD0: { Orientation: '6' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' } })
      .withMetadata({ orientation: 6 })
      .jpeg().toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeTruthy();
    const m = await sharp(fileOf(await store.save(withExif))).metadata();
    expect([m.width, m.height]).toEqual([200, 400]);
    expect(m.exif).toBeUndefined();
    expect(m.orientation).toBeUndefined();
  });

  it('gives the same photo the same URL', async () => {
    const bytes = await picture(500, 500).png().toBuffer();
    expect(await store.save(bytes)).toBe(await store.save(bytes));
    expect(await files(dir)).toHaveLength(3);
  });

  it('refuses what is not a photo, whatever it claims to be, and damaged photos', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
    expect(looksLikePhoto(svg)).toBe(false);
    for (const bad of [svg, Buffer.from('hello'), Buffer.alloc(0), {}]) {
      await expect(store.save(bad)).rejects.toMatchObject({ status: 415 });
    }
    const cut = (await picture(500, 500).jpeg().toBuffer()).subarray(0, 60);
    await expect(store.save(cut)).rejects.toMatchObject({ status: 400 });
    expect(await files(dir)).toEqual([]);
  });

  it('copies HelloFresh photos only, and keeps the link when the copy fails', async () => {
    const bytes = await picture(800, 600).jpeg().toBuffer();
    const fetchImage = vi.fn().mockResolvedValue(bytes);
    const s = createPhotoStore({ dir, sharp, log: quiet, fetchImage });
    expect(isLocalPhoto(await s.localise(HF))).toBe(true);
    fetchImage.mockClear();
    for (const url of ['https://example.com/a.jpg', 'http://127.0.0.1:5432/x', 'https://hellofresh.com.evil.test/a.jpg', 'http://img.hellofresh.com/a.jpg', null, undefined]) {
      expect(await s.localise(url)).toBe(url);
    }
    expect(fetchImage).not.toHaveBeenCalled();
    fetchImage.mockRejectedValueOnce(new Error('timeout'));
    expect(await s.localise(HF)).toBe(HF);
  });

  it('is off, and says so, when PHOTO_DIR is unset or unusable', async () => {
    const log = vi.fn();
    expect(await openPhotoStore({ dir: null, log })).toBe(noPhotoStore);
    const file = path.join(dir, 'a-file');
    await writeFile(file, '');
    expect(await openPhotoStore({ dir: file, log })).toBe(noPhotoStore);
    expect(log.mock.calls.map((c) => c[0])).toEqual([expect.stringMatching(/PHOTO_DIR unset/), expect.stringMatching(/ERROR, disabled/)]);
    await expect(noPhotoStore.save()).rejects.toThrow('photo storage is off');
    expect(await noPhotoStore.localise(HF)).toBe(HF);
  });
});

describeDb('photos over HTTP', () => {
  let db; let dir; let app; let me; let myId; let theirs;
  let jpeg;
  beforeAll(async () => {
    vi.spyOn(console, 'error').mockImplementation(quiet);
    db = await createScratchDb();
    dir = await mkdtemp(path.join(os.tmpdir(), 'cook-photos-'));
    jpeg = await picture(1000, 750).jpeg().toBuffer();
    await openPhotoStore({ dir, log: quiet });
    const photos = createPhotoStore({ dir, sharp, log: quiet, publicOrigin: 'https://commonplace.test', fetchImage: async () => jpeg });
    const t = await createTestApp(db.prisma, { appOptions: { photos } });
    app = t.app;
    me = authed(app, await t.signIn('mara@example.com'));
    theirs = authed(app, await t.signIn('theo@example.com'));
    myId = (await me.get('/api/me')).body.contributor.id;
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await db?.drop();
    await rm(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await db.prisma.recipe.deleteMany();
    await db.prisma.contributor.updateMany({ data: { portraitUrl: null } });
    for (const f of await files(dir)) await rm(path.join(dir, f));
  });

  const upload = async (as = me) => (await as.post('/api/photos').set('Content-Type', 'image/jpeg').send(jpeg).expect(201)).body.url;
  const add = async (imageUrl, as = me) => (await as.post('/api/recipes').send({ title: 'Soup', imageUrl }).expect(201)).body;

  it('uploads, then serves every size as WebP without letting shared caches keep it', async () => {
    const url = await upload();
    for (const u of [url, url.replace('.webp', '-960.webp'), url.replace('.webp', '-480.webp')]) {
      const res = await request(app).get(u).expect(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect(res.headers['cache-control']).toBe('private, max-age=86400');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    }
  });

  it('answers 404, never the web page, for a photo that is not there or a name that is not one', async () => {
    const none = `/photos/${'0'.repeat(32)}.webp`;
    for (const u of [none, '/photos/tmp', '/photos/..%2f..%2fetc%2fpasswd', '/photos/a.webp']) {
      const res = await request(app).get(u);
      expect(res.status, u).toBe(404);
      expect(res.body, u).toEqual({ error: 'Photo not found' });
      expect(res.headers['cache-control'] ?? '', u).not.toContain('max-age=86400');
    }
  });

  it('needs a session, an image type, and a size under the cap', async () => {
    expect((await request(app).post('/api/photos').set('Content-Type', 'image/jpeg').send(jpeg)).status).toBe(401);
    expect((await me.post('/api/photos').set('Content-Type', 'image/svg+xml').send('<svg/>')).status).toBe(415);
    expect((await me.post('/api/photos').set('Content-Type', 'application/json').send({})).status).toBe(415);
    const big = await me.post('/api/photos').set('Content-Type', 'image/jpeg').send(Buffer.alloc(MAX_PHOTO_BYTES + 1));
    expect([big.status, big.body.error]).toEqual([413, 'That photo is too large (at most 15 MB)']);
    expect(await files(dir)).toEqual([]);
  });

  it('lets an image body through on that path alone', async () => {
    for (const p of ['/api/recipes', '/api/photos/x', '/api/me/portrait']) {
      expect((await me.post(p).set('Content-Type', 'image/jpeg').send(jpeg)).status, p).toBe(415);
    }
  });

  it('deleting a recipe deletes its photo, unless another recipe shows it', async () => {
    const url = await upload();
    const a = await add(url);
    const b = await add(url);
    await me.delete(`/api/recipes/${a.id}`).expect(204);
    await request(app).get(url).expect(200);
    await me.delete(`/api/recipes/${b.id}`).expect(204);
    expect(await files(dir)).toEqual([]);
    await request(app).get(url).expect(404);
  });

  it('counts a recipe that names one of our photos by its full link or by a smaller size', async () => {
    const url = await upload();
    const a = await add(url);
    const full = await add(`https://commonplace.test${url}`);
    const small = await add(`https://commonplace.test${url.replace('.webp', '-480.webp')}`);
    expect([full.imageUrl, small.imageUrl]).toEqual([url, url]);
    await me.delete(`/api/recipes/${a.id}`).expect(204);
    expect(await files(dir)).toHaveLength(3);
    const elsewhere = `https://elsewhere.test${url}`;
    expect((await add(elsewhere)).imageUrl).toBe(elsewhere);
  });

  it('an edit that fails leaves no copied photo behind', async () => {
    const r = await add(null);
    await me.put(`/api/recipes/${r.id}`).send({ imageUrl: HF, servings: 'many' }).expect(500);
    expect(await files(dir)).toEqual([]);
  });

  it('a refused delete keeps the photo', async () => {
    const r = await add(await upload());
    await theirs.delete(`/api/recipes/${r.id}`).expect(403);
    expect(await files(dir)).toHaveLength(3);
  });

  it('replacing the photo removes the old one; an edit that omits it changes nothing', async () => {
    const r = await add(await upload());
    await me.put(`/api/recipes/${r.id}`).send({ title: 'Better soup' }).expect(200);
    expect(await files(dir)).toHaveLength(3);
    const res = await me.put(`/api/recipes/${r.id}`).send({ imageUrl: 'https://example.com/a.jpg' }).expect(200);
    expect(res.body.imageUrl).toBe('https://example.com/a.jpg');
    expect(await files(dir)).toEqual([]);
  });

  it('an imported HelloFresh photo is copied on create, and on editing an older recipe', async () => {
    expect(isLocalPhoto((await add(HF)).imageUrl)).toBe(true);
    const old = await db.prisma.recipe.create({ data: { title: 'Old', imageUrl: HF, contributorId: myId } });
    const edited = await me.put(`/api/recipes/${old.id}`).send({ imageUrl: HF }).expect(200);
    expect(isLocalPhoto(edited.body.imageUrl)).toBe(true);
    await me.put('/api/recipes/no-such-id').send({ imageUrl: HF }).expect(404);
  });

  it('a recipe that cannot be saved leaves no copied photo behind', async () => {
    const photos = createPhotoStore({ dir, sharp, log: quiet, fetchImage: async () => jpeg });
    await expect(createRecipe(db.prisma, { id: 'nobody' }, { title: 'x', imageUrl: HF }, { photos })).rejects.toThrow();
    expect(await files(dir)).toEqual([]);
  });

  it('a portrait is your own, must be an uploaded photo, and is cleaned up when it goes', async () => {
    const url = await upload();
    expect((await me.put('/api/me/portrait').send({ portraitUrl: url }).expect(200)).body).toEqual({ portraitUrl: url });
    expect((await request(app).get(`/api/contributors/${myId}`)).body.portraitUrl).toBe(url);
    expect(await db.prisma.contributor.count({ where: { portraitUrl: url } })).toBe(1);
    for (const portraitUrl of ['https://example.com/me.jpg', `/photos/${'0'.repeat(32)}.webp`, 7, undefined]) {
      expect((await me.put('/api/me/portrait').send({ portraitUrl })).status).toBe(400);
    }
    const r = await add(url); // the same picture on a recipe keeps it alive
    await me.put('/api/me/portrait').send({ portraitUrl: null }).expect(200);
    expect(await files(dir)).toHaveLength(3);
    await me.delete(`/api/recipes/${r.id}`).expect(204);
    expect(await files(dir)).toEqual([]);
  });

  it('without PHOTO_DIR the site works: uploads say 503 and links are kept', async () => {
    const t = await createTestApp(db.prisma);
    const as = authed(t.app, await t.signIn('mara@example.com'));
    expect((await request(t.app).get('/api/photos')).body).toEqual({ enabled: false, maxBytes: MAX_PHOTO_BYTES });
    expect((await as.post('/api/photos').set('Content-Type', 'image/jpeg').send(jpeg)).status).toBe(503);
    expect((await as.post('/api/recipes').send({ title: 'Soup', imageUrl: HF })).body.imageUrl).toBe(HF);
  });
});
