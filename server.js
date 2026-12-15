import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Hostinger can start either the repository or the extracted deployment folder.
// Keep this launcher independent of workspace packages and development tools.
// Some managed hosts load the entry with require(); keep its module graph synchronous.
async function start() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major !== 24) {
    throw new Error(
      `AUREX requires Node.js 24.x; this server is running ${process.version}. Select Node.js 24.x in Hostinger's deployment settings and redeploy.`,
    );
  }

  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535.');
  }

  process.env.NODE_ENV = 'production';
  process.env.PORT = String(port);
  process.env.HOSTNAME = '0.0.0.0';

  let entry;
  for (const path of [
    './apps/web/server.js',
    './standalone/apps/web/server.js',
    './dist/hostinger/standalone/apps/web/server.js',
  ]) {
    const candidate = new URL(path, import.meta.url);
    try {
      await access(candidate);
      entry = candidate;
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  if (!entry) {
    throw new Error('Web deployment output is missing. Run pnpm run build before pnpm start.');
  }

  console.log(`[AUREX web] Starting ${process.version} on 0.0.0.0:${port}`);
  console.log(`[AUREX web] Entry: ${fileURLToPath(entry)}`);
  await import(entry.href);
}

start().catch((error) => {
  console.error('[AUREX web] Startup failed:', error);
  process.exitCode = 1;
});
