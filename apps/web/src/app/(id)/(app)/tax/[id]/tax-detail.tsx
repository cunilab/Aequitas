'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { Facts, Field, GuardedButton, PageHeader, Panel } from '@/components/kit';
import { actorById, companies, partyById, simpleHistory, taxDocById } from '@/lib/demo-data';
import { date, dateTime, period, rp } from '@/lib/format';
import { basisOf, CalculationBasis, localBasis, LocalRuleBadge } from '@/components/rule-views';
import { useStore } from '@/lib/demo-store';
import { localRule, localRuleUsed } from '@/lib/tax-rules';
import { CreditBadge, DjpBadge, ReportBadge, ReviewBadge } from '../tracks';
import { taxKindLabel, uiText } from '@/i18n/labels';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

function xmlFor(id: string) {
  const d = taxDocById(id)!;
  const p = partyById(d.partyId)!;
  const seller = companies[0];
  return `<?xml version="1.0" encoding="utf-8"?>
<TaxInvoiceBulk>
  <TIN>${seller.npwp.replace(/\s/g, '')}</TIN>
  <ListOfTaxInvoice>
    <TaxInvoice>
      <TaxInvoiceDate>${d.taxPointDate}</TaxInvoiceDate>
      <TaxInvoiceOpt>Normal</TaxInvoiceOpt>
      <TrxCode>04</TrxCode>
      <BuyerTin>${p.npwp.replace(/\s/g, '')}</BuyerTin>
      <BuyerIdtku>${p.nitku}</BuyerIdtku>
      <BuyerName>${p.name}</BuyerName>
      <ListOfGoodService>
        <GoodService>
          <Opt>A</Opt>
          <TaxBase>${d.sellingPrice}</TaxBase>
          <OtherTaxBase>${d.dpp}</OtherTaxBase>
          <VATRate>12</VATRate>
          <VAT>${d.tax}</VAT>
        </GoodService>
      </ListOfGoodService>
    </TaxInvoice>
  </ListOfTaxInvoice>
</TaxInvoiceBulk>`;
}

