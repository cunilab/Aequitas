import type { Metadata } from 'next';
import { RootHtml } from '@/components/root-html';
import NotFound from './(id)/not-found';

export const metadata: Metadata = { title: 'Halaman tidak ditemukan — Aequitas' };

// Unmatched URLs have no root layout now that (id) and en each own one.
export default function GlobalNotFound() {
  return (
    <RootHtml lang="id">
      <NotFound />
    </RootHtml>
  );
}
