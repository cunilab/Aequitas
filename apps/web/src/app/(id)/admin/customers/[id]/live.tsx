'use client';

import { useEffect, useState } from 'react';
import { SubscriptionPill } from '@/components/account-views';
import { ConfirmAction } from '@/components/confirm';
import { Facts, Notice, PageHeader, Panel } from '@/components/kit';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, ApiError } from '@/lib/api';
import type { Subscription } from '@/lib/demo-data';
import { subscriptionLabel } from '@/i18n/labels';
import { dateTime } from '@/lib/format';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

type Owner = { identity_id: string; name: string; email: string };
type SessionRow = { id: string; started_at: string; user_agent: string | null; place: string | null };
type Detail = {
  id: string;
  name: string;
  status: Subscription;
  seat_limit: number;
  seats_used: number;
  owner: Owner | null;
  sessions: SessionRow[];
  setup: { pending: boolean; kind: string; expires_at: string } | null;
};

export function CustomerLive({ id }: { id: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    api<Detail>(`/api/admin/companies/${id}`)
      .then((body) => {
        if (!cancel) setDetail(body);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof ApiError ? err.message : t('adminCustomersIdLive.customerCouldNotBeLoaded'));
      });
    return () => {
      cancel = true;
    };
  }, [id]);

  const sendSetup = () => {
    const identity = detail?.owner?.identity_id;
    if (!identity) return;
    setNotice(null);
    api(`/api/admin/identities/${identity}/setup-link`, { method: 'POST' })
      .then(() => setNotice(t('adminCustomersIdLive.setupLinkSent')))
      .catch((err: unknown) => setNotice(err instanceof ApiError ? err.message : t('adminCustomersIdLive.setupLinkNotSent')));
  };

  if (error) {
    return (
      <>
        <PageHeader back={{ href: '/admin', label: t('adminCustomersIdLive.customer') }} title={t('adminCustomersIdLive.customer')} />
        <p role="alert" className="text-sm text-destructive">{error}</p>
      </>
    );
  }
  if (!detail) return <p className="text-sm text-muted-foreground">{t('adminCustomersIdLive.loadingTheCustomer')}</p>;

  return (
    <>
      <PageHeader
        back={{ href: '/admin', label: t('adminCustomersIdLive.customer') }}
        title={detail.name}
        description={t('adminCustomersIdLive.serviceDataOnlySeatsSubscription')}
        actions={<SubscriptionPill state={detail.status} />}
      />
      {notice && <Notice className="mb-4">{notice}</Notice>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <Panel>
            <Facts
              items={[
                { label: t('admin.businessOwner'), value: detail.owner ? <>{detail.owner.name}<span className="block text-xs text-muted-foreground">{detail.owner.email}</span></> : 'Belum ada pemilik aktif' },
                { label: t('companiesIdCompanyDetail.subscriptionStatus'), value: <span className="flex flex-col items-start gap-1"><SubscriptionPill state={detail.status} /><span className="text-xs text-muted-foreground">{subscriptionLabel(t, detail.status)}{t('adminCustomersIdLive.subscriptionChangeUnavailableSuffix')}</span></span> },
                { label: t('adminCustomersIdLive.setupLink'), value: detail.setup ? <span className="num">{t('adminCustomersIdLive.waitingValidUntil')} {fmt.dateTime(detail.setup.expires_at)}</span> : 'Tidak ada tautan yang menunggu' },
              ]}
            />
            <div className="mt-4">
              <Button variant="outline" className="h-9" disabled={!detail.owner} onClick={sendSetup}>{t('adminCustomersIdLive.sendTheSetupLink')}</Button>
            </div>
          </Panel>
          <Panel title={t('adminCustomersIdLive.session')} description={t('adminCustomersIdLive.sessionsStillOpenCompany')} flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">{t('adminCustomersIdLive.start')}</TableHead>
                  <TableHead>{t('adminCustomersIdLive.device')}</TableHead>
                  <TableHead>{t('adminCustomersIdLive.place')}</TableHead>
                  <TableHead className="pr-5"><span className="sr-only">{t('adminCustomersIdLive.action')}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.sessions.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="num pl-5 whitespace-nowrap">{fmt.dateTime(row.started_at)}</TableCell>
                    <TableCell>{row.user_agent || '—'}</TableCell>
                    <TableCell>{row.place || '—'}</TableCell>
                    <TableCell className="pr-5 text-right">
                      <ConfirmAction
                        allowed={{ ok: true }}
                        label={t('adminCustomersIdLive.revoke')}
                        title={t('adminCustomersIdLive.confirmRevokeThisSession')}
                        description={t('adminCustomersIdLive.theSessionCompanyEndsNext')}
                        confirmLabel={t('adminCustomersIdLive.revoke')}
                        variant="outline"
                        className="h-8"
                        onConfirm={() => {
                          void api(`/api/companies/${detail.id}/sessions/${row.id}/revoke`, { method: 'POST' })
                            .then(() => {
                              setNotice(t('adminCustomersIdLive.sessionRevokedAtThisCompany'));
                              setDetail((current) => current && { ...current, sessions: current.sessions.filter((item) => item.id !== row.id) });
                            })
                            .catch((err: unknown) => setNotice(err instanceof ApiError ? err.message : t('adminCustomersIdLive.sessionNotRevoked')));
                        }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
                {!detail.sessions.length && <TableRow><TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">{t('adminCustomersIdLive.thereAreNoOpenSessions')}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Panel>
        </div>
        <Panel title={t('adminCustomersIdLive.seats')}>
          <p className="num text-2xl font-semibold">{detail.seats_used} / {detail.seat_limit}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t('adminCustomersIdLive.activeAccountsIncludingAuditorsChanging')}</p>
        </Panel>
      </div>
    </>
  );
}
