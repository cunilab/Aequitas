import { createMDX } from 'fumadocs-mdx/next';
import type { NextConfig } from 'next';

const withMDX = createMDX();

const config: NextConfig = {
  reactStrictMode: true,
  assetPrefix: '/dev-docs',
  images: {
    // assetPrefix does not cover /_next/image.
    unoptimized: true,
  },
  async rewrites() {
    return [{ source: '/dev-docs/guide/:path*', destination: '/guide/:path*' }];
  },
};

export default withMDX(config);