export function TaxDetail({ id }: { id: string }) {
  const t = useTranslations();
const EVENT_OPTIONS = [
  { value: 'submitted', label: t('taxIdTaxDetail.coretaxUploaded') },
  { value: 'djp_approved', label: t('taxIdTaxDetail.coretaxApprovedByDjp') },
  { value: 'djp_rejected', label: t('taxIdTaxDetail.coretaxRejectedByDjp') },
  { value: 'reported', label: t('taxIdTaxDetail.filingReportedMonthlyReturn') },
];
const TRACK_LABEL = { review: t('tax.review'), djp: t('tax.coretax'), credit: t('login.credit'), report: t('taxIdTaxDetail.filing') } as const;
  const fmt = useFormat();

  const { can, fakeSave } = useDemo();
  const doc = taxDocById(id)!;
  const party = partyById(doc.partyId)!;
  const [event, setEvent] = useState<string | null>('djp_approved');
  const isOutputTaxInvoice = doc.kind === 'output_tax_invoice';
  const localState = useStore().localRule;
  // Demo: only BP-2026-0001's deposit deadline falls on the date the company emergency rule covers.
  const usesLocal = doc.id === 'BP-2026-0001' && localRuleUsed(localState);
  const basis =
    doc.taxType === 'PPN'
      ? [basisOf('vat-ordinary', 'DPP dan PPN', t('taxIdTaxDetail.taxPointTaxpointdate', { taxPointDate: fmt.date(doc.taxPointDate) })), basisOf('vat-rounding', 'Pembulatan'), ...(doc.kind === 'input_tax_invoice' ? [basisOf('input-vat-credit', 'Batas pengkreditan', t('taxIdTaxDetail.invoicePeriodInvoiceperiod', { invoicePeriod: fmt.period(doc.invoicePeriod) }))] : [basisOf('faktur-deadlines', 'Batas unggah faktur', 'Tanggal pembuatan faktur')])]
      : [basisOf(doc.taxType === 'PPh 23' ? 'pph23' : 'pph21-ter', doc.taxType, t('taxIdTaxDetail.dueOnTaxpointdate', { taxPointDate: fmt.date(doc.taxPointDate) })), basisOf('deposit-filing', 'Tenggat setor dan lapor', `Masa ${fmt.period(doc.invoicePeriod)}`), ...(usesLocal ? [localBasis(localState, t)] : [])];

  return (
    <>
      <PageHeader
        back={{ href: '/tax', label: t('appShell.navTax') }}
        title={doc.id}
        description={`${taxKindLabel(t, doc.kind)} ${doc.taxType}, ${party.name}`}
        actions={
          <>
          <CalculationBasis title={`${doc.id}, ${taxKindLabel(t, doc.kind)} ${doc.taxType}`} items={basis} />
          <HistoryButton
            record={t('taxIdTaxDetail.taxDocumentDocumentid', { documentId: doc.id })}
            versions={simpleHistory(
              `tax:${doc.id}`,
              { 'Status terakhir': doc.events[0].label, Catatan: doc.events[0].note ?? '—', DPP: rp(doc.dpp), Pajak: rp(doc.tax) },
              { at: doc.events[0].at, by: actorById(doc.events[0].by).name, action: doc.events[0].label },
              doc.events.slice(1).map((e) => ({ at: e.at, by: actorById(e.by).name, action: e.label, set: { 'Status terakhir': e.label, Catatan: e.note ?? '—' } })),
            )}
            restore={{ ok: false, reason: 'Peristiwa dokumen pajak hanya bisa ditambah; gunakan pembalikan atau penggantian.' }}
            onRestore={(m) => fakeSave(undefined, m)}
          />
          </>
        }
      />

      {usesLocal && (
        <p className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <LocalRuleBadge /> {t('taxIdTaxDetail.itsPaymentDeadlineCalculated')} <Link href="/settings/tax/local-rules" className="text-primary hover:underline">{localRule.id}</Link>.
        </p>
      )}

      {doc.flag && (
        <p className="mb-6 flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{doc.flag && uiText(t, doc.flag)} {t('taxIdTaxDetail.thisDocumentCompletenessNoteJournal')}</span>
        </p>
      )}

      <section aria-label={t('taxIdTaxDetail.statusByPath')} className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
        {[
          [t('taxIdTaxDetail.internalReview'), <ReviewBadge key="r" doc={doc} />, t('taxIdTaxDetail.ourDataHasReviewedNot')],
          [t('taxIdTaxDetail.coretaxDjp'), <DjpBadge key="d" doc={doc} />, doc.coretaxNumber ? t('taxIdTaxDetail.numberCoretaxnumber', { coretaxNumber: doc.coretaxNumber }) : t('taxIdTaxDetail.thereNoInvoiceNumberYet')],
          [t('taxIdTaxDetail.credit'), <CreditBadge key="c" doc={doc} />, doc.kind === 'input_tax_invoice' ? t('taxIdTaxDetail.creditDeadlineCreditdeadline', { creditDeadline: fmt.period('2027-03') }) : t('taxIdTaxDetail.inputFakturOnly')],
          [t('taxIdTaxDetail.filing'), <ReportBadge key="p" doc={doc} />, doc.tracks.reportedPeriod ? t('taxIdTaxDetail.theSptMasaHasFiled') : t('taxIdTaxDetail.notSptMasaYet')],
        ].map(([label, badge, note], i) => (
          <div key={i} className="bg-card p-5">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="mt-2">{badge}</div>
            <div className="mt-2 text-xs text-muted-foreground">{note}</div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <Panel title={t('taxIdTaxDetail.documentData')}>
            <Facts
              items={[
                { label: t('docViews.party'), value: party.name },
                { label: 'NPWP', value: <span className="num">{party.npwp}</span> },
                { label: 'NITKU', value: <span className="num">{party.nitku}</span> },
                { label: t('tax.taxPoint'), value: <span className="num">{fmt.date(doc.taxPointDate)}</span> },
                { label: t('taxInputVat.invoiceDate'), value: doc.taxInvoiceDate ? <span className="num">{fmt.date(doc.taxInvoiceDate)}</span> : t('settingsTax.noneYet') },
                { label: t('taxIdTaxDetail.invoicePeriod'), value: fmt.period(doc.invoicePeriod) },
                { label: doc.taxType === 'PPN' ? t('taxIdTaxDetail.sellingPrice') : t('taxIdTaxDetail.grossIncome'), value: <span className="num">{rp(doc.sellingPrice)}</span> },
                { label: doc.taxType === 'PPN' ? t('salesNew.dpp11Over12') : t('taxIdTaxDetail.withholdingBase'), value: <span className="num">{rp(doc.dpp)}</span> },
                { label: doc.taxType, value: <span className="num font-semibold">{rp(doc.tax)}</span> },
                { label: t('invoiceDetail.relatedJournal'), value: <Link href={`/journal/${doc.entryId}`} className="num text-primary hover:underline">{doc.entryId}</Link> },
              ]}
            />
          </Panel>

          {isOutputTaxInvoice && (
            <Panel
              title={t('taxIdTaxDetail.coretaxXmlPreview')}
              description={t('taxIdTaxDetail.forManualUploadCoretaxExport')}
              action={
                <Button variant="outline" className="h-8" onClick={() => { void navigator.clipboard?.writeText(xmlFor(doc.id)); fakeSave(undefined, t('taxIdTaxDetail.xmlCopiedToTheClipboard')); }}>
                  <Copy /> {t('taxIdTaxDetail.copyXml')} </Button>
              }
              flush
            >
              <pre className="overflow-x-auto bg-muted/50 px-5 py-4 font-mono text-xs leading-relaxed" tabIndex={0} aria-label={t('taxIdTaxDetail.xmlContents')}>{xmlFor(doc.id)}</pre>
            </Panel>
          )}

          <Panel title={t('taxIdTaxDetail.statusHistory')} description={t('taxIdTaxDetail.eachStepAddedNewRecord')}>
            <ol className="relative space-y-5 border-l pl-5">
              {doc.events.map((e, i) => (
                <li key={i} className="relative">
                  <span className="absolute top-1.5 -left-[24.5px] size-2 rounded-full bg-primary ring-4 ring-card" aria-hidden />
                  <div className="text-sm">
                    <span className="font-medium">{e.label}</span>
                    <span className="text-muted-foreground"> {t('taxIdTaxDetail.onThePath')} {TRACK_LABEL[e.track]}{t('taxIdTaxDetail.byCommaPrefix')} {actorById(e.by).name}</span>
                  </div>
                  <div className="num text-xs text-muted-foreground">{fmt.dateTime(e.at)}</div>
                  {e.note && <p className="mt-1 text-sm text-muted-foreground">{e.note}</p>}
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <aside>
          <Panel title={t('taxIdTaxDetail.recordTheStatusFromCoretax')}>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                fakeSave(`/tax/${doc.id}`, t('taxIdTaxDetail.theStatusWillAddedDocument'));
              }}
            >
              <Field label={t('taxIdTaxDetail.newStatus')} htmlFor="status">
                <Choice id="status" value={event} onChange={setEvent} options={EVENT_OPTIONS} />
              </Field>
              <Field label={t('taxIdTaxDetail.invoiceNumberFromCoretax')} htmlFor="number" hint={t('taxIdTaxDetail.copyCoretaxAequitasDoesNot')}>
                <Input id="number" placeholder="04002600000000" className="num h-9 bg-card" />
              </Field>
              <Field label={t('taxIdTaxDetail.dateInCoretax')} htmlFor="djp-date">
                <Input id="djp-date" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" />
              </Field>
              <GuardedButton type="submit" allowed={can('tax')}>{t('taxIdTaxDetail.recordTheStatus')}</GuardedButton>
            </form>
          </Panel>
        </aside>
      </div>
    </>
  );
}
