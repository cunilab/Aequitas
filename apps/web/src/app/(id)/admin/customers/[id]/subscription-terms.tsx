'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { fakeAdminSave } from '@/components/admin-shell';
import { HistoryButton } from '@/components/history';
import { Field, Panel, Pill } from '@/components/kit';
import { customerById, DEMO_NOW } from '@/lib/demo-data';
import { date, dateTime, period, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { addDays } from '@/lib/tax-rules';

interface Terms { from: string; seats: number; price: number; at: string; by: string; reason: string }

const TODAY = DEMO_NOW.slice(0, 10);
const GRACE = 7;

/** Demo contract revisions: the first customer has a renewal amendment scheduled for February. */
function seedTerms(id: string): Terms[] {
  const c = customerById(id)!;
  const first: Terms = { from: c.since, seats: c.seats, price: 150_000, at: `${c.since}T16:00`, by: 'Rizky Hidayat', reason: 'Kontrak awal' };
  if (id !== 'nsp') return [first];
  return [first, { from: '2027-02-01', seats: 10, price: 140_000, at: '2026-12-22T11:00', by: 'Rizky Hidayat', reason: 'Perpanjangan 12 bulan: tambah 2 kursi, harga per kursi turun' }];
}

const months = (from: string, n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(from.slice(0, 7) + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + i); return d.toISOString().slice(0, 7); });

