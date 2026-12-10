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
    customer: !customer ? t('salesNew.chooseCustomerPrompt') : undefined,
    price: price <= 0 ? 'Harga jual harus lebih dari Rp 0.' : undefined,
    due: due < issue ? t('salesNew.theDueDateCannotBefore') : undefined,
  };
  const invalid = Object.values(errors).filter(Boolean);

  return (
    <>
      <PageHeader back={{ href: '/sales', label: t('appShell.navSales') }} title={t('salesNew.newSalesInvoice')} description={t('salesNew.theInvoiceSavedDraftJoins')} />
      <form
        noValidate
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!invalid.length) fakeSave('/sales', t('salesNew.theInvoiceDraftJournalWill'));
        }}
      >
        {!isPkp && (
          <Notice icon={AlertCircle}>
            {company.name} {t('salesNew.isNotPkpSoInvoice')} </Notice>
        )}
        {tried && invalid.length > 0 && <Notice tone="danger" icon={AlertCircle}>{t('salesNew.review')} {invalid.length} {t('salesNew.theMarkedFields')}</Notice>}

        <Panel title={t('salesNew.invoice')} description={isPkp ? t('salesNew.ordinaryRatePmk131') : t('salesNew.noPpnSellerNotPkp')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('salesNew.customer')} htmlFor="customer">
              <Choice id="customer" value={customer} onChange={setCustomer} options={customerOptions} placeholder={t('salesNew.chooseACustomer')} />
              {tried && errors.customer && <p className="text-xs text-destructive">{errors.customer}</p>}
            </Field>
            <Field label={t('salesNew.descriptionOfGoodsOrServices')} htmlFor="description">
              <Input id="description" defaultValue="Perangkat jaringan kantor, 1 paket" className="h-9 bg-card" />
            </Field>
            <Field label={t('salesNew.deliveryDateTaxPoint')} htmlFor="tp" hint={isPkp ? t('salesNew.ppnPayableDateWhateverFaktur') : undefined}>
              <Input id="tp" type="date" value={issue} onChange={(e) => setIssue(e.target.value)} className="num h-9 bg-card" />
            </Field>
            <Field label={t('salesNew.due')} htmlFor="due">
              <Input id="due" type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-invalid={tried && errors.due ? true : undefined} className="num h-9 bg-card" />
              {tried && errors.due && <p className="text-xs text-destructive">{errors.due}</p>}
            </Field>
            <Field label={t('salesNew.sellingPriceRp')} htmlFor="price" hint={isPkp && !exact ? t('salesNew.thePriceNotMultipleRp') : undefined}>
              <Input id="price" inputMode="numeric" value={price ? num(price) : ''} onChange={(e) => setPrice(parse(e.target.value))} aria-invalid={tried && errors.price ? true : undefined} className="num h-9 bg-card text-right" />
              {tried && errors.price && <p className="text-xs text-destructive">{errors.price}</p>}
            </Field>
          </div>
          <dl className="mt-6 grid grid-cols-1 gap-4 rounded-md border bg-background p-4 text-sm sm:grid-cols-3">
            <div><dt className="text-muted-foreground">{t('salesNew.dpp11Over12')}</dt><dd className="num mt-0.5 font-medium">{isPkp ? rp(dpp) : t('salesNew.notApplicable')}</dd></div>
            <div><dt className="text-muted-foreground">{t('salesNew.ppn12Percent')}</dt><dd className="num mt-0.5 font-medium">{isPkp ? rp(vat) : t('salesNew.notApplicable')}</dd></div>
            <div><dt className="text-muted-foreground">{t('salesNew.customerReceivable')}</dt><dd className="num mt-0.5 font-semibold">{rp(price + vat)}</dd></div>
          </dl>
        </Panel>

        <Panel title={t('salesNew.journalThatWillBeCreated')} flush>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">{t('salesNew.account')}</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('salesNew.debitRp')}</th>
                <th scope="col" className="py-2.5 pr-5 text-right font-medium">{t('salesNew.creditRp')}</th>
              </tr>
            </thead>
            <tbody className="[&_td]:py-2.5">
              <tr className="border-b"><td className="pl-5"><span className="num mr-2 text-muted-foreground">1-1020</span>{t('salesNew.accountsReceivable')}</td><td className="num px-3 text-right">{num(price + vat)}</td><td className="pr-5" /></tr>
              <tr className={isPkp ? 'border-b' : ''}><td className="pl-10"><span className="num mr-2 text-muted-foreground">4-1010</span>{t('salesNew.revenue')}</td><td /><td className="num pr-5 text-right">{num(price)}</td></tr>
              {isPkp && <tr><td className="pl-10"><span className="num mr-2 text-muted-foreground">2-1020</span>{t('salesNew.outputPpnPayable')}</td><td /><td className="num pr-5 text-right">{num(vat)}</td></tr>}
            </tbody>
          </table>
          <p className="flex items-start gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
            <Info className="mt-px size-3.5 shrink-0" aria-hidden />
            {t('salesNew.postingRecognizesRevenue')} {rp(price)} {t('salesNew.onTheDeliveryDate')} {isPkp && t('salesNew.theFakturPajakPreparedAutomatically')}
          </p>
        </Panel>

        <div className="flex flex-wrap items-start gap-3">
          <GuardedButton type="submit" allowed={can('draft')}>{t('salesNew.saveInvoiceDraft')}</GuardedButton>
          <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>{t('salesNew.cancel')}</Button>
        </div>
      </form>
    </>
  );
}
