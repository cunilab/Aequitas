'use client';

import { useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, PageHeader, Panel } from '@/components/kit';
import { accounts, parties } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';

const accountOptions = accounts.map((a) => ({ value: a.code, label: `${a.code} ${a.name}${a.active ? '' : ' (nonaktif)'}`, disabled: !a.active }));
const customerOptions = parties.filter((p) => ['cahaya', 'lintas'].includes(p.id)).map((p) => ({ value: p.id, label: p.name }));

const parse = (s: string) => Number(s.replace(/\D/g, '')) || 0;

interface Line { account: string | null; debit: number; credit: number }

function AmountInput({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <Input
      inputMode="numeric"
      aria-label={label}
      value={value ? num(value) : ''}
      onChange={(e) => onChange(parse(e.target.value))}
      placeholder="0"
      className="num h-9 bg-card text-right"
    />
  );
}

function ManualForm() {
  const { can, fakeSave, periodLocked } = useDemo();
  const [lines, setLines] = useState<Line[]>([
    { account: '5-1030', debit: 50_000, credit: 0 },
    { account: '1-1010', debit: 0, credit: 50_000 },
  ]);
  const [tried, setTried] = useState(false);
  const debit = lines.reduce((s, l) => s + l.debit, 0);
  const credit = lines.reduce((s, l) => s + l.credit, 0);
  const problem =
    lines.some((l) => !l.account) ? 'Pilih akun untuk setiap baris.'
    : lines.some((l) => (l.debit > 0) === (l.credit > 0)) ? 'Setiap baris harus berisi debit atau kredit, tidak keduanya dan tidak kosong.'
    : debit !== credit ? `Debit dan kredit belum seimbang. Selisih ${rp(Math.abs(debit - credit))}.`
    : null;
  const set = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setTried(true);
    if (!problem) fakeSave('/jurnal', 'Draf akan menunggu posting oleh Peninjau.');
  };

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <Panel title="Informasi entri">
        <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
          <Field label="Tanggal" htmlFor="tgl" hint={periodLocked ? 'Periode terkunci: draf tetap bisa disimpan, posting menunggu periode dibuka.' : 'Periode Desember 2026 terbuka.'}>
            <Input id="tgl" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" />
          </Field>
          <Field label="Keterangan" htmlFor="memo">
            <Textarea id="memo" defaultValue="Biaya administrasi bank Desember" rows={2} className="bg-card" />
          </Field>
        </div>
      </Panel>

      <Panel title="Baris jurnal" description="Minimal dua baris. Setiap baris berisi debit atau kredit dalam Rupiah utuh." flush>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">Akun</th>
                <th scope="col" className="w-44 px-2 py-2.5 text-right font-medium">Debit (Rp)</th>
                <th scope="col" className="w-44 px-2 py-2.5 text-right font-medium">Kredit (Rp)</th>
                <th scope="col" className="w-14 pr-5"><span className="sr-only">Hapus</span></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="border-b last:border-b-0">
                  <td className="py-2 pl-5">
                    <Choice aria-label={`Akun baris ${i + 1}`} value={l.account} onChange={(v) => set(i, { account: v })} options={accountOptions} placeholder="Pilih akun" />
                  </td>
                  <td className="px-2 py-2"><AmountInput label={`Debit baris ${i + 1}`} value={l.debit} onChange={(n) => set(i, { debit: n })} /></td>
                  <td className="px-2 py-2"><AmountInput label={`Kredit baris ${i + 1}`} value={l.credit} onChange={(n) => set(i, { credit: n })} /></td>
                  <td className="py-2 pr-5 text-right">
                    <Button type="button" variant="ghost" size="icon" disabled={lines.length <= 2} onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label={`Hapus baris ${i + 1}`}>
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/50">
                <td className="py-3 pl-5">
                  <Button type="button" variant="outline" className="h-8" onClick={() => setLines([...lines, { account: null, debit: 0, credit: 0 }])}>
                    <Plus /> Tambah baris
                  </Button>
                </td>
                <td className="num px-2 py-3 pr-[18px] text-right font-semibold">{num(debit)}</td>
                <td className="num px-2 py-3 pr-[18px] text-right font-semibold">{num(credit)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <div
          role="status"
          className={cn(
            'flex items-center gap-2 border-t px-5 py-3 text-sm',
            !problem ? 'bg-accent text-accent-foreground' : tried ? 'bg-danger-soft text-destructive' : 'text-muted-foreground',
          )}
        >
          {problem ? <AlertCircle className="size-4" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
          {problem ?? `Seimbang: debit ${rp(debit)} = kredit ${rp(credit)}.`}
        </div>
      </Panel>

      <div className="flex flex-wrap items-start gap-3">
        <GuardedButton type="submit" allowed={can('draft')}>Simpan draf</GuardedButton>
        <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>Batal</Button>
      </div>
    </form>
  );
}

