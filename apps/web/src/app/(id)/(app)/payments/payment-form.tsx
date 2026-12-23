'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { invoiceStatus } from '@/components/doc-views';
import { Field, GuardedButton, Notice, PageHeader, Panel } from '@/components/kit';
import { invoices, parties, settledOf, taxRules } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const parse = (s: string) => Number(s.replace(/\D/g, '')) || 0;

export function PaymentForm({ direction }: { direction: 'in' | 'out' }) {
  const t = useTranslations();
  const fmt = useFormat();

  const { can, fakeSave } = useDemo();
  const inbound = direction === 'in';
  const kind = inbound ? 'sales' : 'purchases';
  const partyOptions = parties
    .filter((p) => (inbound ? p.kind === 'customer' : p.kind === 'supplier') || p.kind === 'both')
    .map((p) => ({ value: p.id, label: p.name }));
  const [party, setParty] = useState<string | null>(inbound ? 'cahaya' : 'sumber');
  const open = invoices.filter((i) => i.kind === kind && i.partyId === party && ['posted', 'partial'].includes(invoiceStatus(i)));
  const [alloc, setAlloc] = useState<Record<string, number>>(inbound ? { 'INV-2026-0001': 13_320_000 } : { 'BILL-2026-0001': 6_660_000 });
  const [cash, setCash] = useState(inbound ? 13_080_000 : 6_660_000);
  const [withholds, setWithholds] = useState(inbound);
  const [withheld, setWithheld] = useState(inbound ? 240_000 : 0);
  const [rule, setRule] = useState<string | null>('none');
  const [withholdingSlip, setWithholdingSlip] = useState(inbound ? '2612B0000874' : '');
  const [tried, setTried] = useState(false);

  // Outbound: withholding exists only through a loaded rule (prd 9.5); inbound: the amount comes from the customer's slip.
  const ruleRow = taxRules.find((r) => r.id === rule);
  const outWithheld = !inbound && rule === 'pph23-jasa-lain' ? Math.floor(open.reduce((s, i) => s + (alloc[i.id] ? i.subtotal : 0), 0) * 2 / 100) : 0;
  const tax = inbound ? (withholds ? withheld : 0) : outWithheld;
  const allocated = open.reduce((s, i) => s + (alloc[i.id] ?? 0), 0);
  const settled = cash + tax;
  const over = open.find((i) => (alloc[i.id] ?? 0) > i.total - settledOf(i.id));

  const problem = !party ? 'Pilih pihak.'
    : allocated === 0 ? t('paymentsPaymentForm.allocatePaymentLeastOneDocument')
    : over ? t('paymentsPaymentForm.theAllocationInvoiceidExceedsOpen', { invoiceId: over.id, remainingAmount: rp(over.total - settledOf(over.id)) })
    : settled !== allocated ? t('paymentsPaymentForm.kasCashamountTaxWithheldTaxamount', { cashAmount: rp(cash), taxAmount: rp(tax), settledAmount: rp(settled), allocatedAmount: rp(allocated) })
    : inbound && withholds && !/^\w{8,}$/.test(withholdingSlip) ? t('paymentsPaymentForm.enterWithholdingSlipNumberCustomer')
    : null;

  return (
    <>
      <PageHeader
        back={{ href: '/payments', label: t('paymentsPaymentForm.payments') }}
        phase={inbound ? undefined : 2}
        title={inbound ? t('paymentsPaymentForm.receivePayment') : t('paymentsPaymentForm.paySupplier')}
        description={inbound ? t('paymentsPaymentForm.aCustomerPaymentReducesReceivable') : t('paymentsPaymentForm.aPaymentSupplierReducesPayable')}
      />
      <form
        noValidate
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!problem) fakeSave('/payments', t('paymentsPaymentForm.thePaymentDraftWillWait'));
        }}
      >
        <Panel title={t('paymentsPaymentForm.payments')}>
          <div className="grid gap-5 sm:grid-cols-3">
            <Field label={inbound ? t('paymentsPaymentForm.customer') : t('paymentsPaymentForm.supplier')} htmlFor="party">
              <Choice id="party" value={party} onChange={setParty} options={partyOptions} placeholder={t('paymentsPaymentForm.chooseAParty')} />
            </Field>
            <Field label={t('paymentsPaymentForm.date')} htmlFor="date"><Input id="date" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" /></Field>
            <Field label={t('paymentsPaymentForm.cashAccount')} htmlFor="cash"><Choice id="cash" value="1-1010" onChange={() => {}} options={[{ value: '1-1010', label: t('paymentsPaymentForm.cashAccountOption') }]} /></Field>
            <Field label={inbound ? t('paymentsPaymentForm.cashReceivedRp') : t('paymentsPaymentForm.cashPaidRp')} htmlFor="amount">
              <Input id="amount" inputMode="numeric" value={cash ? num(cash) : ''} onChange={(e) => setCash(parse(e.target.value))} className="num h-9 bg-card text-right" />
            </Field>
          </div>
        </Panel>

        <Panel title={inbound ? t('paymentsPaymentForm.settledInvoices') : t('paymentsPaymentForm.billsPaid')} flush>
          {open.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted-foreground">{t('paymentsPaymentForm.none')} {inbound ? 'faktur' : 'tagihan'} {t('paymentsPaymentForm.openForThisParty')}</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[600px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2.5 pl-5 font-medium">{t('paymentsPaymentForm.document')}</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">{t('paymentsPaymentForm.due')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('paymentsPaymentForm.remainingRp')}</th>
                    <th scope="col" className="w-48 py-2.5 pr-5 text-right font-medium">{t('paymentsPaymentForm.allocatedRp')}</th>
                  </tr>
                </thead>
                <tbody>
                  {open.map((i) => (
                    <tr key={i.id} className="border-b last:border-b-0">
                      <td className="py-2 pl-5"><Link prefetch={false} href={`/${kind}/${i.id}`} className="num font-medium hover:underline">{i.id}</Link><span className="block text-xs text-muted-foreground">{i.description}</span></td>
                      <td className="num px-3 text-muted-foreground">{fmt.date(i.dueDate)}</td>
                      <td className="num px-3 text-right">{num(i.total - settledOf(i.id))}</td>
                      <td className="py-2 pr-5">
                        <Input aria-label={t('paymentsPaymentForm.allocationToInvoiceid', { invoiceId: i.id })} inputMode="numeric" value={alloc[i.id] ? num(alloc[i.id]) : ''} onChange={(e) => setAlloc({ ...alloc, [i.id]: parse(e.target.value) })} className="num h-9 bg-card text-right" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title={t('paymentsPaymentForm.taxWithholding')} description={inbound ? t('paymentsPaymentForm.fillCustomerWithholdsPphGives') : t('paymentsPaymentForm.taxWithheldOnlyRuleHas')}>
          {inbound ? (
            <div className="space-y-5">
              <label className="flex items-center gap-3 text-sm">
                <Switch checked={withholds} onCheckedChange={(v) => setWithholds(!!v)} />
                {t('paymentsPaymentForm.customerWithholdsPph23')} </label>
              {withholds && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label={t('paymentsPaymentForm.withholdingSlipNumberFromCoretax')} htmlFor="withholding-slip"><Input id="withholding-slip" value={withholdingSlip} onChange={(e) => setWithholdingSlip(e.target.value)} className="num h-9 bg-card" /></Field>
                  <Field label={t('paymentsPaymentForm.pph23WithheldRp')} htmlFor="income-tax" hint={t('paymentsPaymentForm.theFigureWithholdingSlipRecorded')}>
                    <Input id="income-tax" inputMode="numeric" value={withheld ? num(withheld) : ''} onChange={(e) => setWithheld(parse(e.target.value))} className="num h-9 bg-card text-right" />
                  </Field>
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t('paymentsPaymentForm.withholdingRule')} htmlFor="rule" hint={ruleRow?.loaded ? t('paymentsPaymentForm.sourceSourceEffectiveFromEffectivedate', { source: ruleRow.source, effectiveDate: fmt.date(ruleRow.from) }) : t('paymentsPaymentForm.withoutLoadedRuleNoTax')}>
                <Choice
                  id="rule"
                  value={rule}
                  onChange={setRule}
                  options={[
                    { value: 'none', label: t('paymentsPaymentForm.notWithheld') },
                    { value: 'pph23-jasa-lain', label: t('paymentsPaymentForm.pph23OtherServices') },
                    { value: 'pph4-2', label: t('paymentsPaymentForm.pph42RuleNot'), disabled: true },
                  ]}
                />
              </Field>
              <div className="text-sm">
                <div className="text-muted-foreground">{t('paymentsPaymentForm.pphWithheld')}</div>
                <div className="num mt-1 text-lg font-semibold">{rp(outWithheld)}</div>
                {outWithheld > 0 && <p className="text-xs text-muted-foreground">{t('paymentsPaymentForm.reduceCashPaidAmountWithholding')}</p>}
              </div>
            </div>
          )}
        </Panel>

        <section aria-label={t('paymentsPaymentForm.settlementSummary')} className="rounded-lg border bg-card">
          <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-t-lg bg-border sm:grid-cols-4">
            {[
              [t('paymentsPaymentForm.kas'), cash],
              [t('paymentsPaymentForm.taxWithheld'), tax],
              [t('paymentsPaymentForm.settled'), settled],
              [t('paymentsPaymentForm.allocated'), allocated],
            ].map(([l, v]) => (
              <div key={l as string} className="bg-card px-5 py-4">
                <dt className="text-xs text-muted-foreground">{l}</dt>
                <dd className="num mt-0.5 font-semibold">{rp(v as number)}</dd>
              </div>
            ))}
          </dl>
          <div role="status" className={cn('flex items-center gap-2 border-t px-5 py-3 text-sm', !problem ? 'bg-accent text-accent-foreground' : tried ? 'bg-danger-soft text-destructive' : 'text-muted-foreground')}>
            {problem ? <AlertCircle className="size-4 shrink-0" aria-hidden /> : <CheckCircle2 className="size-4 shrink-0" aria-hidden />}
            {problem ?? t('paymentsPaymentForm.balancedJournalJournalpreview', { journalPreview: inbound ? t('paymentsPaymentForm.debitKasCashamountWithholdingpartCredit', { cashAmount: rp(cash), withholdingPart: tax ? t('paymentsPaymentForm.andPrepaidPph23Taxamount', { taxAmount: rp(tax) }) : '', allocatedAmount: rp(allocated) }) : t('paymentsPaymentForm.debitUtangUsahaAllocatedamountCredit', { allocatedAmount: rp(allocated), cashAmount: rp(cash), withholdingPart: tax ? t('paymentsPaymentForm.andUtangPph23Taxamount', { taxAmount: rp(tax) }) : '' }) })}
          </div>
        </section>

        <Notice tone="info" icon={Info}>{t('paymentsPaymentForm.postingPaymentDoesNotChange')}</Notice>

        <div className="flex flex-wrap items-start gap-3">
          <GuardedButton type="submit" allowed={can('draft')}>{t('paymentsPaymentForm.savePaymentDraft')}</GuardedButton>
          <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>{t('paymentsPaymentForm.cancel')}</Button>
        </div>
      </form>
    </>
  );
}
