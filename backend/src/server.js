import { env } from './config/env.js';
import { createApp } from './app.js';
import { prisma } from './lib/prisma.js';
import { startSweepTimer } from './modules/allocations/sweep.service.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`FoodRescue API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});
server.on('error', (err) => {
  // Most often: another back-end already uses this port
  console.error(err.code === 'EADDRINUSE' ? `Port ${env.PORT} is already in use. Stop the other back-end or set another PORT.` : `Server error: ${err.message}`);
  process.exit(1);
});

// Once a minute: expiry notices and near-expiry alerts even when nobody is using the app
const sweepTimer = startSweepTimer(60);

let stopping = false;
async function shutdown(signal, code = 0) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} received, shutting down...`);
  clearInterval(sweepTimer);
  // Do not wait forever for open connections
  setTimeout(() => process.exit(code), 10_000).unref();
  server.close(async () => {
    await prisma.$disconnect().catch(() => {});
    process.exit(code);
  });
}
// A background promise that fails without a handler is logged, not fatal: one failed
// notification or map lookup must not stop the server for everyone.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandled rejection]', reason instanceof Error ? reason.stack : reason);
});
// A truly unexpected error leaves the process in an unknown state: log it and exit, so the
// host (Render) starts a fresh process. Transactions that were open simply roll back.
process.on('uncaughtException', (err) => {
  console.error('[uncaught exception]', err.stack ?? err);
  shutdown('uncaughtException', 1);
});
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
