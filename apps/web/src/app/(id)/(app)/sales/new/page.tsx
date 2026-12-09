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
import { useTranslations } from 'next-intl';

const customers = parties.filter((p) => p.kind === 'customer' || p.kind === 'both');
const customerOptions = customers.map((p) => ({ value: p.id, label: `${p.name}${p.pkp ? '' : ' (bukan PKP)'}` }));
const parse = (s: string) => Number(s.replace(/\D/g, '')) || 0;

export default function NewSalesInvoicePage() {
  const t = useTranslations();

  const { can, fakeSave, company } = useDemo();
  const [customer, setCustomer] = useState<string | null>('lintas');
  const [price, setPrice] = useState(6_000_000);
  const [issue, setIssue] = useState('2026-12-31');
  const [due, setDue] = useState('2027-01-30');
  const [tried, setTried] = useState(false);
  const isPkp = company.pkp.status === 'pkp';
  // PMK 131/2024 ordinary rule: DPP = 11/12 of price, PPN 12% of DPP, each rounded half-up to whole Rupiah.
  const dpp = isPkp ? Math.floor((price * 11 + 6) / 12) : 0;
  const vat = isPkp ? Math.floor((dpp * 12 + 50) / 100) : 0;
  const exact = price % 300 === 0;
  const errors = {
    customer: !customer ? t('salesNew.pilih-pelanggan-2') : undefined,
    price: price <= 0 ? 'Harga jual harus lebih dari Rp 0.' : undefined,
    due: due < issue ? t('salesNew.jatuh-tempo-tidak-boleh-sebelum-tanggal-pe') : undefined,
  };
  const invalid = Object.values(errors).filter(Boolean);

  return (
    <>
      <PageHeader back={{ href: '/sales', label: t('appShell.navSales') }} title={t('salesNew.faktur-penjualan-baru')} description={t('salesNew.faktur-tersimpan-sebagai-draf-dan-masuk-an')} />
      <form
        noValidate
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!invalid.length) fakeSave('/sales', t('salesNew.draf-faktur-dan-jurnalnya-akan-menunggu-po'));
        }}
      >
        {!isPkp && (
          <Notice icon={AlertCircle}>
            {company.name} {t('salesNew.bukan-pkp-jadi-faktur-ini-tidak-memungut-p')} </Notice>
        )}
        {tried && invalid.length > 0 && <Notice tone="danger" icon={AlertCircle}>{t('salesNew.periksa')} {invalid.length} {t('salesNew.isian-yang-ditandai')}</Notice>}

        <Panel title={t('salesNew.faktur')} description={isPkp ? t('salesNew.tarif-umum-pmk-131-2024-dpp-11-12-dari-har') : t('salesNew.tanpa-ppn-penjual-bukan-pkp')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('salesNew.pelanggan')} htmlFor="customer">
              <Choice id="customer" value={customer} onChange={setCustomer} options={customerOptions} placeholder={t('salesNew.pilih-pelanggan')} />
              {tried && errors.customer && <p className="text-xs text-destructive">{errors.customer}</p>}
            </Field>
            <Field label={t('salesNew.uraian-barang-atau-jasa')} htmlFor="description">
              <Input id="description" defaultValue="Perangkat jaringan kantor, 1 paket" className="h-9 bg-card" />
            </Field>
            <Field label={t('salesNew.tanggal-penyerahan-titik-pajak')} htmlFor="tp" hint={isPkp ? t('salesNew.ppn-terutang-sejak-tanggal-ini-apa-pun-sta') : undefined}>
              <Input id="tp" type="date" value={issue} onChange={(e) => setIssue(e.target.value)} className="num h-9 bg-card" />
            </Field>
            <Field label={t('salesNew.jatuh-tempo')} htmlFor="due">
              <Input id="due" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-invalid={tried && errors.due ? true : undefined} className="num h-9 bg-card" />
              {tried && errors.due && <p className="text-xs text-destructive">{errors.due}</p>}
            </Field>
            <Field label={t('salesNew.harga-jual-rp')} htmlFor="price" hint={isPkp && !exact ? t('salesNew.harga-bukan-kelipatan-rp-300-dpp-dan-ppn-f') : undefined}>
              <Input id="price" inputMode="numeric" value={price ? num(price) : ''} onChange={(e) => setPrice(parse(e.target.value))} aria-invalid={tried && errors.price ? true : undefined} className="num h-9 bg-card text-right" />
              {tried && errors.price && <p className="text-xs text-destructive">{errors.price}</p>}
            </Field>
          </div>
          <dl className="mt-6 grid grid-cols-1 gap-4 rounded-md border bg-background p-4 text-sm sm:grid-cols-3">
            <div><dt className="text-muted-foreground">{t('salesNew.dpp-11-12')}</dt><dd className="num mt-0.5 font-medium">{isPkp ? rp(dpp) : t('salesNew.tidak-berlaku')}</dd></div>
            <div><dt className="text-muted-foreground">{t('salesNew.ppn-12')}</dt><dd className="num mt-0.5 font-medium">{isPkp ? rp(vat) : t('salesNew.tidak-berlaku')}</dd></div>
            <div><dt className="text-muted-foreground">{t('salesNew.piutang-pelanggan')}</dt><dd className="num mt-0.5 font-semibold">{rp(price + vat)}</dd></div>
          </dl>
        </Panel>

        <Panel title={t('salesNew.jurnal-yang-akan-dibuat')} flush>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">{t('salesNew.akun')}</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('salesNew.debit-rp')}</th>
                <th scope="col" className="py-2.5 pr-5 text-right font-medium">{t('salesNew.kredit-rp')}</th>
              </tr>
            </thead>
            <tbody className="[&_td]:py-2.5">
              <tr className="border-b"><td className="pl-5"><span className="num mr-2 text-muted-foreground">1-1020</span>{t('salesNew.piutang-usaha')}</td><td className="num px-3 text-right">{num(price + vat)}</td><td className="pr-5" /></tr>
              <tr className={isPkp ? 'border-b' : ''}><td className="pl-10"><span className="num mr-2 text-muted-foreground">4-1010</span>{t('salesNew.pendapatan')}</td><td /><td className="num pr-5 text-right">{num(price)}</td></tr>
              {isPkp && <tr><td className="pl-10"><span className="num mr-2 text-muted-foreground">2-1020</span>{t('salesNew.utang-ppn-keluaran')}</td><td /><td className="num pr-5 text-right">{num(vat)}</td></tr>}
            </tbody>
          </table>
          <p className="flex items-start gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0" aria-hidden />
            {t('salesNew.posting-mengakui-pendapatan')} {rp(price)} {t('salesNew.pada-tanggal-penyerahan')} {isPkp && t('salesNew.faktur-pajak-disiapkan-otomatis-sebagai-dr')}
          </p>
        </Panel>

        <div className="flex flex-wrap items-start gap-3">
          <GuardedButton type="submit" allowed={can('draft')}>{t('salesNew.simpan-draf-faktur')}</GuardedButton>
          <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>{t('salesNew.batal')}</Button>
        </div>
      </form>
    </>
  );
}
