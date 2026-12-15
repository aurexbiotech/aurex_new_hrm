import { defineConfig } from 'tsup';
export default defineConfig({
  entry: ['src/main.ts', 'src/cron.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  clean: true,
  noExternal: [/^@aurex\//],
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});
