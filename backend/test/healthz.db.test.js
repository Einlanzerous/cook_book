/** /healthz against a real Postgres (SATL-119): the migration read and the 503. */
import { readdirSync } from 'node:fs';
import { it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { readMigrations } from '../src/health.js';
import { createAuthKit } from './helpers/auth.js';
import { describeDb, createScratchDb, migrationsDir } from './helpers/db.js';

const onDisk = readdirSync(migrationsDir, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();
const log = () => {};

describeDb('/healthz against Postgres', () => {
  let db;
  beforeAll(async () => { db = await createScratchDb(); });
  afterAll(async () => { await db?.drop(); });

  it('reads every applied migration and serves it on 200, then on 503 once the database is gone', async () => {
    const migrations = await readMigrations(db.prisma, { log });
    expect(migrations).toEqual({ applied: onDisk.length, latest: onDisk.at(-1) });

    const kit = await createAuthKit();
    const mk = (prisma) => createApp({ prisma, config: kit.config, verifyAccess: kit.verifyAccess, migrations, log });
    const ok = await request(mk(db.prisma)).get('/healthz');
    expect(ok.status).toBe(200);

    // Port 1 refuses: a real client with no database behind it.
    const dead = new PrismaClient({ datasources: { db: { url: 'postgresql://postgres@127.0.0.1:1/gone_test' } } });
    try {
      const bad = await request(mk(dead)).get('/healthz');
      expect(bad.status).toBe(503);
      expect(bad.body).toEqual({ ...ok.body, status: 'degraded' });
    } finally {
      await dead.$disconnect();
    }
  });

  it('ignores rolled-back and unfinished rows, and reads zero as zero', async () => {
    const scratch = await createScratchDb();
    try {
      await scratch.prisma.$executeRaw`
        UPDATE "_prisma_migrations" SET rolled_back_at = now() WHERE migration_name = ${onDisk.at(-1)}`;
      await scratch.prisma.$executeRaw`
        UPDATE "_prisma_migrations" SET finished_at = NULL WHERE migration_name = ${onDisk.at(-2)}`;
      expect(await readMigrations(scratch.prisma, { log })).toEqual({ applied: onDisk.length - 2, latest: onDisk.at(-3) });

      await scratch.prisma.$executeRaw`DELETE FROM "_prisma_migrations"`;
      expect(await readMigrations(scratch.prisma, { log })).toEqual({ applied: 0, latest: null });

      await scratch.prisma.$executeRaw`DROP TABLE "_prisma_migrations"`;
      expect(await readMigrations(scratch.prisma, { log })).toBeNull();
    } finally {
      await scratch.drop();
    }
  });
});
