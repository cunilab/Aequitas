import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { DemoProvider } from '@/components/demo-context';
import { messagesLayout } from '@/i18n/client-messages';

const Messages = messagesLayout('(id)/(app)');

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Messages>
      <DemoProvider>
        <AppShell>{children}</AppShell>
      </DemoProvider>
    </Messages>
  );
}
