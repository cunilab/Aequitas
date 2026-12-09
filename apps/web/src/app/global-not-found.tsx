import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RootHtml } from '@/components/root-html';
import NotFound from './(id)/not-found';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('notFound');
  return { title: t('title') };
}

// Unmatched URLs have no root layout now that (id) and en each own one.
export default function GlobalNotFound() {
  return (
    <RootHtml lang="id">
      <NotFound />
    </RootHtml>
  );
}