function SalesInvoiceForm() {
  const { can, fakeSave, company } = useDemo();
  const [customer, setCustomer] = useState<string | null>('lintas');
  const [price, setPrice] = useState(6_000_000);
  // PMK 131/2024 ordinary rule: DPP = 11/12 of price, PPN 12% of DPP, each rounded half-up to whole Rupiah.
  const dpp = Math.floor((price * 11 + 6) / 12);
  const ppn = Math.floor((dpp * 12 + 50) / 100);
  const isPkp = company.pkp.status === 'pkp';

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        fakeSave('/jurnal', 'Draf faktur dan jurnalnya akan menunggu posting.');
      }}
    >
      {!isPkp && (
        <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {company.name} bukan PKP, jadi faktur penjualan tidak memungut PPN. Atur status PKP di Pengaturan.
        </p>
      )}
      <Panel title="Faktur penjualan PKP" description="Tarif umum PMK 131/2024: DPP 11/12 dari harga jual, PPN 12%.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Pelanggan" htmlFor="pelanggan">
            <Choice id="pelanggan" value={customer} onChange={setCustomer} options={customerOptions} />
          </Field>
          <Field label="Tanggal penyerahan (titik pajak)" htmlFor="tp" hint="PPN terutang sejak tanggal ini, apa pun status fakturnya.">
            <Input id="tp" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" />
          </Field>
          <Field label="Harga jual (Rp)" htmlFor="harga">
            <Input id="harga" inputMode="numeric" value={price ? num(price) : ''} onChange={(e) => setPrice(parse(e.target.value))} className="num h-9 bg-card text-right" />
          </Field>
          <Field label="Uraian barang" htmlFor="uraian">
            <Input id="uraian" defaultValue="Perangkat jaringan kantor, 1 paket" className="h-9 bg-card" />
          </Field>
        </div>
        <dl className="mt-6 grid grid-cols-3 gap-4 rounded-md border bg-background p-4 text-sm">
          <div><dt className="text-muted-foreground">DPP (11/12)</dt><dd className="num mt-0.5 font-medium">{rp(dpp)}</dd></div>
          <div><dt className="text-muted-foreground">PPN 12%</dt><dd className="num mt-0.5 font-medium">{rp(ppn)}</dd></div>
          <div><dt className="text-muted-foreground">Piutang pelanggan</dt><dd className="num mt-0.5 font-semibold">{rp(price + ppn)}</dd></div>
        </dl>
      </Panel>

      <Panel title="Jurnal yang akan dibuat" flush>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2.5 pl-5 font-medium">Akun</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Debit (Rp)</th>
              <th scope="col" className="py-2.5 pr-5 text-right font-medium">Kredit (Rp)</th>
            </tr>
          </thead>
          <tbody className="[&_td]:py-2.5">
            <tr className="border-b"><td className="pl-5"><span className="num mr-2 text-muted-foreground">1-1020</span>Piutang usaha</td><td className="num px-3 text-right">{num(price + ppn)}</td><td className="pr-5" /></tr>
            <tr className="border-b"><td className="pl-10"><span className="num mr-2 text-muted-foreground">4-1010</span>Pendapatan</td><td /><td className="num pr-5 text-right">{num(price)}</td></tr>
            <tr><td className="pl-10"><span className="num mr-2 text-muted-foreground">2-1020</span>Utang PPN keluaran</td><td /><td className="num pr-5 text-right">{num(ppn)}</td></tr>
          </tbody>
        </table>
        <p className="border-t px-5 py-3 text-xs text-muted-foreground">
          Faktur pajak dibuat dan diunggah ke Coretax dari menu Pajak. Status faktur tidak menghalangi posting jurnal ini.
        </p>
      </Panel>

      <div className="flex flex-wrap items-start gap-3">
        <GuardedButton type="submit" allowed={can('draft')}>Simpan draf faktur</GuardedButton>
        <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>Batal</Button>
      </div>
    </form>
  );
}

export default function NewEntryPage() {
  return (
    <>
      <PageHeader title="Buat jurnal" description="Draf baru tersimpan tanpa memengaruhi buku besar sampai diposting oleh orang lain." back={{ href: '/jurnal', label: 'Jurnal' }} />
      <Tabs defaultValue="manual" className="gap-5">
        <TabsList className="h-9">
          <TabsTrigger value="manual" className="px-3">Jurnal umum</TabsTrigger>
          <TabsTrigger value="faktur" className="px-3">Faktur penjualan PKP</TabsTrigger>
        </TabsList>
        <TabsContent value="manual" className="min-w-0"><ManualForm /></TabsContent>
        <TabsContent value="faktur" className="min-w-0"><SalesInvoiceForm /></TabsContent>
      </Tabs>
    </>
  );
}
