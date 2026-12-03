import { docsSource } from '@/lib/docs_source';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import type { ReactNode } from 'react';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout tree={docsSource.getPageTree()} nav={{ title: 'Aequitas Docs' }}>
      {children}
    </DocsLayout>
  );
}
