'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, PageHeader, Panel, PhaseBadge } from '@/components/kit';
import { accounts } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { LiveOrDemo } from '@/components/books-kit';
import { LiveJournalForm } from '../draft-form';

const accountOptions = accounts.map((a) => ({ value: a.code, label: `${a.code} ${a.name}${a.active ? '' : ' (nonaktif)'}`, disabled: !a.active }));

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
  const t = useTranslations();

  const { can, fakeSave, periodLocked } = useDemo();
  const [lines, setLines] = useState<Line[]>([
    { account: '5-1030', debit: 50_000, credit: 0 },
    { account: '1-1010', debit: 0, credit: 50_000 },
  ]);
  const [tried, setTried] = useState(false);
  const debit = lines.reduce((s, l) => s + l.debit, 0);
  const credit = lines.reduce((s, l) => s + l.credit, 0);
  const problem =
    lines.some((l) => !l.account) ? t('journalNew.chooseAccountEveryLine')
    : lines.some((l) => (l.debit > 0) === (l.credit > 0)) ? t('journalNew.eachLineMustDebitCredit')
    : debit !== credit ? t('journalNew.debitsCreditsDoNotBalance', { difference: rp(Math.abs(debit - credit)) })
    : null;
  const set = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setTried(true);
    if (!problem) fakeSave('/journal', t('journalNew.theDraftWillWaitReviewer'));
  };

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <p className="text-sm text-muted-foreground">
        {t('journalNew.salesPurchasesPaymentsNotRecorded')} <Link href="/sales/new" className="text-primary hover:underline">{t('journalNew.sales')}</Link>, <Link href="/purchases/new" className="text-primary hover:underline">{t('journalNew.purchases')}</Link> {t('journalNew.or')} <Link href="/payments" className="text-primary hover:underline">{t('journalNew.payments')}</Link> {t('journalNew.soDocumentJournalStayLinked')} </p>
      <Panel title={t('journalNew.entryDetails')}>
        <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
          <Field label={t('journalNew.date')} htmlFor="date" hint={periodLocked ? t('journalNew.thePeriodLockedDraftCan') : t('journalNew.december2026IsOpen')}>
            <Input id="date" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" />
          </Field>
          <Field label={t('journalNew.memo')} htmlFor="memo">
            <Textarea id="memo" defaultValue="Biaya administrasi bank Desember" rows={2} className="bg-card" />
          </Field>
        </div>
      </Panel>

      <Panel title={t('journalNew.journalLines')} description={t('journalNew.atLeastTwoLinesEach')} flush>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">{t('journalNew.account')}</th>
                <th scope="col" className="w-44 px-2 py-2.5 text-right font-medium">{t('journalNew.debitRp')}</th>
                <th scope="col" className="w-44 px-2 py-2.5 text-right font-medium">{t('journalNew.creditRp')}</th>
                <th scope="col" className="w-14 pr-5"><span className="sr-only">{t('journalNew.discard')}</span></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="border-b last:border-b-0">
                  <td className="py-2 pl-5">
                    <Choice aria-label={t('journalNew.accountOnLineLinenumber', { lineNumber: i + 1 })} value={l.account} onChange={(v) => set(i, { account: v })} options={accountOptions} placeholder={t('journalNew.chooseAnAccount')} />
                  </td>
                  <td className="px-2 py-2"><AmountInput label={t('journalNew.debitOnLineLinenumber', { lineNumber: i + 1 })} value={l.debit} onChange={(n) => set(i, { debit: n })} /></td>
                  <td className="px-2 py-2"><AmountInput label={t('journalNew.creditOnLineLinenumber', { lineNumber: i + 1 })} value={l.credit} onChange={(n) => set(i, { credit: n })} /></td>
                  <td className="py-2 pr-5 text-right">
                    <Button type="button" variant="ghost" size="icon" disabled={lines.length <= 2} onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label={t('journalNew.removeLineLinenumberNotSaved', { lineNumber: i + 1 })}>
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
                    <Plus /> {t('journalNew.addALine')} </Button>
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
          {problem ?? t('journalNew.balancedDebitDebittotalEqualsCredit', { debitTotal: rp(debit), creditTotal: rp(credit) })}
        </div>
      </Panel>

      <div className="flex flex-wrap items-start gap-3">
        <GuardedButton type="submit" allowed={can('draft')}>{t('journalNew.saveDraft')}</GuardedButton>
        <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>{t('journalNew.cancel')}</Button>
      </div>
    </form>
  );
}

