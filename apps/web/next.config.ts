import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// build-pages.mjs sets the language and builds plain files, which worker.mjs serves. Without it, as in
// `next dev`, the app is a server.
const staticBuild: NextConfig = { output: 'export' };
const server: NextConfig = {
  async rewrites() {
    // next dev does not run worker.mjs. The Worker still proxies /api in production.
    if (process.env.NODE_ENV === 'production') return [];
    return [
      { source: '/api/:path*', destination: 'http://127.0.0.1:8787/api/:path*' },
      { source: '/docs/:path*', destination: 'http://127.0.0.1:3001/docs/:path*' },
    ];
  },
};

const config: NextConfig = {
  reactStrictMode: true,
  experimental: { globalNotFound: true },
  // The same for both language builds; null lets Next make its own.
  generateBuildId: () => process.env.AEQUITAS_BUILD_ID ?? null,
  ...(process.env.AEQUITAS_STATIC_LOCALE ? staticBuild : server),
};

export default withNextIntl(config);
