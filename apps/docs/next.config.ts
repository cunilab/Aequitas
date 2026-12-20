import { createMDX } from 'fumadocs-mdx/next';
import type { NextConfig } from 'next';

const withMDX = createMDX();

const config: NextConfig = {
  reactStrictMode: true,
  assetPrefix: '/docs',
  images: {
    // assetPrefix does not cover /_next/image, and the web Worker only forwards /docs.
    unoptimized: true,
  },
  async redirects() {
    return [
      { source: '/docs/id', destination: '/docs', permanent: true },
      // The old English guide is the only unprefixed article subtree. Assets keep their existing paths.
      { source: '/docs/user-guide/:path*', destination: '/docs/en/user-guide/:path*', permanent: true },
    ];
  },
  async rewrites() {
    return [{ source: '/docs/guide/:path*', destination: '/guide/:path*' }];
  },
};

export default withMDX(config);
