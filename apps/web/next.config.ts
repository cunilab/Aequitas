import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const config: NextConfig = {
  reactStrictMode: true,
  experimental: { globalNotFound: true },
  async rewrites() {
    // next dev does not run worker.mjs. The Worker still proxies /api in production.
    if (process.env.NODE_ENV === 'production') return [];
    return [
      { source: '/api/:path*', destination: 'http://127.0.0.1:8787/api/:path*' },
      { source: '/docs/:path*', destination: 'http://127.0.0.1:3001/docs/:path*' },
    ];
  },
};

export default withNextIntl(config);
