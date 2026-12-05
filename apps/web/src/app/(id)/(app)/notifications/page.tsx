'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BellOff, CalendarClock, ClipboardCheck, Eye, Lock, Receipt, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDemo } from '@/components/demo-context';
import { EmptyState, LinkButton, PageHeader, Segmented } from '@/components/kit';
import { notices, type Notice } from '@/lib/demo-data';
import { useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

const ICON = { task: ClipboardCheck, tax: Receipt, close: Lock, system: Settings, access: Eye, subscription: CalendarClock };

export default function NotificationsPage() {
  const { company, fakeSave, actorId } = useDemo();
  // Sign-in alerts go to the identity they concern, never to other members.
  const alerts: Notice[] = useStore().alerts.filter((a) => a.to === actorId).map((a) => ({ ...a, kind: 'access', href: '/profile', read: false }));
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const list = [...alerts, ...(company.hasData ? notices : [])];
  const rows = list.filter((n) => filter === 'all' || !n.read);
  return (
    <>
      <PageHeader
        title="Notifikasi"
        description="Tugas yang menunggu Anda, tenggat pajak, permintaan akses dukungan, status permintaan akun dan langganan perusahaan ini."
        actions={<Button variant="outline" className="h-9" onClick={() => fakeSave(undefined, 'Semua notifikasi akan ditandai sudah dibaca.')}>Tandai semua dibaca</Button>}
      />
      <div className="mb-4">
        <Segmented label="Saring notifikasi" value={filter} onChange={setFilter} options={[{ id: 'all', label: 'Semua', count: list.length }, { id: 'unread', label: 'Belum dibaca', count: list.filter((n) => !n.read).length }]} />
      </div>
      <div className="rounded-lg border bg-card">
        {rows.length === 0 ? (
          <EmptyState icon={BellOff} title="Tidak ada notifikasi">Notifikasi muncul saat ada draf yang menunggu Anda, tenggat pajak mendekat, atau pengaturan berubah.</EmptyState>
        ) : (
          <ul className="divide-y">
            {rows.map((n) => {
              const Icon = ICON[n.kind];
              return (
                <li key={n.id} className={cn('relative flex gap-4 px-5 py-4 hover:bg-muted/50', !n.read && 'bg-accent/40')}>
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <Link href={n.href} className={cn('text-sm after:absolute after:inset-0 hover:underline', !n.read && 'font-semibold')}>{n.title}</Link>
                    <p className="text-sm text-muted-foreground">{n.body}</p>
                    {n.actions && (
                      <div className="relative z-10 mt-2 flex flex-wrap gap-2">
                        {n.actions.map((a) => <LinkButton key={a.href} href={a.href} variant="outline" className="h-8">{a.label}</LinkButton>)}
                      </div>
                    )}
                  </div>
                  <div className="num shrink-0 text-xs text-muted-foreground">{dateTime(n.at)}</div>
                  {!n.read && <span className="sr-only">Belum dibaca</span>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
