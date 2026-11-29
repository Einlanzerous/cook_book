/**
 * GET /healthz, no database (SATL-119): the contract on 200 and 503, the build
 * identity fallbacks and the boot-time migration read.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createHealthzHandler, readMigrations } from '../src/health.js';
import { resolveBuildIdentity } from '../src/buildIdentity.js';
import { createAuthKit } from './helpers/auth.js';

const SHA = 'a'.repeat(40);
const MIGRATIONS = { applied: 3, latest: '20261107120000_session_table' };
const up = { $queryRaw: async () => [{ '?column?': 1 }] };
const down = { $queryRaw: async () => { throw new Error('connect ECONNREFUSED'); } };
const hung = { $queryRaw: () => new Promise(() => {}) };

const mk = async (deps) => {
  const kit = await createAuthKit();
  return createApp({ config: kit.config, verifyAccess: kit.verifyAccess, log: () => {}, ...deps });
};
const mkHandler = (deps) => express().get('/healthz', createHealthzHandler({ migrations: MIGRATIONS, ...deps }));

describe('GET /healthz', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('answers 200 JSON with the contract, ahead of the SPA catch-all, without a session', async () => {
    vi.stubEnv('APP_VERSION', '1.2.3');
    vi.stubEnv('GIT_SHA', SHA);
    const res = await request(await mk({ prisma: up, migrations: MIGRATIONS })).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      status: 'ok',
      version: '1.2.3',
      sha: SHA,
      started_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      migrations: MIGRATIONS
    });
    expect(Date.parse(res.body.started_at)).toBeLessThanOrEqual(Date.now());
  });

  it('503 carries the same identity, started_at and migrations as the 200', async () => {
    vi.stubEnv('APP_VERSION', '1.2.3');
    vi.stubEnv('GIT_SHA', SHA);
    const ok = await request(await mk({ prisma: up, migrations: MIGRATIONS })).get('/healthz');
    const bad = await request(await mk({ prisma: down, migrations: MIGRATIONS })).get('/healthz');
    expect(ok.status).toBe(200);
    expect(bad.status).toBe(503);
    expect(bad.headers['content-type']).toMatch(/^application\/json/);
    expect(bad.body).toEqual({ ...ok.body, status: 'degraded' });
  });

  it('keeps sha and migrations as explicit nulls on an unstamped build that could not read them', async () => {
    vi.stubEnv('APP_VERSION', '');
    vi.stubEnv('GIT_SHA', '');
    for (const prisma of [up, down]) {
      const res = await request(await mk({ prisma })).get('/healthz');
      expect(res.body).toMatchObject({ version: 'dev', sha: null, migrations: null });
      expect(Object.keys(res.body)).toEqual(['status', 'version', 'sha', 'started_at', 'migrations']);
    }
  });

  it('answers 503 within the deadline when the database hangs, sharing one query between callers', async () => {
    const prisma = { $queryRaw: vi.fn(hung.$queryRaw) };
    const app = mkHandler({ prisma, timeoutMs: 50 });
    const results = await Promise.all([1, 2, 3].map(() => request(app).get('/healthz')));
    expect(results.map((r) => r.status)).toEqual([503, 503, 503]);
    expect(results[0].body.migrations).toEqual(MIGRATIONS);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('abandons a stuck query, so a database that comes back reads 200 again', async () => {
    const prisma = { $queryRaw: vi.fn(up.$queryRaw).mockImplementationOnce(hung.$queryRaw) };
    const app = mkHandler({ prisma, timeoutMs: 20, staleMs: 40 });
    expect((await request(app).get('/healthz')).status).toBe(503);
    await new Promise((r) => setTimeout(r, 50));
    expect((await request(app).get('/healthz')).status).toBe(200);
  });

  it('probes again on each request once the last query has settled', async () => {
    const prisma = { $queryRaw: vi.fn(up.$queryRaw).mockImplementationOnce(down.$queryRaw) };
    const app = mkHandler({ prisma });
    expect((await request(app).get('/healthz')).status).toBe(503);
    expect((await request(app).get('/healthz')).status).toBe(200);
  });
});

describe('resolveBuildIdentity', () => {
  it('passes a release identity through', () => {
    expect(resolveBuildIdentity({ APP_VERSION: '2.7.0', GIT_SHA: SHA })).toEqual({ version: '2.7.0', sha: SHA });
  });

  it.each([undefined, '', '  ', 'latest', 'v1.2.3', '1.2', 'main'])('reports dev for version %j', (APP_VERSION) => {
    expect(resolveBuildIdentity({ APP_VERSION }).version).toBe('dev');
  });

  it.each([undefined, '', '  ', 'latest', 'abc1234', 'a'.repeat(41), 'A'.repeat(40)])('reports a null sha for %j', (GIT_SHA) => {
    expect(resolveBuildIdentity({ GIT_SHA }).sha).toBeNull();
  });
});

describe('readMigrations', () => {
  const rows = (...names) => ({ $queryRaw: async () => names.map((migration_name) => ({ migration_name })) });
  const log = () => {};

  it('reports the count and the first (newest) id', async () => {
    expect(await readMigrations(rows('b', 'a'), { log })).toEqual({ applied: 2, latest: 'b' });
  });

  it('reports zero, with a null latest, only when zero rows were read', async () => {
    expect(await readMigrations(rows(), { log })).toEqual({ applied: 0, latest: null });
  });

  it('is null when the read fails or hangs', async () => {
    expect(await readMigrations(down, { log })).toBeNull();
    expect(await readMigrations(hung, { log, timeoutMs: 20 })).toBeNull();
  });

  it.each([null, '', 'a\nb', 'x'.repeat(256)])('is null for an id that is not a short printable string: %j', async (name) => {
    expect(await readMigrations(rows(name), { log })).toBeNull();
  });
});
