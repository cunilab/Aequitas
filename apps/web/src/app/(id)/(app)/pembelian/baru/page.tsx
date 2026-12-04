'use client';

import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, Notice, PageHeader, Panel } from '@/components/kit';
import { parties, partyById } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';

const vendors = parties.filter((p) => p.kind === 'pemasok' || p.kind === 'keduanya');
const parse = (s: string) => Number(s.replace(/\D/g, '')) || 0;
const FAKTUR_STATUS = [
  { value: 'approved', label: 'Disetujui DJP (nomor sudah ada)' },
  { value: 'issued', label: 'Terbit di Coretax, belum disetujui' },
  { value: 'none', label: 'Belum menerima faktur' },
];

export default function NewBillPage() {
  const { can, fakeSave, company } = useDemo();
  const [vendor, setVendor] = useState<string | null>('sumber');
  const [price, setPrice] = useState(6_000_000);
  const [ppn, setPpn] = useState(660_000);
  const [faktur, setFaktur] = useState<string | null>('issued');
  const [nomor, setNomor] = useState('');
  const [tried, setTried] = useState(false);
  const isPkp = company.pkp.status === 'pkp';
  const vendorPkp = partyById(vendor ?? '')?.pkp ?? false;
  const vat = vendorPkp ? ppn : 0;
  const held = isPkp && vendorPkp && faktur !== 'approved';
  const errors = {
    vendor: !vendor ? 'Pilih pemasok.' : undefined,
    nomor: faktur !== 'none' && vendorPkp && !/^\d{14,17}$/.test(nomor) ? 'Salin nomor faktur dari Coretax (14 sampai 17 digit).' : undefined,
  };
  const invalid = Object.values(errors).filter(Boolean);

  return (
    <>
      <PageHeader back={{ href: '/pembelian', label: 'Pembelian' }} phase={2} title="Catat tagihan pembelian" description="Tagihan tersimpan sebagai draf. Utang usaha diakui saat diposting." />
      <form
        noValidate
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!invalid.length) fakeSave('/pembelian', 'Draf tagihan akan menunggu posting.');
        }}
      >
        {tried && invalid.length > 0 && <Notice tone="danger" icon={AlertCircle}>Periksa {invalid.length} isian yang ditandai.</Notice>}
        <Panel title="Tagihan">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Pemasok" htmlFor="pemasok">
              <Choice id="pemasok" value={vendor} onChange={setVendor} options={vendors.map((v) => ({ value: v.id, label: `${v.name}${v.pkp ? '' : ' (bukan PKP)'}` }))} placeholder="Pilih pemasok" />
              {tried && errors.vendor && <p className="text-xs text-destructive">{errors.vendor}</p>}
            </Field>
            <Field label="Nomor tagihan dari pemasok" htmlFor="ref"><Input id="ref" defaultValue="SM/INV/2026/1231" className="num h-9 bg-card" /></Field>
            <Field label="Tanggal tagihan" htmlFor="tgl"><Input id="tgl" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" /></Field>
            <Field label="Jatuh tempo" htmlFor="jt"><Input id="jt" type="date" defaultValue="2027-01-30" className="num h-9 bg-card" /></Field>
            <Field label="Harga jual (Rp)" htmlFor="harga">
              <Input id="harga" inputMode="numeric" value={price ? num(price) : ''} onChange={(e) => setPrice(parse(e.target.value))} className="num h-9 bg-card text-right" />
            </Field>
            <Field label="PPN sesuai faktur (Rp)" htmlFor="ppn" hint="Ketik angka dari faktur masukan. Aequitas tidak menghitung ulang PPN pemasok.">
              <Input id="ppn" inputMode="numeric" value={ppn ? num(ppn) : ''} onChange={(e) => setPpn(parse(e.target.value))} disabled={!vendorPkp} className="num h-9 bg-card text-right" />
            </Field>
          </div>
        </Panel>

        {vendorPkp && (
          <Panel title="Faktur masukan">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Status faktur di Coretax" htmlFor="status"><Choice id="status" value={faktur} onChange={setFaktur} options={FAKTUR_STATUS} /></Field>
              {faktur !== 'none' && (
                <Field label="Nomor faktur" htmlFor="nomor">
                  <Input id="nomor" inputMode="numeric" value={nomor} onChange={(e) => setNomor(e.target.value)} placeholder="04002600000000" aria-invalid={tried && errors.nomor ? true : undefined} className="num h-9 bg-card" />
                  {tried && errors.nomor && <p className="text-xs text-destructive">{errors.nomor}</p>}
                </Field>
              )}
            </div>
            {held && (
              <p className="mt-4 rounded-md border bg-background p-3 text-sm text-muted-foreground">
                PPN {rp(ppn)} akan dicatat di <span className="font-medium text-foreground">PPN masukan ditangguhkan</span> dan baru dipindah ke PPN masukan setelah faktur disetujui DJP dan persetujuan pengkreditan diposting Peninjau.
              </p>
            )}
          </Panel>
        )}

        <Panel title="Jurnal yang akan dibuat" flush>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">Akun</th>
                <th scope="col" className="w-44 px-3 py-2.5 text-right font-medium">Debit (Rp)</th>
                <th scope="col" className="w-44 py-2.5 pr-5 text-right font-medium">Kredit (Rp)</th>
              </tr>
            </thead>
            <tbody className="[&_td]:py-2.5">
              <tr className="border-b"><td className="pl-5"><span className="num mr-2 text-muted-foreground">1-1030</span>Persediaan</td><td className="num px-3 text-right">{num(isPkp ? price : price + vat)}</td><td className="pr-5" /></tr>
              {isPkp && vat > 0 && <tr className="border-b"><td className="pl-5"><span className="num mr-2 text-muted-foreground">{held ? '1-1050' : '1-1040'}</span>{held ? 'PPN masukan ditangguhkan' : 'PPN masukan'}</td><td className="num px-3 text-right">{num(ppn)}</td><td className="pr-5" /></tr>}
              <tr><td className="pl-10"><span className="num mr-2 text-muted-foreground">2-1010</span>Utang usaha</td><td /><td className="num pr-5 text-right">{num(price + vat)}</td></tr>
            </tbody>
          </table>
          {!isPkp && <p className="border-t px-5 py-3 text-xs text-muted-foreground">Perusahaan bukan PKP: PPN masuk ke harga perolehan, tidak dikreditkan.</p>}
        </Panel>

        <div className="flex flex-wrap items-start gap-3">
          <GuardedButton type="submit" allowed={can('draft')}>Simpan draf tagihan</GuardedButton>
          <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>Batal</Button>
        </div>
      </form>
    </>
  );
}
