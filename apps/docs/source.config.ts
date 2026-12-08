import { remarkMdxMermaid } from 'fumadocs-core/mdx-plugins';
import { defineConfig, defineDocs } from 'fumadocs-mdx/config';

export const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    // Development and deployment now live in apps/dev-docs. Keep them out if a copy returns.
    files: process.env.NODE_ENV === 'production' ? ['**/*.{md,mdx}', '!development/**', '!deployment/**'] : undefined,
  },
});

export default defineConfig({
  mdxOptions: { remarkPlugins: [remarkMdxMermaid] },
});
