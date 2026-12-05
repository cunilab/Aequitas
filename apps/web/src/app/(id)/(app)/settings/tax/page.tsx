'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { actorById, pkpHistory, roleLabel, taxRules } from '@/lib/demo-data';
import { date, dateTime, period as formatPeriod } from '@/lib/format';
import { settingsNav } from '../nav';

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

        <Panel title="Aturan pajak yang dimuat" description="Tarif hanya dipakai bila barisnya ada, lengkap dengan sumber hukum dan tanggal berlaku." flush>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">Kode</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Aturan</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Berlaku sejak</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Sumber</th>
                  <th scope="col" className="py-2.5 pr-5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {taxRules.map((r) => (
                  <tr key={r.id} className="border-b last:border-b-0">
                    <td className="num py-2.5 pl-5 font-medium">{r.id}</td>
                    <td className="px-3">{r.label}<span className="block text-xs text-muted-foreground">{r.basis}</span></td>
                    <td className="num px-3">{r.from === '—' ? '—' : date(r.from)}</td>
                    <td className="px-3">{r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{r.source}</a> : <span className="text-muted-foreground">{r.source}</span>}</td>
                    <td className="pr-5">{r.loaded ? <Pill tone="accent">Dimuat</Pill> : <Pill tone="muted">Belum dimuat</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
