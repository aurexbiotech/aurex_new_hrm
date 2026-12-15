import {
  access,
  copyFile,
  cp,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
  lstat,
  readdir,
  realpath,
  stat,
  symlink,
} from 'node:fs/promises';
import { basename, dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageServices } from './package-services.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const standalone = resolve(root, 'apps/web/.next/standalone');
const output = resolve(root, 'dist/hostinger');
const temporary = resolve(root, 'dist/hostinger-staging');
const runtime = resolve(temporary, 'standalone');
const generatedEntry = resolve(standalone, 'apps/web/server.js');
await access(generatedEntry);
await access(resolve(root, 'apps/web/.next/static'));

// Restrict cleanup to these two task-owned build directories.
const dist = resolve(root, 'dist');
if (dirname(output) !== dist || dirname(temporary) !== dist) {
  throw new Error('Refusing to package outside the project dist directory.');
}

const safeFile = (source) => {
  const name = basename(source);
  return name !== '.env' && !name.startsWith('.env.') && !['.data', '.git'].includes(name);
};

await mkdir(dist, { recursive: true });
await rm(temporary, { recursive: true, force: true });
if (process.platform === 'win32') {
  // Windows standalone output uses junctions. Rebase them into the final build
  // folder instead of asking fs.cp to create privileged directory symlinks.
  const inside = (base, path) => {
    const part = relative(base, path);
    return part !== '..' && !part.startsWith('..\\') && !isAbsolute(part);
  };
  async function copyWindows(source, destination) {
    if (!safeFile(source)) return;
    const info = await lstat(source);
    if (info.isSymbolicLink()) {
      const actual = await realpath(source);
      const base = inside(standalone, actual) ? standalone : root;
      if (!inside(base, actual)) throw new Error('Dependency link escapes the project.');
      const part = relative(base, actual);
      const traced = resolve(standalone, part);
      await access(traced);
      await mkdir(dirname(destination), { recursive: true });
      if ((await stat(traced)).isDirectory()) {
        await symlink(resolve(output, 'standalone', part), destination, 'junction');
      } else {
        await copyFile(traced, destination);
      }
    } else if (info.isDirectory()) {
      await mkdir(destination, { recursive: true });
      for (const name of await readdir(source)) {
        await copyWindows(resolve(source, name), resolve(destination, name));
      }
    } else {
      await copyFile(source, destination);
    }
  }
  await copyWindows(standalone, runtime);
} else {
  await cp(standalone, runtime, {
    recursive: true,
    verbatimSymlinks: true,
    filter: safeFile,
  });
}
await cp(resolve(root, 'apps/web/.next/static'), resolve(runtime, 'apps/web/.next/static'), {
  recursive: true,
});
// Framework adapters expect a Next.js output directory containing these siblings.
await cp(resolve(root, 'apps/web/.next/static'), resolve(temporary, 'static'), {
  recursive: true,
});
try {
  const source = resolve(root, 'apps/web/public');
  await access(source);
  await cp(source, resolve(runtime, 'apps/web/public'), { recursive: true, filter: safeFile });
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

await copyFile(resolve(root, 'server.js'), resolve(temporary, 'server.js'));
await copyFile(resolve(root, 'server.js'), resolve(runtime, 'server.js'));
await copyFile(resolve(root, 'cron.js'), resolve(runtime, 'cron.js'));
await copyFile(resolve(root, 'cron.js'), resolve(temporary, 'cron.js'));
await packageServices(root, runtime, resolve(output, 'standalone'));
const metadata = JSON.parse(await readFile(resolve(runtime, 'package.json'), 'utf8'));
metadata.main = 'server.js';
metadata.type = 'module';
metadata.engines = { node: '>=24 <25' };
metadata.scripts = { start: 'node server.js' };
delete metadata.devDependencies;
await writeFile(resolve(temporary, 'package.json'), JSON.stringify(metadata, null, 2) + '\n');
await writeFile(resolve(runtime, 'package.json'), JSON.stringify(metadata, null, 2) + '\n');
await writeFile(resolve(temporary, '.node-version'), '24\n');
await access(resolve(runtime, 'server.js'));
await access(resolve(runtime, 'apps/web/server.js'));
await access(resolve(runtime, 'apps/web/.next/BUILD_ID'));
await access(resolve(temporary, 'static'));
await rm(output, { recursive: true, force: true });
await rename(temporary, output);
console.log('Hostinger web output: dist/hostinger');
console.log(
  'Next.js adapter output: dist/hostinger/standalone/server.js and dist/hostinger/static',
);
console.log('Production entry: server.js (Node.js 24, PORT or default 3000)');
