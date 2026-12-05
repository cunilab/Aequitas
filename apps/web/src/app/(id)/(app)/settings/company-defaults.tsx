'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { Field, GuardedButton, Panel, Pill } from '@/components/kit';
import { DEMO_NOW, invoices } from '@/lib/demo-data';
import { date, dateTime, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { addDays } from '@/lib/tax-rules';

type Values = Record<string, string>;
interface Dated { from: string; values: Values; by: string; at: string; reason: string }
interface FieldDef { key: string; label: string; type?: 'number'; unit?: string }

const TODAY = DEMO_NOW.slice(0, 10);
const show = (f: FieldDef, v: string) => (f.unit === 'Rp' ? rp(Number(v)) : f.unit ? `${v} ${f.unit}` : v);

/** One dated company default: current value, scheduled versions, history, and "Buat versi". */
function DatedDefault({ title, description, basis, fields, seed, check }: {
  title: string;
  description: string;
  basis: string;
  fields: FieldDef[];
  seed: Dated[];
  check?: (v: Values, from: string) => { preview: ReactNode; problem?: string };
}) {
  const { can, fakeSave, actorName } = useDemo();
  const [versions, setVersions] = useState(seed);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ from: string; values: Values; reason: string }>({ from: '', values: {}, reason: '' });
  const [tried, setTried] = useState(false);
  const sorted = [...versions].sort((a, b) => a.from.localeCompare(b.from));
  const current = [...sorted].reverse().find((v) => v.from <= TODAY)!;
  const summary = (v: Values) => fields.map((f) => `${f.label} ${show(f, v[f.key])}`).join(', ');
  const checked = check?.(form.values, form.from);
  const problem = !/^\d{4}-\d{2}-\d{2}$/.test(form.from)
    ? 'Isi tanggal Mulai berlaku.'
    : form.from < TODAY
      ? 'Mulai berlaku tidak boleh sebelum hari ini; dokumen yang sudah terbit tetap memakai versi lamanya.'
      : versions.some((v) => v.from === form.from)
        ? 'Sudah ada versi dengan tanggal itu.'
        : fields.some((f) => !form.values[f.key]?.trim() || (f.type === 'number' && !/^\d+$/.test(form.values[f.key])))
          ? 'Lengkapi semua isian; angka berupa bilangan bulat.'
          : checked?.problem ?? (form.reason.trim().length < 5 ? 'Tulis alasan minimal 5 karakter.' : null);

  return (
    <Panel
      title={title}
      description={description}
      action={
        <div className="flex flex-wrap items-start gap-2">
          <HistoryButton
            record={title}
            versions={sorted.map((v, i) => ({ v: i + 1, at: v.at, actor: v.by, action: i === 0 ? 'Dibuat' : 'Versi baru', reason: v.reason, values: { 'Mulai berlaku': date(v.from), ...Object.fromEntries(fields.map((f) => [f.label, show(f, v.values[f.key])])) } }))}
            restore={{ ok: false, reason: 'Nilai bertanggal tidak dipulihkan; buat versi baru dengan Mulai berlaku.' }}
            onRestore={(m) => fakeSave(undefined, m)}
          />
          <GuardedButton variant="outline" allowed={can('settings')} onClick={() => { setTried(false); setForm({ from: addDays(TODAY, 1), values: { ...sorted[sorted.length - 1].values }, reason: '' }); setOpen(true); }}>Buat versi</GuardedButton>
        </div>
      }
      flush
    >
      <div className="border-b px-5 py-4 text-sm">
        <p><span className="font-medium">{summary(current.values)}</span></p>
        <p className="text-muted-foreground">Mulai berlaku <span className="num">{date(current.from)}</span>. {basis}</p>
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[600px] text-sm" aria-label={`Riwayat versi ${title}`}>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pl-5 font-medium">Mulai berlaku</th>
              <th scope="col" className="px-3 py-2 font-medium">Sampai</th>
              <th scope="col" className="px-3 py-2 font-medium">Nilai</th>
              <th scope="col" className="py-2 pr-5 font-medium">Dicatat</th>
            </tr>
          </thead>
          <tbody>
            {[...sorted].reverse().map((v, i, list) => {
              const next = list[i - 1];
              const isCurrent = v === current;
              return (
                <tr key={v.from} className={cn('border-b align-top last:border-b-0', !isCurrent && v.from <= TODAY && 'text-muted-foreground')}>
                  <td className="num py-2.5 pl-5 whitespace-nowrap">
                    {date(v.from)}
                    {isCurrent && <Pill tone="accent" className="ml-2">Berlaku</Pill>}
                    {v.from > TODAY && <Pill tone="muted" className="ml-2 border-dashed">Terjadwal</Pill>}
                  </td>
                  <td className="num px-3 py-2.5 whitespace-nowrap">{next ? date(addDays(next.from, -1)) : 'Tanpa akhir'}</td>
                  <td className="px-3 py-2.5">{summary(v.values)}{v.reason && <span className="block text-xs text-muted-foreground">Alasan: {v.reason}</span>}</td>
                  <td className="py-2.5 pr-5 text-xs text-muted-foreground">{v.by}, <span className="num">{dateTime(v.at)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buat versi {title.toLowerCase()}</DialogTitle>
            <DialogDescription>Versi baru berlaku sejak tanggalnya. Dokumen yang sudah terbit, diposting atau ditagih tetap memakai versi lamanya.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Mulai berlaku" htmlFor={`${title}-from`}><Input id={`${title}-from`} type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="num h-9 w-48 bg-card" /></Field>
            {fields.map((f) => (
              <Field key={f.key} label={f.unit ? `${f.label} (${f.unit})` : f.label} htmlFor={`${title}-${f.key}`}>
                <Input id={`${title}-${f.key}`} inputMode={f.type === 'number' ? 'numeric' : undefined} value={form.values[f.key] ?? ''} onChange={(e) => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })} className={cn('h-9 bg-card', f.type === 'number' && 'num w-40')} />
              </Field>
            ))}
            {checked?.preview}
            <Field label="Alasan (dicatat di jejak audit)" htmlFor={`${title}-reason`}><Textarea id={`${title}-reason`} rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="bg-card" /></Field>
            {tried && problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Batal</Button>
            <Button
              onClick={() => {
                setTried(true);
                if (problem) return;
                setVersions([...versions, { from: form.from, values: form.values, by: actorName, at: DEMO_NOW, reason: form.reason.trim() }]);
                setOpen(false);
                fakeSave(undefined, `Versi baru ${title.toLowerCase()} terjadwal mulai ${date(form.from)}.`);
              }}
            >
              Simpan versi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

const ISSUED = new Set(invoices.filter((i) => i.kind === 'sales').map((i) => i.id));

/** First three numbers the new format would allocate from its start date, checked against issued identifiers. */
export function numberingPreview(v: Values, from: string) {
  const year = (from || TODAY).slice(0, 4);
  const pad = Number(v.padding) || 0;
  const start = Number(v.start) || 1;
  const nums = [0, 1, 2].map((k) => [v.prefix, v.year === 'Ya' ? year : null, String(start + k).padStart(pad, '0')].filter(Boolean).join('-'));
  const clash = nums.filter((n) => ISSUED.has(n));
  return {
    problem: clash.length ? `Bentrok dengan nomor yang sudah terbit: ${clash.join(', ')}. Nomor tidak pernah dipakai ulang.` : !['Ya', 'Tidak'].includes(v.year) ? 'Sertakan tahun: isi Ya atau Tidak.' : undefined,
    preview: (
      <div className={cn('rounded-md border p-3 text-sm', clash.length ? 'border-destructive/30 bg-danger-soft' : 'bg-background')}>
        <p className="mb-1 text-xs text-muted-foreground">Pratinjau nomor berikutnya mulai {from ? date(from) : '—'}</p>
        <p className="num">{nums.join(', ')}</p>
        <p className={cn('mt-1 text-xs', clash.length ? 'text-destructive' : 'text-muted-foreground')}>{clash.length ? `Bentrok: ${clash.join(', ')} sudah terbit.` : 'Tidak bentrok dengan nomor yang sudah terbit.'}</p>
      </div>
    ),
  };
}

const SETUP = { by: 'Andi Pratama', at: '2026-11-30T16:30', reason: 'Pengaturan awal perusahaan' };

export function CompanyDefaults() {
  return (
    <div className="space-y-6">
      <DatedDefault
        title="Biaya bank"
        description="Saran biaya per transfer keluar dari jadwal bank. Biaya sebenarnya tetap diambil dari mutasi bank."
        basis="Dipakai menurut tanggal pembayaran."
        fields={[{ key: 'channel', label: 'Saluran' }, { key: 'fee', label: 'Biaya per transaksi', type: 'number', unit: 'Rp' }, { key: 'bearer', label: 'Ditanggung oleh' }]}
        seed={[
          { from: '2026-11-30', values: { channel: 'Transfer online antarbank', fee: '6500', bearer: 'Perusahaan' }, ...SETUP },
          { from: '2026-12-15', values: { channel: 'BI-FAST', fee: '2500', bearer: 'Perusahaan' }, by: 'Maya Kusuma', at: '2026-12-14T10:05', reason: 'Bank memindahkan transfer keluar ke BI-FAST' },
        ]}
      />
      <DatedDefault
        title="Termin pembayaran"
        description="Termin bawaan faktur penjualan baru. Termin yang disepakati per kontak atau per faktur tetap didahulukan."
        basis="Dipakai menurut tanggal faktur; jatuh tempo disalin ke faktur saat terbit."
        fields={[{ key: 'days', label: 'Jangka waktu', type: 'number', unit: 'hari' }, { key: 'from', label: 'Dihitung dari' }]}
        seed={[
          { from: '2026-11-30', values: { days: '30', from: 'Tanggal faktur' }, ...SETUP },
          { from: '2027-02-01', values: { days: '45', from: 'Tanggal faktur' }, by: 'Andi Pratama', at: '2026-12-20T09:15', reason: 'Termin baru disepakati dengan pelanggan utama mulai Februari' },
        ]}
      />
      <DatedDefault
        title="Penomoran dokumen"
        description="Format nomor faktur penjualan internal. Nomor faktur pajak tetap berasal dari Coretax."
        basis="Dipakai menurut tanggal alokasi nomor; nomor yang sudah terbit tidak pernah diubah."
        fields={[{ key: 'prefix', label: 'Awalan' }, { key: 'year', label: 'Sertakan tahun (Ya/Tidak)' }, { key: 'padding', label: 'Panjang nomor', type: 'number', unit: 'digit' }, { key: 'start', label: 'Mulai dari', type: 'number' }]}
        seed={[{ from: '2026-11-30', values: { prefix: 'INV', year: 'Ya', padding: '4', start: '1' }, ...SETUP }]}
        check={numberingPreview}
      />
    </div>
  );
}
