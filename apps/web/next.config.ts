import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  experimental: { globalNotFound: true },
  async rewrites() {
    // next dev does not run worker.mjs. The Worker still proxies /api in production.
    if (process.env.NODE_ENV === 'production') return [];
    return [{ source: '/api/:path*', destination: 'http://127.0.0.1:8787/api/:path*' }];
  },
};

export default config;
