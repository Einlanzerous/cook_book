import { PrismaClient } from '@prisma/client';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { buildJwks, buildVerifier, buildGatewayVerifier } from './boot.js';
import { startMcp } from './mcp/http.js';
import { createMcpStatus } from './mcp/status.js';
import { warnUnboundOwners } from './services/identity.js';
import { readMigrations } from './health.js';
import { openPhotoStore } from './services/photos.js';

// Fail closed: a missing or unsafe auth configuration stops the process here,
// before it listens. There is no mode in which writes are open.
const config = loadConfig(process.env);
// One JWKS for both verifiers (web audience and heitan's MCP audience).
const jwks = config.authMode === 'access' ? buildJwks(config) : null;
const verifyAccess = buildVerifier(config, jwks);
const verifyGateway = buildGatewayVerifier(config, jwks);

const prisma = new PrismaClient();
const PORT = process.env.PORT || 3000;
// Set once startMcp returns; null while it is off or has not bound yet.
let mcp = null;
const mcpStatus = createMcpStatus({ getListener: () => mcp });
// Once, after the entrypoint's `migrate deploy`, and held so /healthz can still
// report it when the database is gone.
const migrations = await readMigrations(prisma);
const photos = await openPhotoStore({ dir: config.photoDir, publicOrigin: config.publicOrigin });
const app = createApp({ prisma, config, verifyAccess, mcpStatus, migrations, photos });

// Start server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT} (auth mode: ${config.authMode})`);
  warnUnboundOwners(prisma).catch((e) => console.warn(`auth.boot unbound-owner check failed: ${e.message}`));
});

// The MCP listener (COOK-49): its own internal port, off unless configured.
mcp = await startMcp(config, { prisma, verifyGateway, photos });

// Graceful shutdown
process.on('SIGINT', async () => {
  await mcp?.close();
  await prisma.$disconnect();
  process.exit(0);
});
