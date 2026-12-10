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
import { useTranslations } from 'next-intl';

const vendors = parties.filter((p) => p.kind === 'supplier' || p.kind === 'both');
const parse = (s: string) => Number(s.replace(/\D/g, '')) || 0;
export default function NewBillPage() {
  const t = useTranslations();
const TAX_INVOICE_STATUS = [
  { value: 'approved', label: t('purchasesNew.approvedDjpNumberAlreadyRecorded') },
  { value: 'issued', label: t('purchasesNew.issuedCoretaxNotApprovedYet') },
  { value: 'none', label: t('purchasesNew.invoiceNotReceivedYet') },
];

  const { can, fakeSave, company } = useDemo();
  const [vendor, setVendor] = useState<string | null>('sumber');
  const [price, setPrice] = useState(6_000_000);
  const [vat, setVat] = useState(660_000);
  const [taxInvoiceStatus, setTaxInvoiceStatus] = useState<string | null>('issued');
  const [number, setNumber] = useState('');
  const [tried, setTried] = useState(false);
  const isPkp = company.pkp.status === 'pkp';
  const vendorPkp = partyById(vendor ?? '')?.pkp ?? false;
  const appliedVat = vendorPkp ? vat : 0;
  const held = isPkp && vendorPkp && taxInvoiceStatus !== 'approved';
  const errors = {
    vendor: !vendor ? t('purchasesNew.chooseSupplierPrompt') : undefined,
    number: taxInvoiceStatus !== 'none' && vendorPkp && !/^\d{14,17}$/.test(number) ? 'Salin nomor faktur dari Coretax (14 sampai 17 digit).' : undefined,
  };
  const invalid = Object.values(errors).filter(Boolean);

  return (
    <>
      <PageHeader back={{ href: '/purchases', label: t('appShell.navPurchases') }} phase={2} title={t('purchasesNew.recordAPurchaseBill')} description={t('purchasesNew.theBillSavedDraftTrade')} />
      <form
        noValidate
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!invalid.length) fakeSave('/purchases', t('purchasesNew.theBillDraftWillWait'));
        }}
      >
        {tried && invalid.length > 0 && <Notice tone="danger" icon={AlertCircle}>{t('purchasesNew.review')} {invalid.length} {t('purchasesNew.theMarkedFields')}</Notice>}
        <Panel title={t('purchasesNew.bill')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('purchasesNew.supplier')} htmlFor="supplier">
              <Choice id="supplier" value={vendor} onChange={setVendor} options={vendors.map((v) => ({ value: v.id, label: `${v.name}${v.pkp ? '' : ' (bukan PKP)'}` }))} placeholder={t('purchasesNew.chooseASupplier')} />
              {tried && errors.vendor && <p className="text-xs text-destructive">{errors.vendor}</p>}
            </Field>
            <Field label={t('purchasesNew.supplierBillNumber')} htmlFor="ref"><Input id="ref" defaultValue="SM/INV/2026/1231" className="num h-9 bg-card" /></Field>
            <Field label={t('purchasesNew.billDate')} htmlFor="date"><Input id="date" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" /></Field>
            <Field label={t('purchasesNew.due')} htmlFor="due"><Input id="due" type="date" defaultValue="2027-01-30" className="num h-9 bg-card" /></Field>
            <Field label={t('purchasesNew.sellingPriceRp')} htmlFor="price">
              <Input id="price" inputMode="numeric" value={price ? num(price) : ''} onChange={(e) => setPrice(parse(e.target.value))} className="num h-9 bg-card text-right" />
            </Field>
            <Field label={t('purchasesNew.ppnOnTheInvoiceRp')} htmlFor="vat" hint={t('purchasesNew.typeFiguresInputFakturAequitas')}>
              <Input id="vat" inputMode="numeric" value={vat ? num(vat) : ''} onChange={(e) => setVat(parse(e.target.value))} disabled={!vendorPkp} className="num h-9 bg-card text-right" />
            </Field>
          </div>
        </Panel>

        {vendorPkp && (
          <Panel title={t('purchasesNew.inputFaktur')}>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t('purchasesNew.invoiceStatusInCoretax')} htmlFor="status"><Choice id="status" value={taxInvoiceStatus} onChange={setTaxInvoiceStatus} options={TAX_INVOICE_STATUS} /></Field>
              {taxInvoiceStatus !== 'none' && (
                <Field label={t('purchasesNew.invoiceNumber')} htmlFor="number">
                  <Input id="number" inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="04002600000000" aria-invalid={tried && errors.number ? true : undefined} className="num h-9 bg-card" />
                  {tried && errors.number && <p className="text-xs text-destructive">{errors.number}</p>}
                </Field>
              )}
            </div>
            {held && (
              <p className="mt-4 rounded-md border bg-background p-3 text-sm text-muted-foreground">
                PPN {rp(vat)} {t('purchasesNew.willBeRecordedIn')} <span className="font-medium text-foreground">{t('purchasesNew.inputPpnDeferred')}</span> {t('purchasesNew.andMovesInputPpnOnly')} </p>
            )}
          </Panel>
        )}

        <Panel title={t('purchasesNew.journalThatWillBeCreated')} flush>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">{t('purchasesNew.account')}</th>
                <th scope="col" className="w-44 px-3 py-2.5 text-right font-medium">{t('purchasesNew.debitRp')}</th>
                <th scope="col" className="w-44 py-2.5 pr-5 text-right font-medium">{t('purchasesNew.creditRp')}</th>
              </tr>
            </thead>
            <tbody className="[&_td]:py-2.5">
              <tr className="border-b"><td className="pl-5"><span className="num mr-2 text-muted-foreground">1-1030</span>{t('purchasesNew.inventoryAccount')}</td><td className="num px-3 text-right">{num(isPkp ? price : price + appliedVat)}</td><td className="pr-5" /></tr>
              {isPkp && appliedVat > 0 && <tr className="border-b"><td className="pl-5"><span className="num mr-2 text-muted-foreground">{held ? '1-1050' : '1-1040'}</span>{held ? t('purchasesNew.inputPpnDeferred') : t('purchasesNew.inputPpn')}</td><td className="num px-3 text-right">{num(vat)}</td><td className="pr-5" /></tr>}
              <tr><td className="pl-10"><span className="num mr-2 text-muted-foreground">2-1010</span>{t('purchasesNew.accountsPayable')}</td><td /><td className="num pr-5 text-right">{num(price + appliedVat)}</td></tr>
            </tbody>
          </table>
          {!isPkp && <p className="border-t px-5 py-3 text-xs text-muted-foreground">{t('purchasesNew.theCompanyNotPkpPpn')}</p>}
        </Panel>

        <div className="flex flex-wrap items-start gap-3">
          <GuardedButton type="submit" allowed={can('draft')}>{t('purchasesNew.saveBillDraft')}</GuardedButton>
          <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>{t('purchasesNew.cancel')}</Button>
        </div>
      </form>
    </>
  );
}
