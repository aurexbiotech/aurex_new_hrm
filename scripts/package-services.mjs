import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { access, cp, mkdir, readFile, realpath, rm, symlink } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';

// Next's file tracing cannot discover every optional/dynamic NestJS import.
// Include the complete installed production dependency graph, preserving Node
// resolution with private links rather than publishing workspace source/secrets.
export async function packageServices(root, runtime, finalRuntime) {
  const copied = new Map();
  const hoisted = new Set();
  async function locate(parent, name) {
    const require = createRequire(join(parent, 'package.json'));
    for (const directory of require.resolve.paths(name) ?? []) {
      const candidate = join(directory, name);
      try {
        await access(join(candidate, 'package.json'));
        return await realpath(candidate);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    return undefined;
  }
  async function link(parent, name, target) {
    const destination = join(parent, 'node_modules', name);
    await mkdir(dirname(destination), { recursive: true });
    await rm(destination, { recursive: true, force: true });
    const value =
      process.platform === 'win32'
        ? resolve(finalRuntime, relative(runtime, target))
        : relative(dirname(destination), target);
    await symlink(value, destination, process.platform === 'win32' ? 'junction' : 'dir');
  }
  async function copyPackage(source) {
    if (copied.has(source)) return copied.get(source);
    const metadata = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'));
    const destination = join(
      runtime,
      '.services',
      createHash('sha256').update(relative(root, source)).digest('hex').slice(0, 16),
    );
    copied.set(source, destination);
    await cp(source, destination, {
      recursive: true,
      filter(path) {
        const parts = relative(source, path).split(/[\\/]/);
        return !parts.some(
          (part) =>
            part === 'node_modules' ||
            part === '.git' ||
            part === '.data' ||
            part === '.env' ||
            part.startsWith('.env.'),
        );
      },
    });
    // Match pnpm's fallback hoisting for packages that rely on an ancestor's
    // peer (for example Nest's Express adapter importing rxjs).
    if (!hoisted.has(metadata.name)) {
      hoisted.add(metadata.name);
      await link(join(runtime, '.services'), metadata.name, destination);
    }
    const dependencies = new Set([
      ...Object.keys(metadata.dependencies ?? {}),
      ...Object.keys(metadata.optionalDependencies ?? {}),
      ...Object.keys(metadata.peerDependencies ?? {}).filter(
        (name) => !metadata.peerDependenciesMeta?.[name]?.optional,
      ),
    ]);
    for (const name of dependencies) {
      const dependency = await locate(source, name);
      if (!dependency) {
        if (metadata.dependencies?.[name] && !metadata.optionalDependencies?.[name])
          throw new Error(`Missing installed production dependency: ${metadata.name} -> ${name}`);
        continue;
      }
      await link(destination, name, await copyPackage(dependency));
    }
    return destination;
  }
  const visited = new Set();
  async function serviceDependencies(source, destination) {
    if (visited.has(source)) return;
    visited.add(source);
    const metadata = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'));
    for (const name of Object.keys(metadata.dependencies ?? {})) {
      const dependency = await locate(source, name);
      if (!dependency) throw new Error(`Missing service dependency: ${name}`);
      // tsup bundles workspace modules and their dependencies into each service.
      if (!name.startsWith('@aurex/')) await link(destination, name, await copyPackage(dependency));
    }
  }
  // Each compiled service has its own package scope and complete dependency links.
  for (const name of ['api', 'worker']) {
    visited.clear();
    const source = join(root, 'apps', name),
      destination = join(runtime, 'apps', name);
    await mkdir(destination, { recursive: true });
    await cp(join(source, 'dist'), join(destination, 'dist'), { recursive: true });
    await cp(join(source, 'package.json'), join(destination, 'package.json'));
    await serviceDependencies(source, destination);
    await link(join(runtime, 'apps/web'), `@aurex/${name}`, destination);
  }
  console.log(
    `Included ${copied.size} complete production dependency packages for API and scheduled jobs.`,
  );
}
