'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Archive, CalendarClock, Eye, FileDown, ShieldOff } from 'lucide-react';
import { ConfirmAction } from './confirm';
import { useDemo } from './demo-context';
import { Denied, Notice, PageHeader, Panel, Pill } from './kit';
import { members, SUBSCRIPTION_LABEL, SUPPORT_AREAS, supportRequest, type Subscription } from '@/lib/demo-data';
import { cn } from '@/lib/utils';

export const areaLabel = (v: string) => SUPPORT_AREAS.find((a) => a.value === v)?.label ?? v;

/** Active named logins (Auditors included for now, D-34). Only the first demo company has staff. */
export const seatsUsed = (companyId: string) => (companyId === 'nsp' ? members.filter((m) => m.active).length : 1);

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

/** Remaining time of the demo support grant, ticking once a second (starts at 42:15). */
export function useCountdown(startSeconds = 42 * 60 + 15) {
  const [left, setLeft] = useState(startSeconds);
  useEffect(() => {
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export const GRANT_EXPIRES = '31 Des 2026, 15.42';

export function StatusBanners() {
  const { subscription, support, company } = useDemo();
  const left = useCountdown();
  return (
    <div className="space-y-3 [&:not(:empty)]:mb-6">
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
      {support === 'active' && subscription !== 'ended' && (
        <Notice tone="info" icon={Eye}>
          <span className="font-medium">Akses dukungan aktif.</span> Rizky Hidayat (tim Aequitas) dapat membaca {areaLabel(supportRequest.area)} sampai <span className="num">{GRANT_EXPIRES}</span> (sisa <span className="num">{left}</span>). Setiap tampilan dicatat di jejak audit.{' '}
          <Link href={`/companies/${company.id}`} className="font-medium underline underline-offset-2">Kelola akses</Link>
        </Notice>
      )}
    </div>
  );
}

// Pages an identity may still open while the company is restricted.
const ALWAYS_OPEN = ['/companies', '/profile'];

/** Suspended: only owner and Auditor enter. Ended: owner-only export portal (plus the audit trail). */
export function AccountGate({ children }: { children: ReactNode }) {
  const { subscription, isOwner, role } = useDemo();
  const pathname = usePathname();
  if (ALWAYS_OPEN.some((p) => pathname === p || pathname.startsWith(p + '/'))) return <>{children}</>;
  if (subscription === 'suspended' && !isOwner && role !== 'auditor')
    return <Denied reason="Langganan perusahaan ini ditangguhkan. Hanya pemilik bisnis dan Auditor yang dapat masuk.">Pilih perusahaan lain di halaman Perusahaan, atau ganti peran demo ke Admin (pemilik) atau Auditor.</Denied>;
  if (subscription === 'ended') {
    if (!isOwner) return <Denied reason="Langganan perusahaan ini berakhir. Hanya pemilik bisnis yang dapat membuka portal ekspor.">Ganti peran demo ke Admin (pemilik bisnis) untuk melihatnya.</Denied>;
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
