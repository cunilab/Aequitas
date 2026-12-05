'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { Field, GuardedButton, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { roleLabel, simpleHistory } from '@/lib/demo-data';
import { date } from '@/lib/format';
import { CompanyDefaults } from './company-defaults';
import { settingsNav } from './nav';

export default function SettingsPage() {
  const { company, can, fakeSave, role } = useDemo();
  const allowed = can('settings');
  const [framework] = useState('emkm');

  return (
    <>
      <PageHeader
        title="Pengaturan"
        description="Perubahan pengaturan berlaku sejak tanggal tertentu dan dicatat di jejak audit beserta alasannya."
        actions={
          <HistoryButton
            record={`Pengaturan ${company.name}`}
            versions={simpleHistory(
              `settings:${company.id}`,
              { Nama: company.name, NPWP: company.npwp, 'Awal tahun buku': company.fiscalYearStart, Kerangka: 'Belum dipilih', 'Status PKP': 'Belum PKP' },
              { at: '2026-12-01T08:20', by: 'Andi Pratama', action: 'Dibuat saat penyiapan' },
              [
                { at: '2026-12-01T08:30', by: 'Andi Pratama', action: 'Kerangka ditetapkan', reason: 'Pengaturan awal perusahaan', set: { Kerangka: 'SAK EMKM, berlaku 1 Des 2026' } },
                ...(company.pkp.status === 'pkp' ? [{ at: '2026-12-01T08:34', by: 'Andi Pratama', action: 'Status PKP dicatat', reason: `Sesuai SPPKP ${company.pkp.sppkp}`, set: { 'Status PKP': 'PKP sejak masa Desember 2026' } }] : []),
              ],
            )}
            restore={{ ok: false, reason: 'Pengaturan diubah lewat formulirnya dengan tanggal berlaku, bukan dipulihkan dari riwayat.' }}
            onRestore={(m) => fakeSave(undefined, m)}
          />
        }
      />
      <SubNav items={settingsNav} />
      {!allowed.ok && (
        <p className="mb-6 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
          Anda melihat pengaturan sebagai {roleLabel(role)}. Hanya Admin yang dapat mengubahnya.
        </p>
      )}
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          fakeSave('/settings', 'Perubahan pengaturan akan dicatat di jejak audit.');
        }}
      >
        <Panel title="Identitas perusahaan">
          <fieldset disabled={!allowed.ok} className="grid gap-5 sm:grid-cols-2">
            <Field label="Nama perusahaan" htmlFor="name"><Input id="name" defaultValue={company.name} className="h-9 bg-card" /></Field>
            <Field label="Bentuk usaha" htmlFor="legal-form"><Input id="legal-form" defaultValue={company.name.startsWith('PT') ? 'Perseroan terbatas (PT)' : 'Persekutuan komanditer (CV)'} className="h-9 bg-card" /></Field>
            <Field label="NPWP (16 digit)" htmlFor="npwp"><Input id="npwp" defaultValue={company.npwp} className="num h-9 bg-card" /></Field>
            <Field label="NITKU (22 digit)" htmlFor="nitku"><Input id="nitku" defaultValue={company.nitku} className="num h-9 bg-card" /></Field>
            <Field label="Awal tahun buku" htmlFor="fiscal-year-start"><Input id="fiscal-year-start" defaultValue={company.fiscalYearStart} className="h-9 bg-card" /></Field>
            <Field label="Mata uang dan bahasa buku" htmlFor="currency" hint="Ditetapkan oleh UU KUP Pasal 28. Izin lain dicatat lewat Coretax.">
              <Input id="currency" defaultValue="Rupiah (IDR), Bahasa Indonesia" readOnly className="h-9 bg-muted" />
            </Field>
          </fieldset>
        </Panel>

        <Panel title="Kerangka pelaporan">
          <fieldset disabled={!allowed.ok} className="space-y-3">
            <legend className="sr-only">Kerangka pelaporan</legend>
            <label className="flex items-start gap-3 rounded-md border border-primary/40 bg-accent/60 p-4">
              <input type="radio" name="framework" value="emkm" checked={framework === 'emkm'} readOnly className="mt-1 accent-[var(--primary)]" />
              <span>
                <span className="block text-sm font-medium">SAK EMKM</span>
                <span className="block text-sm text-muted-foreground">Untuk usaha mikro, kecil dan menengah. Berlaku sejak {date('2026-12-01')}.</span>
              </span>
            </label>
            <label className="flex cursor-not-allowed items-start gap-3 rounded-md border p-4 opacity-70">
              <input type="radio" name="framework" value="ep" disabled className="mt-1" />
              <span>
                <span className="flex items-center gap-2 text-sm font-medium">SAK EP <Pill tone="muted">Segera hadir</Pill></span>
                <span className="block text-sm text-muted-foreground">Belum tersedia. Laporan SAK EP baru bisa dipilih setelah standarnya selesai diterapkan.</span>
              </span>
            </label>
          </fieldset>
        </Panel>

        <Panel title="Status PKP" action={<Link href="/settings/tax" className="text-sm text-primary hover:underline">Kelola di Pajak & PKP</Link>}>
          <p className="text-sm">
            {company.pkp.status === 'pkp' ? <>Pengusaha Kena Pajak sejak masa Desember 2026, SPPKP <span className="num">{company.pkp.sppkp}</span>.</> : 'Bukan PKP. Faktur penjualan tidak memungut PPN.'}
          </p>
        </Panel>

        <GuardedButton type="submit" allowed={allowed}>Simpan pengaturan</GuardedButton>
      </form>

      <section aria-labelledby="defaults-title" className="mt-10">
        <h2 id="defaults-title" className="text-lg font-semibold tracking-tight">Bawaan perusahaan</h2>
        <p className="mt-1 mb-4 max-w-[70ch] text-sm text-muted-foreground">Setiap nilai punya tanggal Mulai berlaku dan riwayat versi. Versi baru hanya dipakai dokumen yang dibuat sejak tanggalnya.</p>
        <CompanyDefaults />
      </section>
    </>
  );
}
