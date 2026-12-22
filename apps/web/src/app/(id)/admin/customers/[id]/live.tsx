'use client';

import { useEffect, useState } from 'react';
import { SubscriptionPill } from '@/components/account-views';
import { ConfirmAction } from '@/components/confirm';
import { Facts, Notice, PageHeader, Panel } from '@/components/kit';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, ApiError } from '@/lib/api';
import type { Subscription } from '@/lib/demo-data';
import { subscriptionLabel } from '@/i18n/labels';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

type Owner = { identity_id: string; name: string; email: string };
type SessionRow = { id: string; member: string; started_at: string; user_agent: string | null; place: string | null };
type Detail = {
  id: string;
  name: string;
  status: Subscription;
  seat_limit: number;
  seats_used: number;
  owner: Owner | null;
  /** Who the owner invitation went to, while there is no owner. */
  invitee_email: string | null;
  sessions: SessionRow[];
  setup: { pending: boolean; kind: string; expires_at: string } | null;
};

export function CustomerLive({ id }: { id: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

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
  }, [id, tick]);

  // With an owner this sends a password link; without one, the owner invitation again.
  const sendLink = () => {
    if (!detail) return;
    const owner = detail.owner;
    setNotice(null);
    api(owner ? `/api/admin/identities/${owner.identity_id}/setup-link` : `/api/admin/companies/${detail.id}/owner-invitation`, { method: 'POST' })
      .then(() => setNotice(owner ? t('adminCustomersIdLive.setupLinkSent') : t('adminCustomersIdLive.ownerInvitationSent')))
      .catch((err: unknown) => setNotice(err instanceof ApiError ? err.message : owner ? t('adminCustomersIdLive.setupLinkNotSent') : t('adminCustomersIdLive.ownerInvitationNotSent')))
      // The new link is stored even when its mail fails, so the status is read again either way.
      .finally(() => setTick((value) => value + 1));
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
                { label: t('admin.businessOwner'), value: detail.owner ? <>{detail.owner.name}<span className="block text-xs text-muted-foreground">{detail.owner.email}</span></> : t('adminCustomersIdLive.noActiveOwner') },
                { label: t('companiesIdCompanyDetail.subscriptionStatus'), value: <span className="flex flex-col items-start gap-1"><SubscriptionPill state={detail.status} /><span className="text-xs text-muted-foreground">{subscriptionLabel(t, detail.status)}{t('adminCustomersIdLive.subscriptionChangeUnavailableSuffix')}</span></span> },
                { label: t('adminCustomersIdLive.setupLink'), value: detail.setup ? <>{t('adminCustomersIdLive.waitingValidUntil')} <span className="num">{fmt.signInAt(detail.setup.expires_at)}</span></> : t('adminCustomersIdLive.noPendingLink') },
              ]}
            />
            <div className="mt-4">
              <ConfirmAction
                allowed={detail.owner || detail.invitee_email ? { ok: true } : { ok: false, reason: t('adminCustomersIdLive.noOwnerInvitation') }}
                label={detail.owner ? t('adminCustomersIdLive.sendTheSetupLink') : t('adminCustomersIdLive.sendOwnerInvitationAgain')}
                title={detail.owner ? t('adminCustomersIdLive.confirmSendSetupLink') : t('adminCustomersIdLive.confirmSendOwnerInvitation')}
                description={detail.owner ? t('adminCustomersIdLive.setupLinkGoesTo', { email: detail.owner.email }) : t('adminCustomersIdLive.ownerInvitationGoesTo', { email: detail.invitee_email ?? '' })}
                confirmLabel={detail.owner ? t('adminCustomersIdLive.sendTheSetupLink') : t('adminCustomersIdLive.sendOwnerInvitationAgain')}
                variant="outline"
                onConfirm={sendLink}
              />
            </div>
          </Panel>
          <Panel title={t('adminCustomersIdLive.session')} description={t('adminCustomersIdLive.sessionsStillOpenCompany')} flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">{t('adminCustomersIdLive.member')}</TableHead>
                  <TableHead>{t('adminCustomersIdLive.start')}</TableHead>
                  <TableHead>{t('adminCustomersIdLive.device')}</TableHead>
                  <TableHead>{t('adminCustomersIdLive.place')}</TableHead>
                  <TableHead className="pr-5"><span className="sr-only">{t('adminCustomersIdLive.action')}</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.sessions.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="pl-5 whitespace-normal break-words">{row.member}</TableCell>
                    <TableCell className="num whitespace-nowrap">{fmt.signInAt(row.started_at)}</TableCell>
                    <TableCell className="min-w-48 whitespace-normal break-words">{fmt.device(row.user_agent ?? '')}</TableCell>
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
                {!detail.sessions.length && <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">{t('adminCustomersIdLive.thereAreNoOpenSessions')}</TableCell></TableRow>}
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
