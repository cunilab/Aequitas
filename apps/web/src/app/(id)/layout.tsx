import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { RootHtml } from '@/components/root-html';
import { SessionProvider } from '@/components/session-context';

export const metadata: Metadata = {
  title: 'Aequitas — Pembukuan',
  description: 'Prototipe tampilan Aequitas',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <RootHtml lang="id">
      <SessionProvider>{children}</SessionProvider>
    </RootHtml>
  );
}
