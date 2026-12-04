'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { actorById, members, roleLabel } from '@/lib/demo-data';
import { date } from '@/lib/format';
import { settingsNav } from './nav';

export default function SettingsPage() {
  const { company, can, fakeSave, selfApproval, setSelfApproval, role } = useDemo();
  const allowed = can('settings');
  const [framework] = useState('emkm');

  return (
    <>
      <PageHeader title="Pengaturan" description="Perubahan pengaturan berlaku sejak tanggal tertentu dan dicatat di jejak audit beserta alasannya." />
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
          fakeSave('/pengaturan', 'Perubahan pengaturan akan dicatat di jejak audit.');
        }}
      >
        <Panel title="Identitas perusahaan">
          <fieldset disabled={!allowed.ok} className="grid gap-5 sm:grid-cols-2">
            <Field label="Nama perusahaan" htmlFor="nama"><Input id="nama" defaultValue={company.name} className="h-9 bg-card" /></Field>
            <Field label="Bentuk usaha" htmlFor="bentuk"><Input id="bentuk" defaultValue={company.name.startsWith('PT') ? 'Perseroan terbatas (PT)' : 'Persekutuan komanditer (CV)'} className="h-9 bg-card" /></Field>
            <Field label="NPWP (16 digit)" htmlFor="npwp"><Input id="npwp" defaultValue={company.npwp} className="num h-9 bg-card" /></Field>
            <Field label="NITKU (22 digit)" htmlFor="nitku"><Input id="nitku" defaultValue={company.nitku} className="num h-9 bg-card" /></Field>
            <Field label="Awal tahun buku" htmlFor="tahun"><Input id="tahun" defaultValue={company.fiscalYearStart} className="h-9 bg-card" /></Field>
            <Field label="Mata uang dan bahasa buku" htmlFor="mata-uang" hint="Ditetapkan oleh UU KUP Pasal 28. Izin lain dicatat lewat Coretax.">
              <Input id="mata-uang" defaultValue="Rupiah (IDR), Bahasa Indonesia" readOnly className="h-9 bg-muted" />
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

        <Panel title="Status PKP">
          <fieldset disabled={!allowed.ok} className="grid gap-5 sm:grid-cols-2">
            <Field label="Status" htmlFor="pkp"><Input id="pkp" defaultValue={company.pkp.status === 'pkp' ? 'Pengusaha Kena Pajak (PKP)' : 'Bukan PKP'} className="h-9 bg-card" /></Field>
            <Field label="Berlaku sejak masa" htmlFor="pkp-sejak"><Input id="pkp-sejak" defaultValue={company.pkp.since ? 'Desember 2026' : ''} placeholder="Belum dikukuhkan" className="h-9 bg-card" /></Field>
            <Field label="Nomor SPPKP" htmlFor="sppkp" className="sm:col-span-2"><Input id="sppkp" defaultValue={company.pkp.sppkp ?? ''} placeholder="Isi dari surat pengukuhan PKP" className="num h-9 bg-card" /></Field>
          </fieldset>
        </Panel>

        <Panel title="Persetujuan sendiri">
          <div className="flex items-start justify-between gap-6">
            <div className="max-w-[60ch] text-sm">
              <label htmlFor="self" className="font-medium">Izinkan Peninjau memposting draf yang ia susun sendiri</label>
              <p className="mt-1 text-muted-foreground">
                Nonaktif secara bawaan: setiap draf disusun satu orang dan diposting orang lain. Aktifkan hanya bila perusahaan punya satu staf keuangan. Setiap posting oleh penyusunnya sendiri diberi tanda di jejak audit.
              </p>
            </div>
            <Switch id="self" checked={selfApproval} onCheckedChange={(v) => setSelfApproval(!!v)} disabled={!allowed.ok} />
          </div>
        </Panel>

        <Panel title="Anggota dan peran" flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Nama</TableHead>
                <TableHead>Email</TableHead>
                <TableHead className="pr-5">Peran</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => (
                <TableRow key={m.actor}>
                  <TableCell className="pl-5 font-medium">{actorById(m.actor).name}</TableCell>
                  <TableCell className="text-muted-foreground">{m.email}</TableCell>
                  <TableCell className="pr-5"><span className="flex flex-wrap gap-1.5">{m.roles.map((r) => <Pill key={r}>{roleLabel(r)}</Pill>)}</span></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>

        <GuardedButton type="submit" allowed={allowed}>Simpan pengaturan</GuardedButton>
      </form>
    </>
  );
}
