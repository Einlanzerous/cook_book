/**
 * `GET /healthz` — the estate health contract (PRINCIPLES §4, SATL-119):
 * `{ status, version, sha, started_at, migrations }`, the same shape on 200
 * and 503.
 */
import { resolveBuildIdentity } from './buildIdentity.js';

/** When this process started (RFC 3339, UTC). */
export const STARTED_AT = new Date(Date.now() - process.uptime() * 1000).toISOString();

// Under the prober's own deadline, so a hung database is answered with a 503
// body that names the build instead of a timeout that names nothing.
const PROBE_TIMEOUT_MS = 2000;
// A probe stuck longer than this is abandoned, so one dead connection cannot
// hold the endpoint at 503 after the database is back.
const PROBE_STALE_MS = 10_000;
// Boot waits no longer than this for the migration read.
const MIGRATIONS_TIMEOUT_MS = 5000;
const MIGRATION_ID_MAX = 255;

function withTimeout(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

/**
 * The migrations the database says are applied, for the boot to hold in memory:
 * `{ applied, latest }`, or `null` when they could not be read. Never throws.
 * `applied: 0` is only ever a successful read of no rows.
 */
export async function readMigrations(prisma, { timeoutMs = MIGRATIONS_TIMEOUT_MS, log = console.warn } = {}) {
  try {
    const rows = await withTimeout(
      prisma.$queryRaw`
        SELECT migration_name FROM "_prisma_migrations"
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
        ORDER BY finished_at DESC, migration_name DESC`,
      timeoutMs
    );
    if (rows.length === 0) return { applied: 0, latest: null };
    const latest = rows[0].migration_name;
    // Reported as read or not at all: an id that is not a short printable
    // string is not repaired into one.
    if (typeof latest !== 'string' || latest === '' || latest.length > MIGRATION_ID_MAX || /\p{Cc}/u.test(latest)) {
      log('health.migrations unreadable: latest id is not a short printable string');
      return null;
    }
    return { applied: rows.length, latest };
  } catch (err) {
    log(`health.migrations unreadable: ${err?.code ?? err?.name ?? 'Error'}`);
    return null;
  }
}

/**
 * "Can the database answer now?" Concurrent requests share one query, so an
 * unauthenticated endpoint cannot drain the connection pool.
 */
function createDatabaseProbe(prisma, { timeoutMs, staleMs }) {
  let inFlight = null;
  return async () => {
    if (!inFlight || Date.now() - inFlight.since >= staleMs) {
      const probe = { since: Date.now() };
      probe.result = (async () => prisma.$queryRaw`SELECT 1`)()
        .then(() => true, () => false)
        .finally(() => {
          if (inFlight === probe) inFlight = null;
        });
      inFlight = probe;
    }
    return withTimeout(inFlight.result, timeoutMs).catch(() => false);
  };
}

/**
 * @param {object} deps
 * @param {object} deps.prisma
 * @param {{ applied: number, latest: string | null } | null} deps.migrations  readMigrations() at boot
 */
export function createHealthzHandler({ prisma, migrations, timeoutMs = PROBE_TIMEOUT_MS, staleMs = PROBE_STALE_MS }) {
  const databaseAnswers = createDatabaseProbe(prisma, { timeoutMs, staleMs });
  return async (req, res) => {
    const up = await databaseAnswers();
    res.set('Cache-Control', 'no-store');
    res.status(up ? 200 : 503).json({
      status: up ? 'ok' : 'degraded',
      ...resolveBuildIdentity(),
      started_at: STARTED_AT,
      migrations
    });
  };
}
