'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BellOff, CalendarClock, ClipboardCheck, Eye, Lock, Receipt, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDemo } from '@/components/demo-context';
import { EmptyState, LinkButton, PageHeader, Segmented } from '@/components/kit';
import { notices, type Notice } from '@/lib/demo-data';
import { uiText } from '@/i18n/labels';
import { useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const ICON = { task: ClipboardCheck, tax: Receipt, close: Lock, system: Settings, access: Eye, subscription: CalendarClock };

export default function NotificationsPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, fakeSave, actorId, live } = useDemo();
  // Sign-in alerts go to the identity they concern, never to other members.
  const alerts: Notice[] = useStore().alerts.filter((a) => a.to === actorId).map((a) => ({ ...a, kind: 'access', href: '/profile', read: false }));
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const list = [...alerts, ...(company.hasData ? notices : [])];
  const rows = list.filter((n) => filter === 'all' || !n.read);
  // Nothing sends in-app notifications yet, so a live user is told that instead of seeing samples.
  if (live)
    return (
      <>
        <PageHeader title={t('notifications.notifications')} />
        <div className="rounded-lg border bg-card">
          <EmptyState icon={BellOff} title={t('notifications.notAvailableYet')}>{t('notifications.checkThePages')}</EmptyState>
        </div>
      </>
    );
  return (
    <>
      <PageHeader
        title={t('notifications.notifications')}
        description={t('notifications.workWaitingYouTaxDeadlines')}
        actions={<Button variant="outline" className="h-9" onClick={() => fakeSave(undefined, t('notifications.allNotificationsWillMarkedRead'))}>{t('notifications.markAllRead')}</Button>}
      />
      <div className="mb-4">
        <Segmented label={t('notifications.filterNotifications')} value={filter} onChange={setFilter} options={[{ id: 'all', label: t('audit.all'), count: list.length }, { id: 'unread', label: t('notifications.unread'), count: list.filter((n) => !n.read).length }]} />
      </div>
      <div className="rounded-lg border bg-card">
        {rows.length === 0 ? (
          <EmptyState icon={BellOff} title={t('notifications.thereAreNoNotifications')}>{t('notifications.aNotificationAppearsDraftWaiting')}</EmptyState>
        ) : (
          <ul className="divide-y">
            {rows.map((n) => {
              const Icon = ICON[n.kind];
              return (
                <li key={n.id} className={cn('relative flex gap-4 px-5 py-4 hover:bg-muted/50', !n.read && 'bg-accent/40')}>
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <Link href={n.href} className={cn('text-sm after:absolute after:inset-0 hover:underline', !n.read && 'font-semibold')}>{uiText(t, n.title)}</Link>
                    <p className="text-sm text-muted-foreground">{uiText(t, n.body)}</p>
                    {n.actions && (
                      <div className="relative z-10 mt-2 flex flex-wrap gap-2">
                        {n.actions.map((a) => <LinkButton key={a.href} href={a.href} variant="outline" className="h-8">{uiText(t, a.label)}</LinkButton>)}
                      </div>
                    )}
                  </div>
                  <div className="num shrink-0 text-xs text-muted-foreground">{fmt.dateTime(n.at)}</div>
                  {!n.read && <span className="sr-only">{t('notifications.unread')}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
