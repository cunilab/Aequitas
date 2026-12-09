import { DocsProvider } from '@/components/docs-provider';
import type { ReactNode } from 'react';
import '../globals.css';

export default function Layout({ children }: { children: ReactNode }) {
  return <DocsProvider>{children}</DocsProvider>;
}
