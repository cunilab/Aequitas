'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Facts, Field, GuardedButton, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { actorById, DEMO_NOW, pkpHistory, roleLabel } from '@/lib/demo-data';
import { useStore } from '@/lib/demo-store';
import { currentVersion, LOCAL_STATE_LABEL, reconciliationItems, ruleFamilies } from '@/lib/tax-rules';
import { PhaseLabel } from '@/components/rule-views';
import { date, dateTime, period as formatPeriod } from '@/lib/format';
import { settingsNav } from '../nav';

const applied = ruleFamilies.filter((f) => f.example).map((f) => ({ f, v: currentVersion(f) }));

export default function TaxSettingsPage() {
  const { can, fakeSave, company, role } = useDemo();
  const allowed = can('settings');
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<string | null>('non_pkp');
  const [period, setPeriod] = useState('2027-01');
  const [ref, setRef] = useState('');
  const [tried, setTried] = useState(false);
  const history = company.pkp.status === 'pkp' ? pkpHistory : pkpHistory.slice(0, 1);
  const refMissing = ref.trim().length < 5;
  const localState = useStore().localRule;

  return (
    <>
      <PageHeader title="Pengaturan" description="Status PKP dan aturan pajak berlaku sejak tanggal tertentu. Riwayat tidak pernah ditimpa." />
      <SubNav items={settingsNav} />
      {!allowed.ok && <p className="mb-6 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">Anda melihat sebagai {roleLabel(role)}. Hanya Admin yang dapat mengubah status PKP; Penutup Buku pun tidak.</p>}
      <div className="space-y-6">
        <Panel title="Riwayat status PKP" description="Diisi dari surat pengukuhan (SPPKP). Tidak ada nilai bawaan." action={<GuardedButton variant="outline" className="h-8" allowed={allowed} onClick={() => { setTried(false); setRef(''); setOpen(true); }}>Catat perubahan status</GuardedButton>} flush>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">Status</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Berlaku sejak masa</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Dasar</th>
                  <th scope="col" className="py-2.5 pr-5 font-medium">Dicatat</th>
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((h, i) => (
                  <tr key={h.from} className="border-b last:border-b-0">
                    <td className="py-2.5 pl-5">{h.status === 'pkp' ? <Pill tone="accent">PKP</Pill> : <Pill tone="muted">Bukan PKP</Pill>} {i === 0 && <span className="ml-1 text-xs text-muted-foreground">berlaku</span>}</td>
                    <td className="px-3">{formatPeriod(h.from)}{h.to && i > 0 ? ` sampai ${formatPeriod(h.to)}` : ''}</td>
                    <td className="num px-3">{h.ref}</td>
                    <td className="px-3 pr-5 text-muted-foreground">{actorById(h.by).name}, <span className="num">{dateTime(h.at)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Tanggal PKP" description="Dua tanggal dicatat terpisah: pengukuhan dan masa pertama wajib memungut PPN.">
          <Facts
            items={[
              { label: 'Tanggal pengukuhan PKP (SPPKP)', value: company.pkp.since ? <span className="num">{date(company.pkp.since)}</span> : 'Belum PKP' },
              { label: 'Masa pertama wajib memungut PPN', value: company.pkp.since ? formatPeriod(company.pkp.since.slice(0, 7)) : 'Belum ada' },
              { label: 'Nomor SPPKP', value: company.pkp.sppkp ? <span className="num">{company.pkp.sppkp}</span> : '—' },
            ]}
          />
        </Panel>

        <Panel
          title="Aturan yang berlaku"
          description={`Dari pustaka aturan pajak Aequitas, per ${date(DEMO_NOW)}. Hanya bisa dibaca; perubahan diterbitkan tim Aequitas dengan tanggal berlaku.`}
          flush
        >
          {company.pkp.status !== 'pkp' && <p className="border-b px-5 py-3 text-sm text-muted-foreground">{company.name} bukan PKP: aturan PPN tidak dipakai untuk faktur penjualannya.</p>}
          <ul className="divide-y">
            {applied.map(({ f, v }) => (
              <li key={f.id} className="grid gap-x-6 gap-y-1.5 px-5 py-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
                <div>
                  <p className="text-sm font-medium">{f.name}</p>
                  <p className="text-xs text-muted-foreground">v{v.v}, mulai berlaku <span className="num">{v.from ? date(v.from) : 'sebelum riwayat dimuat'}</span></p>
                  <div className="mt-1.5"><PhaseLabel phase={f.phase} /></div>
                </div>
                <div className="min-w-0 space-y-1 text-sm">
                  <p>{v.summary}. <span className="text-muted-foreground">Sumber:</span> <a href={v.source.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{v.source.label}</a></p>
                  <p className="text-muted-foreground"><span className="text-foreground">Contoh:</span> {f.example}</p>
                  {f.next && <p className="text-primary">Terjadwal <span className="num">{date(f.next.from)}</span>: {f.next.summary}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Aturan khusus dan rekonsiliasi">
          <ul className="grid gap-4 sm:grid-cols-2">
            <li>
              <Link href="/settings/tax/local-rules" className="font-medium text-primary hover:underline">Aturan khusus perusahaan</Link>
              <p className="text-sm text-muted-foreground">Versi darurat bila peraturan baru belum dimuat pustaka. Perlu persetujuan orang kedua. {company.hasData && <>Saat ini: {LOCAL_STATE_LABEL[localState]}.</>}</p>
            </li>
            <li>
              <Link href="/settings/tax/reconciliation" className="font-medium text-primary hover:underline">Perlu rekonsiliasi</Link>
              <p className="text-sm text-muted-foreground">Selisih setelah aturan resmi menggantikan aturan khusus. {company.hasData && localState === 'superseded' ? `${reconciliationItems.length} catatan menunggu Penutup Buku.` : 'Tidak ada yang menunggu.'}</p>
            </li>
          </ul>
        </Panel>

        <Panel title="Izin pembukuan">
          <p className="text-sm">Tidak ada izin khusus. Buku diselenggarakan dalam Rupiah dan Bahasa Indonesia (UU KUP Pasal 28). Izin mata uang atau bahasa lain dicatat dengan nomor referensi Coretax bila ada.</p>
        </Panel>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Catat perubahan status PKP</DialogTitle>
            <DialogDescription>Status lama tetap tersimpan. Faktur bertanggal sebelum masa berlaku tetap mengikuti status lama.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Status baru" htmlFor="new-status"><Choice id="new-status" value={status} onChange={setStatus} options={[{ value: 'pkp', label: 'PKP' }, { value: 'non_pkp', label: 'Bukan PKP (pencabutan)' }]} /></Field>
            <Field label="Berlaku sejak masa" htmlFor="period"><Input id="period" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="num h-9 bg-card" /></Field>
            <Field label="Nomor surat (SPPKP atau pencabutan)" htmlFor="ref">
              <Input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} aria-invalid={tried && refMissing ? true : undefined} className="num h-9 bg-card" />
              {tried && refMissing && <p className="text-xs text-destructive">Nomor surat wajib diisi; dicatat di jejak audit sebagai dasar perubahan.</p>}
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Batal</Button>
            <Button onClick={() => { setTried(true); if (refMissing) return; setOpen(false); fakeSave(undefined, 'Perubahan status PKP akan dicatat dan diaudit.'); }}>Simpan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
