import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';
const config: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  allowedDevOrigins: process.env.APP_ORIGIN ? [new URL(process.env.APP_ORIGIN).hostname] : [],
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  outputFileTracingIncludes: {
    '/*': [
      '../api/dist/**/*',
      '../worker/dist/**/*',
      '../../node_modules/.pnpm/serverless-http*/node_modules/serverless-http/**/*',
    ],
  },
  transpilePackages: ['@aurex/contracts', '@aurex/domain', '@aurex/db'],
  poweredByHeader: false,
  webpack(config, { isServer }) {
    if (process.env.AUREX_DISABLE_BUILD_CACHE === '1') config.cache = false;
    // Workspace symlinks resolve outside node_modules, so explicitly retain the
    // already-built service modules as Node dependencies instead of bundling Nest.
    if (isServer)
      config.externals.push({
        '@aurex/api': 'commonjs @aurex/api',
        '@aurex/worker': 'commonjs @aurex/worker',
      });
    return config;
  },
  devIndicators: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  serverExternalPackages: [
    '@aurex/api',
    '@aurex/worker',
    '@prisma/client',
    '@prisma/adapter-mariadb',
    'mariadb',
    'serverless-http',
  ],
};
export default config;
