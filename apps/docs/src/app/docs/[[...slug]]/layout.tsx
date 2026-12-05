import { docsSource } from '@/lib/docs_source';
import { docsRoute, docsUrl } from '@/lib/i18n';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import type { ReactNode } from 'react';

export default async function Layout({ children, params }: {
  children: ReactNode;
  params: Promise<{ slug?: string[] }>;
}) {
  const { lang } = docsRoute((await params).slug);

  return (
    <DocsLayout
      i18n
      tree={docsSource.getPageTree(lang)}
      nav={{ title: lang === 'id' ? 'Dokumentasi Aequitas' : 'Aequitas Docs', url: docsUrl([], lang) }}
    >
      {children}
    </DocsLayout>
  );
}
