'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Archive, CalendarClock, Eye, FileDown, ShieldOff } from 'lucide-react';
import { ConfirmAction } from './confirm';
import { useDemo } from './demo-context';
import { Denied, Notice, PageHeader, Panel, Pill } from './kit';
import { SUBSCRIPTION_LABEL, SUPPORT_AREAS, type Subscription } from '@/lib/demo-data';
import { operatorName, useGrant, useStore, type Grant, type GrantStatus } from '@/lib/demo-store';
import { date, dateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export const areaLabel = (v: string) => SUPPORT_AREAS.find((a) => a.value === v)?.label ?? v;

/** "Jurnal" or "Jurnal: JE-2026-1201, JE-2026-1205" when narrowed to records. */
export const grantScope = (g: Pick<Grant, 'area' | 'records'>) => (g.records.length ? `${areaLabel(g.area)}: ${g.records.join(', ')}` : areaLabel(g.area));

const ANNOUNCE: Partial<Record<GrantStatus, string>> = {
  active: 'Akses dukungan dimulai.',
  expired: 'Akses dukungan berakhir karena waktunya habis.',
  revoked: 'Akses dukungan dicabut. Sesi dukungan ditutup.',
};

/** Announces grant start, expiry and revocation once; the ticking timer stays out of any live region. */
export function GrantAnnouncer({ status }: { status: GrantStatus }) {
  const [prev, setPrev] = useState(status);
  const [msg, setMsg] = useState('');
  if (status !== prev) {
    setPrev(status);
    setMsg(ANNOUNCE[status] ?? '');
  }
  return <p role="status" className="sr-only">{msg}</p>;
}

const SUB_TONE = { active: 'accent', past_due: 'warning', suspended: 'danger', ended: 'muted' } as const;
export function SubscriptionPill({ state }: { state: Subscription }) {
  return <Pill tone={SUB_TONE[state]}>{SUBSCRIPTION_LABEL[state]}</Pill>;
}

export function SeatCount({ used, limit, className }: { used: number; limit: number; className?: string }) {
  return (
    <div className={cn('min-w-48', className)}>
      <p className="text-sm">
        Kursi: <span className="num font-medium">{used}</span> dari <span className="num font-medium">{limit}</span> terpakai
      </p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${used} dari ${limit} kursi terpakai`}>
        <div className={cn('h-full rounded-full', used >= limit ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
      </div>
    </div>
  );
}

export function StatusBanners() {
  const { subscription, company } = useDemo();
  const { grant, clock, until } = useGrant(company.id);
  const cancelAt = useStore().cancelAt[company.id];
  return (
    <div className="space-y-3 [&:has(>*:not(.sr-only))]:mb-6">
      <GrantAnnouncer status={grant.status} />
      {cancelAt && (
        <Notice icon={CalendarClock}>
          <span className="font-medium">Pembatalan langganan terjadwal: berlaku <span className="num">{date(cancelAt)}</span>.</span> Sampai tanggal itu pekerjaan berjalan normal. Setelahnya hanya pemilik bisnis yang dapat membuka portal ekspor dan jejak audit.
        </Notice>
      )}
      {subscription === 'past_due' && (
        <Notice icon={CalendarClock}>
          <span className="font-medium">Langganan lewat jatuh tempo sejak 28 Des 2026.</span> Pekerjaan berjalan normal selama masa tenggang sampai <span className="num">4 Jan 2027</span>. Setelah itu perusahaan ditangguhkan dan buku hanya bisa dibaca. Hubungi tim Aequitas untuk pembayaran.
        </Notice>
      )}
      {subscription === 'suspended' && (
        <Notice tone="danger" icon={ShieldOff}>
          <span className="font-medium">Langganan ditangguhkan.</span> Buku hanya bisa dibaca: penulisan dan posting diblokir. Hanya pemilik bisnis dan Auditor yang dapat masuk; pemilik dapat membuat ekspor lengkap. Tim Aequitas mengaktifkan kembali setelah verifikasi pembayaran.
        </Notice>
      )}
      {grant.status === 'active' && (
        <Notice tone="info" icon={Eye}>
          <span className="font-medium">Akses dukungan aktif.</span> {operatorName(grant.operator)} (tim Aequitas) dapat membaca {grantScope(grant)} sampai <span className="num">{until && dateTime(until)}</span> (sisa <span className="num">{clock}</span>). Setiap tampilan dicatat di jejak audit.{' '}
          <Link href={`/companies/${company.id}`} className="font-medium underline underline-offset-2">Kelola akses</Link>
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
  const { subscription, isOwner, role, company, live } = useDemo();
  const pathname = usePathname();
  const otherCompany = pathname.startsWith('/companies/') && pathname !== `/companies/${company.id}`;
  if (pathname === '/companies' || pathname === '/profile' || otherCompany) return <>{children}</>;
  if (subscription === 'suspended' && !isOwner && role !== 'auditor')
    return <Denied reason="Langganan perusahaan ini ditangguhkan. Hanya pemilik bisnis dan Auditor yang dapat masuk.">{live ? 'Hubungi pemilik bisnis jika Anda memerlukan akses.' : 'Pilih perusahaan lain di halaman Perusahaan, atau ganti peran demo ke Admin (pemilik) atau Auditor.'}</Denied>;
  if (subscription === 'ended') {
    if (!isOwner) return <Denied reason="Langganan perusahaan ini berakhir. Hanya pemilik bisnis yang dapat membuka portal ekspor.">{live ? 'Hanya pemilik bisnis yang dapat membuka portal ini.' : 'Ganti peran demo ke Admin (pemilik bisnis) untuk melihatnya.'}</Denied>;
    if (pathname !== '/audit') return <ExportPortal />;
  }
  return <>{children}</>;
}

function ExportPortal() {
  const { company, fakeSave } = useDemo();
  return (
    <>
      <PageHeader
        title="Portal ekspor"
        description={`Langganan ${company.name} sudah berakhir. Selama masa retensi, hanya pemilik bisnis yang dapat membuka portal ini. Tidak ada yang bisa menulis atau memposting.`}
      />
      <div className="grid max-w-4xl gap-6 md:grid-cols-2">
        <Panel title="Ekspor lengkap" description="Satu titik waktu untuk seluruh buku perusahaan.">
          <ul className="mb-5 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Laporan dan CSV yang bisa dibaca</li>
            <li>Catatan berversi yang bisa dibaca mesin, dengan ID referensi</li>
            <li>Tanda terima audit dan dokumen asli</li>
            <li>Deskripsi skema dan manifest checksum</li>
          </ul>
          <ConfirmAction
            allowed={{ ok: true }}
            label={<><FileDown /> Buat ekspor lengkap</>}
            title="Buat ekspor lengkap?"
            description="Pembuatan dan pengunduhan dicatat di jejak audit. Tautan unduh berlaku 24 jam dan pemilik menerima notifikasi."
            confirmLabel="Buat ekspor"
            stepUp
            onConfirm={() => fakeSave(undefined, 'Ekspor lengkap akan dibuat. Tautan unduh berlaku 24 jam.')}
          />
        </Panel>
        <Panel title="Jejak audit" description="Semua catatan audit perusahaan tetap bisa dibaca.">
          <p className="mb-5 text-sm text-muted-foreground">Termasuk tindakan tim Aequitas yang memengaruhi perusahaan ini dan tanda terima akses dukungan.</p>
          <Link href="/audit" className="inline-flex h-9 items-center gap-2 rounded-md border px-3.5 text-sm font-medium hover:bg-muted">
            <Archive className="size-4" aria-hidden /> Buka jejak audit
          </Link>
        </Panel>
      </div>
    </>
  );
}
