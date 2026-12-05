import type { ReactNode } from 'react';
import { RootHtml } from '@/components/root-html';

export default function EnglishLayout({ children }: { children: ReactNode }) {
  return <RootHtml lang="en">{children}</RootHtml>;
}
