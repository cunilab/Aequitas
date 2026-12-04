'use client';

import { useState } from 'react';
import { AlertCircle, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, Notice, PageHeader, Panel } from '@/components/kit';
import { parties } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';

const customers = parties.filter((p) => p.kind === 'pelanggan' || p.kind === 'keduanya');
const customerOptions = customers.map((p) => ({ value: p.id, label: `${p.name}${p.pkp ? '' : ' (bukan PKP)'}` }));
const parse = (s: string) => Number(s.replace(/\D/g, '')) || 0;

export default function NewSalesInvoicePage() {
  const { can, fakeSave, company } = useDemo();
  const [customer, setCustomer] = useState<string | null>('lintas');
  const [price, setPrice] = useState(6_000_000);
  const [issue, setIssue] = useState('2026-12-31');
  const [due, setDue] = useState('2027-01-30');
  const [tried, setTried] = useState(false);
  const isPkp = company.pkp.status === 'pkp';
  // PMK 131/2024 ordinary rule: DPP = 11/12 of price, PPN 12% of DPP, each rounded half-up to whole Rupiah.
  const dpp = isPkp ? Math.floor((price * 11 + 6) / 12) : 0;
  const ppn = isPkp ? Math.floor((dpp * 12 + 50) / 100) : 0;
  const exact = price % 300 === 0;
  const errors = {
    customer: !customer ? 'Pilih pelanggan.' : undefined,
    price: price <= 0 ? 'Harga jual harus lebih dari Rp 0.' : undefined,
    due: due < issue ? 'Jatuh tempo tidak boleh sebelum tanggal penyerahan.' : undefined,
  };
  const invalid = Object.values(errors).filter(Boolean);

  return (
    <>
      <PageHeader back={{ href: '/penjualan', label: 'Penjualan' }} title="Faktur penjualan baru" description="Faktur tersimpan sebagai draf dan masuk antrean posting. Peninjau lain yang memposting." />
      <form
        noValidate
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!invalid.length) fakeSave('/penjualan', 'Draf faktur dan jurnalnya akan menunggu posting.');
        }}
      >
        {!isPkp && (
          <Notice icon={AlertCircle}>
            {company.name} bukan PKP, jadi faktur ini tidak memungut PPN dan tidak punya faktur pajak. Status PKP diatur di Pengaturan, Pajak & PKP.
          </Notice>
        )}
        {tried && invalid.length > 0 && <Notice tone="danger" icon={AlertCircle}>Periksa {invalid.length} isian yang ditandai.</Notice>}

        <Panel title="Faktur" description={isPkp ? 'Tarif umum PMK 131/2024: DPP 11/12 dari harga jual, PPN 12%.' : 'Tanpa PPN (penjual bukan PKP).'}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Pelanggan" htmlFor="pelanggan">
              <Choice id="pelanggan" value={customer} onChange={setCustomer} options={customerOptions} placeholder="Pilih pelanggan" />
              {tried && errors.customer && <p className="text-xs text-destructive">{errors.customer}</p>}
            </Field>
            <Field label="Uraian barang atau jasa" htmlFor="uraian">
              <Input id="uraian" defaultValue="Perangkat jaringan kantor, 1 paket" className="h-9 bg-card" />
            </Field>
            <Field label="Tanggal penyerahan (titik pajak)" htmlFor="tp" hint={isPkp ? 'PPN terutang sejak tanggal ini, apa pun status faktur pajaknya.' : undefined}>
              <Input id="tp" type="date" value={issue} onChange={(e) => setIssue(e.target.value)} className="num h-9 bg-card" />
            </Field>
            <Field label="Jatuh tempo" htmlFor="jt">
              <Input id="jt" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-invalid={tried && errors.due ? true : undefined} className="num h-9 bg-card" />
              {tried && errors.due && <p className="text-xs text-destructive">{errors.due}</p>}
            </Field>
            <Field label="Harga jual (Rp)" htmlFor="harga" hint={isPkp && !exact ? 'Harga bukan kelipatan Rp 300: DPP dan PPN final mengikuti angka Coretax (selisih paling banyak Rp 1).' : undefined}>
              <Input id="harga" inputMode="numeric" value={price ? num(price) : ''} onChange={(e) => setPrice(parse(e.target.value))} aria-invalid={tried && errors.price ? true : undefined} className="num h-9 bg-card text-right" />
              {tried && errors.price && <p className="text-xs text-destructive">{errors.price}</p>}
            </Field>
          </div>
          <dl className="mt-6 grid grid-cols-1 gap-4 rounded-md border bg-background p-4 text-sm sm:grid-cols-3">
            <div><dt className="text-muted-foreground">DPP (11/12)</dt><dd className="num mt-0.5 font-medium">{isPkp ? rp(dpp) : 'Tidak berlaku'}</dd></div>
            <div><dt className="text-muted-foreground">PPN 12%</dt><dd className="num mt-0.5 font-medium">{isPkp ? rp(ppn) : 'Tidak berlaku'}</dd></div>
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
              <tr className={isPkp ? 'border-b' : ''}><td className="pl-10"><span className="num mr-2 text-muted-foreground">4-1010</span>Pendapatan</td><td /><td className="num pr-5 text-right">{num(price)}</td></tr>
              {isPkp && <tr><td className="pl-10"><span className="num mr-2 text-muted-foreground">2-1020</span>Utang PPN keluaran</td><td /><td className="num pr-5 text-right">{num(ppn)}</td></tr>}
            </tbody>
          </table>
          <p className="flex items-start gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0" aria-hidden />
            Posting mengakui pendapatan {rp(price)} pada tanggal penyerahan. {isPkp && 'Faktur pajak disiapkan otomatis sebagai draf di menu Pajak; nomor faktur dicatat dari Coretax, tidak dibuat Aequitas.'}
          </p>
        </Panel>

        <div className="flex flex-wrap items-start gap-3">
          <GuardedButton type="submit" allowed={can('draft')}>Simpan draf faktur</GuardedButton>
          <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>Batal</Button>
        </div>
      </form>
    </>
  );
}
