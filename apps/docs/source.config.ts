import { remarkMdxMermaid } from 'fumadocs-core/mdx-plugins';
import { defineConfig, defineDocs } from 'fumadocs-mdx/config';

export const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    // Internal dev specs stay out of production builds; visible in `next dev`.
    files: process.env.NODE_ENV === 'production' ? ['**/*.{md,mdx}', '!development/**'] : undefined,
  },
});

export default defineConfig({
  mdxOptions: { remarkPlugins: [remarkMdxMermaid] },
});
