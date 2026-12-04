import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { DemoProvider } from '@/components/demo-context';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <DemoProvider>
      <AppShell>{children}</AppShell>
    </DemoProvider>
  );
}