function PayrollForm() {
  const t = useTranslations();

  const { can, fakeSave } = useDemo();
  const [gross, setGross] = useState(5_000_000);
  const [pph, setPph] = useState(200_000);
  const [withholdingSlip, setWithholdingSlip] = useState('');
  const [tried, setTried] = useState(false);
  const problem = !/^\w{8,}$/.test(withholdingSlip) ? t('journalNew.enterEBupot21Number') : pph > gross ? t('journalNew.pph21CannotExceedGross') : null;

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!problem) fakeSave('/journal', t('journalNew.thePayrollJournalDraftWill'));
      }}
    >
      <Panel title={t('journalNew.payrollAndPph21')} description={t('journalNew.pph21ComesEBupot')}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('journalNew.payrollPaymentDate')} htmlFor="payroll-date"><Input id="payroll-date" type="date" defaultValue="2026-12-25" className="num h-9 bg-card" /></Field>
          <Field label={t('journalNew.eBupot21Number')} htmlFor="withholding-slip-pph21">
            <Input id="withholding-slip-pph21" value={withholdingSlip} onChange={(e) => setWithholdingSlip(e.target.value)} placeholder="2612A0000031" aria-invalid={tried && problem?.includes('e-Bupot') ? true : undefined} className="num h-9 bg-card" />
          </Field>
          <Field label={t('journalNew.grossPayRp')} htmlFor="gross"><AmountInput label={t('journalNew.grossPay')} value={gross} onChange={setGross} /></Field>
          <Field label={t('journalNew.pph21PerEBupot')} htmlFor="pph21"><AmountInput label={t('journalNew.pph21')} value={pph} onChange={setPph} /></Field>
        </div>
        {tried && problem && <p className="mt-4 flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{problem}</p>}
      </Panel>
      <Panel title={t('journalNew.journalThatWillBeCreated')} flush>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2.5 pl-5 font-medium">{t('journalNew.account')}</th>
              <th scope="col" className="w-44 px-3 py-2.5 text-right font-medium">{t('journalNew.debitRp')}</th>
              <th scope="col" className="w-44 py-2.5 pr-5 text-right font-medium">{t('journalNew.creditRp')}</th>
            </tr>
          </thead>
          <tbody className="[&_td]:py-2.5">
            <tr className="border-b"><td className="pl-5"><span className="num mr-2 text-muted-foreground">5-1020</span>{t('journalNew.payrollExpense')}</td><td className="num px-3 text-right">{num(gross)}</td><td className="pr-5" /></tr>
            <tr className="border-b"><td className="pl-10"><span className="num mr-2 text-muted-foreground">2-1030</span>{t('journalNew.pph21Payable')}</td><td /><td className="num pr-5 text-right">{num(pph)}</td></tr>
            <tr><td className="pl-10"><span className="num mr-2 text-muted-foreground">1-1010</span>{t('journalNew.cashNetPay')}</td><td /><td className="num pr-5 text-right">{num(Math.max(gross - pph, 0))}</td></tr>
          </tbody>
        </table>
        <p className="border-t px-5 py-3 text-xs text-muted-foreground">{t('journalNew.netPay')} {rp(Math.max(gross - pph, 0))} {t('journalNew.addPph21')} {rp(pph)} {t('journalNew.equalsGrossPay')} {rp(gross)}.</p>
      </Panel>
      <div className="flex flex-wrap items-start gap-3">
        <GuardedButton type="submit" allowed={can('draft')}>{t('journalNew.saveDraft')}</GuardedButton>
        <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>{t('journalNew.cancel')}</Button>
      </div>
    </form>
  );
}

function DemoNewEntry() {
  const t = useTranslations();

  return (
    <>
      <PageHeader title={t('journalNew.newJournal')} description={t('journalNew.theNewDraftSavedDoes')} back={{ href: '/journal', label: t('appShell.navJournal') }} />
      <Tabs defaultValue="manual" className="gap-5">
        <TabsList className="h-9">
          <TabsTrigger value="manual" className="px-3">{t('journalNew.generalJournal')}</TabsTrigger>
          <TabsTrigger value="gaji" className="px-3">{t('journalNew.payrollPph21')} <PhaseBadge phase={2} /></TabsTrigger>
        </TabsList>
        <TabsContent value="manual" className="min-w-0"><ManualForm /></TabsContent>
        <TabsContent value="gaji" className="min-w-0"><PayrollForm /></TabsContent>
      </Tabs>
    </>
  );
}

export default function NewEntryPage() {
  return <LiveOrDemo demo={<DemoNewEntry />} live={(companyId) => <LiveJournalForm companyId={companyId} />} />;
}