/** "Ketentuan langganan": dated contract amendments for seats and seat price; each invoice pins the version of its period. */
export function SubscriptionTerms({ id }: { id: string }) {
  const [terms, setTerms] = useState(() => seedTerms(id));
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ from: '', seats: '', price: '', reason: '' });
  const [tried, setTried] = useState(false);
  const sorted = [...terms].sort((a, b) => a.from.localeCompare(b.from));
  const at = (ym: string) => [...sorted].reverse().find((t) => t.from.slice(0, 7) <= ym) ?? sorted[0];
  const current = [...sorted].reverse().find((t) => t.from <= TODAY)!;
  const bills = months(id === 'nsp' ? '2026-12' : TODAY, 3).map((ym) => ({ ym, t: at(ym), issued: ym <= TODAY.slice(0, 7) || ym === '2027-01' }));
  const problem = !/^\d{4}-\d{2}-\d{2}$/.test(form.from) ? 'Isi tanggal Mulai berlaku.' : form.from <= TODAY ? 'Amandemen berlaku mulai besok atau sesudahnya; tagihan yang sudah terbit tidak diubah.' : !/^\d+$/.test(form.seats) || Number(form.seats) < 1 ? 'Kursi harus bilangan bulat positif.' : !/^\d+$/.test(form.price) ? 'Harga per kursi berupa angka Rupiah.' : form.reason.trim().length < 5 ? 'Tulis alasan atau nomor amandemen.' : null;

  return (
    <Panel
      title="Ketentuan langganan"
      description="Kursi dan harga per kursi berubah lewat amandemen bertanggal. Tagihan lama tetap memakai ketentuan saat diterbitkan."
      action={
        <div className="flex flex-wrap gap-2">
          <HistoryButton
            record="Ketentuan langganan"
            versions={sorted.map((t, i) => ({ v: i + 1, at: t.at, actor: t.by, action: i === 0 ? 'Kontrak dibuat' : 'Amandemen', reason: t.reason, values: { 'Mulai berlaku': date(t.from), Kursi: String(t.seats), 'Harga per kursi': rp(t.price), Siklus: 'Bulanan', 'Masa tenggang': `${GRACE} hari` } }))}
            restore={{ ok: false, reason: 'Ketentuan kontrak tidak dipulihkan; catat amandemen baru.' }}
            onRestore={fakeAdminSave}
          />
          <Button variant="outline" className="h-9" onClick={() => { setTried(false); setForm({ from: '', seats: String(sorted[sorted.length - 1].seats), price: String(sorted[sorted.length - 1].price), reason: '' }); setOpen(true); }}>Catat amandemen</Button>
        </div>
      }
      flush
    >
      <div className="border-b px-5 py-4 text-sm">
        <p className="font-medium"><span className="num">{current.seats}</span> kursi × <span className="num">{rp(current.price)}</span> per bulan = <span className="num">{rp(current.seats * current.price)}</span></p>
        <p className="text-muted-foreground">Mulai berlaku <span className="num">{date(current.from)}</span>. Siklus bulanan, masa tenggang {GRACE} hari. Kursi tidak pernah dikurangi diam-diam saat harga turun.</p>
      </div>
      <div className="relative overflow-x-auto border-b">
        <table className="w-full min-w-[560px] text-sm" aria-label="Riwayat versi ketentuan langganan">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pl-5 font-medium">Mulai berlaku</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Kursi</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Harga per kursi</th>
              <th scope="col" className="py-2 pr-5 font-medium">Dasar</th>
            </tr>
          </thead>
          <tbody>
            {[...sorted].reverse().map((t) => (
              <tr key={t.from} className={cn('border-b align-top last:border-b-0', t.from <= TODAY && t !== current && 'text-muted-foreground')}>
                <td className="num py-2.5 pl-5 whitespace-nowrap">{date(t.from)}{t === current && <Pill tone="accent" className="ml-2">Berlaku</Pill>}{t.from > TODAY && <Pill tone="muted" className="ml-2 border-dashed">Terjadwal</Pill>}</td>
                <td className="num px-3 py-2.5 text-right">{t.seats}</td>
                <td className="num px-3 py-2.5 text-right">{rp(t.price)}</td>
                <td className="py-2.5 pr-5">{t.reason}<span className="block text-xs text-muted-foreground">{t.by}, <span className="num">{dateTime(t.at)}</span></span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-5 py-4">
        <h3 className="mb-2 text-sm font-semibold">Tagihan per masa</h3>
        <ul className="space-y-1.5 text-sm">
          {bills.map((b) => (
            <li key={b.ym} className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span>{period(b.ym)} {b.issued ? <span className="text-xs text-muted-foreground">sudah terbit</span> : <span className="text-xs text-primary">akan terbit</span>}</span>
              <span className="num">{b.t.seats} × {rp(b.t.price)} = {rp(b.t.seats * b.t.price)} <span className="text-xs text-muted-foreground">(ketentuan {date(b.t.from)})</span></span>
            </li>
          ))}
        </ul>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Catat amandemen</DialogTitle>
            <DialogDescription>Amandemen yang disepakati dengan pemilik bisnis. Berlaku untuk tagihan sejak tanggalnya; kapasitas kursi diperiksa saat berlaku.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Mulai berlaku" htmlFor="terms-from"><Input id="terms-from" type="date" min={addDays(TODAY, 1)} value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="num h-9 w-48 bg-card" /></Field>
            <Field label="Kursi" htmlFor="terms-seats"><Input id="terms-seats" inputMode="numeric" value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} className="num h-9 w-28 bg-card" /></Field>
            <Field label="Harga per kursi per bulan (Rp)" htmlFor="terms-price"><Input id="terms-price" inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="num h-9 w-40 bg-card" /></Field>
            <Field label="Alasan atau nomor amandemen" htmlFor="terms-reason"><Textarea id="terms-reason" rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="bg-card" /></Field>
            {tried && problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Batal</Button>
            <Button onClick={() => { setTried(true); if (problem) return; setTerms([...terms.filter((t) => t.from !== form.from), { from: form.from, seats: Number(form.seats), price: Number(form.price), at: DEMO_NOW, by: 'Rizky Hidayat', reason: form.reason.trim() }]); setOpen(false); fakeAdminSave(`Amandemen berlaku ${date(form.from)} dicatat dan dicerminkan ke jejak audit pelanggan.`); }}>Simpan amandemen</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
