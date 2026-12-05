import { createMDX } from 'fumadocs-mdx/next';
import type { NextConfig } from 'next';

const withMDX = createMDX();

const config: NextConfig = {
  reactStrictMode: true,
  assetPrefix: '/docs',
  async rewrites() {
    return [{ source: '/docs/guide/:path*', destination: '/guide/:path*' }];
  },
};

export default withMDX(config);
