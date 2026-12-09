'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Archive, CalendarClock, Eye, FileDown, ShieldOff } from 'lucide-react';
import { ConfirmAction } from './confirm';
import { useDemo } from './demo-context';
import { Denied, Notice, PageHeader, Panel, Pill } from './kit';
import type { Subscription } from '@/lib/demo-data';
import { subscriptionLabel, supportAreaLabel } from '@/i18n/labels';
import { operatorName, useGrant, useStore, type Grant, type GrantStatus } from '@/lib/demo-store';
import { date, dateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

export const areaLabel = (t: (key: 'labels.areaJournal' | 'labels.areaSales' | 'labels.areaPurchases' | 'labels.areaBank' | 'labels.areaTax') => string, v: string) => supportAreaLabel(t, v);

/** "Journal" or "Journal: JE-2026-1201, JE-2026-1205" when narrowed to records. */
export const grantScope = (t: (key: 'labels.areaJournal' | 'labels.areaSales' | 'labels.areaPurchases' | 'labels.areaBank' | 'labels.areaTax') => string, g: Pick<Grant, 'area' | 'records'>) => (g.records.length ? `${areaLabel(t, g.area)}: ${g.records.join(', ')}` : areaLabel(t, g.area));

const ANNOUNCE = {
  active: 'labels.grantStarted',
  expired: 'labels.grantExpired',
  revoked: 'labels.grantRevoked',
} as const;

/** Announces grant start, expiry and revocation once; the ticking timer stays out of any live region. */
export function GrantAnnouncer({ status }: { status: GrantStatus }) {
  const t = useTranslations();
  const [prev, setPrev] = useState(status);
  const [msg, setMsg] = useState('');
  if (status !== prev) {
    setPrev(status);
    setMsg(status in ANNOUNCE ? t(ANNOUNCE[status as keyof typeof ANNOUNCE]) : '');
  }
  return <p role="status" className="sr-only">{msg}</p>;
}

const SUB_TONE = { active: 'accent', past_due: 'warning', suspended: 'danger', ended: 'muted' } as const;
export function SubscriptionPill({ state }: { state: Subscription }) {
  const t = useTranslations();
  return <Pill tone={SUB_TONE[state]}>{subscriptionLabel(t, state)}</Pill>;
}

export function SeatCount({ used, limit, className }: { used: number; limit: number; className?: string }) {
  const t = useTranslations();

  return (
    <div className={cn('min-w-48', className)}>
      <p className="text-sm">
        {t('accountViews.kursi')} <span className="num font-medium">{used}</span> {t('accountViews.dari')} <span className="num font-medium">{limit}</span> {t('accountViews.terpakai')} </p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={t('accountViews.used-dari-limit-kursi-terpakai', { used, limit })}>
        <div className={cn('h-full rounded-full', used >= limit ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
      </div>
    </div>
  );
}

export function StatusBanners() {
  const t = useTranslations();
  const fmt = useFormat();

  const { subscription, company } = useDemo();
  const { grant, clock, until } = useGrant(company.id);
  const cancelAt = useStore().cancelAt[company.id];
  return (
    <div className="space-y-3 [&:has(>*:not(.sr-only))]:mb-6">
      <GrantAnnouncer status={grant.status} />
      {cancelAt && (
        <Notice icon={CalendarClock}>
          <span className="font-medium">{t('accountViews.pembatalan-langganan-terjadwal-berlaku')} <span className="num">{fmt.date(cancelAt)}</span>.</span> {t('accountViews.sampai-tanggal-itu-pekerjaan-berjalan-norm')} </Notice>
      )}
      {subscription === 'past_due' && (
        <Notice icon={CalendarClock}>
          <span className="font-medium">{t('accountViews.langganan-lewat-jatuh-tempo-sejak-28-des-2')}</span> {t('accountViews.pekerjaan-berjalan-normal-selama-masa-teng')} <span className="num">{t('accountViews.4-jan-2027')}</span>{t('accountViews.setelah-itu-perusahaan-ditangguhkan-dan-bu')} </Notice>
      )}
      {subscription === 'suspended' && (
        <Notice tone="danger" icon={ShieldOff}>
          <span className="font-medium">{t('accountViews.langganan-ditangguhkan')}</span> {t('accountViews.buku-hanya-bisa-dibaca-penulisan-dan-posti')} </Notice>
      )}
      {grant.status === 'active' && (
        <Notice tone="info" icon={Eye}>
          <span className="font-medium">{t('accountViews.akses-dukungan-aktif')}</span> {operatorName(grant.operator)} {t('accountViews.tim-aequitas-dapat-membaca')} {grantScope(t, grant)} {t('accountViews.sampai')} <span className="num">{until && fmt.dateTime(until)}</span> {t('accountViews.sisa')} <span className="num">{clock}</span>{t('accountViews.setiap-tampilan-dicatat-di-jejak-audit')}{' '}
          <Link href={`/companies/${company.id}`} className="font-medium underline underline-offset-2">{t('accountViews.kelola-akses')}</Link>
        </Notice>
      )}
    </div>
  );
}

/**
 * Suspended: only owner and Auditor enter. Ended: owner-only export portal (plus the audit trail).
 * Open regardless: the company picker, the personal profile, and another company's switch prompt
 * (which shows only the picker's own data); the active company's detail follows its own state.
 */
export function AccountGate({ children }: { children: ReactNode }) {
  const t = useTranslations();

  const { subscription, isOwner, role, company, live } = useDemo();
  const pathname = usePathname();
  const otherCompany = pathname.startsWith('/companies/') && pathname !== `/companies/${company.id}`;
  if (pathname === '/companies' || pathname === '/profile' || otherCompany) return <>{children}</>;
  if (subscription === 'suspended' && !isOwner && role !== 'auditor')
    return <Denied reason="Langganan perusahaan ini ditangguhkan. Hanya pemilik bisnis dan Auditor yang dapat masuk.">{live ? t('accountViews.hubungi-pemilik-bisnis-jika-anda-memerluka') : t('accountViews.pilih-perusahaan-lain-di-halaman-perusahaa')}</Denied>;
  if (subscription === 'ended') {
    if (!isOwner) return <Denied reason="Langganan perusahaan ini berakhir. Hanya pemilik bisnis yang dapat membuka portal ekspor.">{live ? t('accountViews.hanya-pemilik-bisnis-yang-dapat-membuka-po') : t('accountViews.ganti-peran-demo-ke-admin-pemilik-bisnis-u')}</Denied>;
    if (pathname !== '/audit') return <ExportPortal />;
  }
  return <>{children}</>;
}

function ExportPortal() {
  const t = useTranslations();

  const { company, fakeSave } = useDemo();
  return (
    <>
      <PageHeader
        title={t('accountViews.portal-ekspor')}
        description={t('accountViews.langganan-p0-sudah-berakhir-selama-masa', { p0: company.name })}
      />
      <div className="grid max-w-4xl gap-6 md:grid-cols-2">
        <Panel title={t('accountViews.ekspor-lengkap')} description={t('accountViews.satu-titik-waktu-untuk-seluruh-buku-perusa')}>
          <ul className="mb-5 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>{t('accountViews.laporan-dan-csv-yang-bisa-dibaca')}</li>
            <li>{t('accountViews.catatan-berversi-yang-bisa-dibaca-mesin-de')}</li>
            <li>{t('accountViews.tanda-terima-audit-dan-dokumen-asli')}</li>
            <li>{t('accountViews.deskripsi-skema-dan-manifest-checksum')}</li>
          </ul>
          <ConfirmAction
            allowed={{ ok: true }}
            label={<><FileDown /> {t('accountViews.buat-ekspor-lengkap')}</>}
            title={t('accountViews.buat-ekspor-lengkap-2')}
            description={t('accountViews.pembuatan-dan-pengunduhan-dicatat-di-jejak')}
            confirmLabel={t('companiesIdCompanyDetail.buat-ekspor')}
            stepUp
            onConfirm={() => fakeSave(undefined, t('accountViews.ekspor-lengkap-akan-dibuat-tautan-unduh-be'))}
          />
        </Panel>
        <Panel title={t('accountViews.jejak-audit')} description={t('accountViews.semua-catatan-audit-perusahaan-tetap-bisa-')}>
          <p className="mb-5 text-sm text-muted-foreground">{t('accountViews.termasuk-tindakan-tim-aequitas-yang-memeng')}</p>
          <Link href="/audit" className="inline-flex h-9 items-center gap-2 rounded-md border px-3.5 text-sm font-medium hover:bg-muted">
            <Archive className="size-4" aria-hidden /> {t('accountViews.buka-jejak-audit')} </Link>
        </Panel>
      </div>
    </>
  );
}
