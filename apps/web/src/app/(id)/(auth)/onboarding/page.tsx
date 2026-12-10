'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { AlertCircle, Check, CheckCircle2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Choice } from '@/components/choice';
import { Field, Notice, Pill } from '@/components/kit';
import { accounts } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

const parse = (s: string) => Number(s.replace(/\D/g, '')) || 0;
const digits = (s: string) => s.replace(/\D/g, '');

function Radio({ name, checked, onChange, title, children, disabled, badge }: { name: string; checked: boolean; onChange: () => void; title: string; children?: ReactNode; disabled?: boolean; badge?: ReactNode }) {
  return (
    <label className={cn('flex items-start gap-3 rounded-md border bg-card p-4', checked && 'border-primary/50 bg-accent/60', disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer')}>
      <input type="radio" name={name} checked={checked} onChange={onChange} disabled={disabled} className="mt-1 accent-[var(--primary)]" />
      <span>
        <span className="flex items-center gap-2 text-sm font-medium">{title}{badge}</span>
        {children && <span className="block text-sm text-muted-foreground">{children}</span>}
      </span>
    </label>
  );
}

export default function CompanySetupPage() {
  const t = useTranslations();
const TEMPLATES = [
  { id: 'trading', label: t('onboarding.generalTradeAndServices'), count: accounts.length, desc: t('onboarding.tradingTemplate') },
  { id: 'services', label: t('onboarding.services'), count: accounts.filter((a) => a.code !== '1-1030').length, desc: t('onboarding.servicesTemplate') },
  { id: 'empty', label: t('onboarding.startEmpty'), count: 0, desc: t('onboarding.emptyTemplate') },
];
const MONTHS = [
  t('onboarding.monthJanuary'), t('onboarding.monthFebruary'), t('onboarding.monthMarch'), t('onboarding.monthApril'),
  t('onboarding.monthMay'), t('onboarding.monthJune'), t('onboarding.monthJuly'), t('onboarding.monthAugust'),
  t('onboarding.monthSeptember'), t('onboarding.monthOctober'), t('onboarding.monthNovember'), t('appShell.december'),
].map((m) => ({ value: m, label: m }));
const FORMS = [
  { value: 'pt', label: t('settings.limitedLiabilityCompanyPt') },
  { value: 'cv', label: t('settings.limitedPartnershipCv') },
  { value: 'firma', label: t('onboarding.firmFirma') },
  { value: 'perorangan', label: t('onboarding.singleShareholderCompany') },
  { value: 'koperasi', label: t('onboarding.cooperative') },
  { value: 'op', label: t('onboarding.individual') },
];
const STEPS = [t('onboarding.stepProfile'), t('onboarding.pkpStatus'), t('companies.framework'), t('onboarding.financialYear'), t('onboarding.chartOfAccounts'), t('onboarding.openingBalances')];

  const router = useRouter();
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [p, setP] = useState({ name: 'PT Nusantara Solusi Persada', form: 'pt' as string | null, npwp: '0123 4567 8901 2345', nitku: '', address: '' });
  const [pkp, setPkp] = useState<'pkp' | 'non' | null>(null);
  const [pkpPeriod, setPkpPeriod] = useState('2026-12');
  const [sppkp, setSppkp] = useState('');
  const [eligible, setEligible] = useState(false);
  const [fyStart, setFyStart] = useState<string | null>(t('onboarding.monthJanuary'));
  const [startPeriod, setStartPeriod] = useState('2026-12');
  const [template, setTemplate] = useState('trading');
  const [opening, setOpening] = useState<Record<string, { d: number; c: number }>>({ '1-1010': { d: 20_000_000, c: 0 }, '3-1010': { d: 0, c: 20_000_000 } });

  const debit = Object.values(opening).reduce((s, v) => s + v.d, 0);
  const credit = Object.values(opening).reduce((s, v) => s + v.c, 0);
  const problems: (string | null)[] = [
    !p.name.trim() ? t('onboarding.companyNameRequired') : digits(p.npwp).length !== 16 ? t('onboarding.npwpMust16DigitsHas', { digitCount: digits(p.npwp).length }) : null,
    !pkp ? t('onboarding.choosePkpStatus') : pkp === 'pkp' && sppkp.trim().length < 5 ? t('onboarding.enterSppkpNumber') : null,
    !eligible ? t('onboarding.confirmSakEmkm') : null,
    !fyStart ? t('onboarding.chooseFiscalMonth') : null,
    null,
    debit !== credit ? t('onboarding.theOpeningBalancesDoNot', { difference: rp(Math.abs(debit - credit)) }) : null,
  ];
  const problem = problems[step];
  const last = step === STEPS.length - 1;

  const next = () => {
    setTried(true);
    if (problem) return;
    setTried(false);
    if (!last) return setStep(step + 1);
    toast(t('periodClose.prototypeNothingIsSaved'), { description: t('onboarding.theBookkeepingSetupWillSaved') });
    router.push('/dashboard');
  };

  return (
    <div className="w-full max-w-3xl">
      <p className="text-sm text-muted-foreground">{t('onboarding.step')} {step + 1} {t('onboarding.from')} {STEPS.length}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t('onboarding.setUpTheBooks')}</h1>
      <p className="mt-1.5 max-w-[70ch] text-sm text-muted-foreground">{t('onboarding.theAequitasTeamHasAlready')}</p>
      <ol className="mt-6 flex flex-wrap gap-x-1 gap-y-2" aria-label={t('onboarding.setupStep')}>
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => i < step && setStep(i)}
              disabled={i > step}
              aria-current={i === step ? 'step' : undefined}
              className={cn('flex items-center gap-2 rounded-md px-2 py-1 text-sm', i === step ? 'bg-accent font-medium text-accent-foreground' : i < step ? 'text-foreground hover:bg-muted' : 'text-muted-foreground')}
            >
              <span className={cn('num grid size-5 place-items-center rounded-full border text-[11px]', i < step && 'border-primary bg-primary text-primary-foreground', i === step && 'border-primary text-primary')}>
                {i < step ? <Check className="size-3" aria-hidden /> : i + 1}
              </span>
              {s}
            </button>
            {i < STEPS.length - 1 && <span className="text-muted-foreground/50" aria-hidden>›</span>}
          </li>
        ))}
      </ol>

      <form noValidate className="mt-6 rounded-lg border bg-card" onSubmit={(e) => { e.preventDefault(); next(); }}>
        <div className="space-y-5 p-5 sm:p-6">
          {step === 0 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.companyProfile')}</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t('onboarding.nameAsOnTheDeed')} htmlFor="name" className="sm:col-span-2"><Input id="name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className="h-9 bg-card" /></Field>
                <Field label={t('onboarding.legalForm')} htmlFor="legal-form"><Choice id="legal-form" value={p.form} onChange={(v) => setP({ ...p, form: v })} options={FORMS} /></Field>
                <Field label={t('onboarding.corporateNpwp16Digits')} htmlFor="npwp"><Input id="npwp" inputMode="numeric" value={p.npwp} onChange={(e) => setP({ ...p, npwp: e.target.value })} aria-invalid={tried && problem?.includes('NPWP') ? true : undefined} className="num h-9 bg-card" /></Field>
                <Field label={t('onboarding.headOfficeNitku')} htmlFor="nitku" hint={t('onboarding.storedExactlyAsTyped')}><Input id="nitku" value={p.nitku} onChange={(e) => setP({ ...p, nitku: e.target.value })} className="num h-9 bg-card" /></Field>
                <Field label={t('onboarding.addressOnTheNpwp')} htmlFor="address" className="sm:col-span-2"><Textarea id="address" rows={2} value={p.address} onChange={(e) => setP({ ...p, address: e.target.value })} className="bg-card" /></Field>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.pkpStatus')}</h2>
              <p className="text-sm text-muted-foreground">{t('onboarding.filledPkpRegistrationLetterSppkp')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Radio name="pkp" checked={pkp === 'pkp'} onChange={() => setPkp('pkp')} title={t('onboarding.alreadyPkp')}>{t('onboarding.chargesPpnRegistrationPeriod')}</Radio>
                <Radio name="pkp" checked={pkp === 'non'} onChange={() => setPkp('non')} title={t('onboarding.notPkpYet')}>{t('onboarding.doesNotChargePpnCan')}</Radio>
              </div>
              {pkp === 'pkp' && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label={t('onboarding.effectiveFromThePeriod')} htmlFor="vat-registration-period"><Input id="vat-registration-period" type="month" value={pkpPeriod} onChange={(e) => setPkpPeriod(e.target.value)} className="num h-9 bg-card" /></Field>
                  <Field label={t('onboarding.sppkpNumber')} htmlFor="sppkp"><Input id="sppkp" value={sppkp} onChange={(e) => setSppkp(e.target.value)} placeholder="S-0000/PKP/WPJ.00/KP.0000/2026" aria-invalid={tried && problem?.includes('SPPKP') ? true : undefined} className="num h-9 bg-card" /></Field>
                </div>
              )}
            </>
          )}
          {step === 2 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.reportingFramework')}</h2>
              <div className="space-y-3">
                <Radio name="fw" checked onChange={() => {}} title={t('onboarding.sakEmkm')}>{t('onboarding.financialPositionIncomeStatementNotes')}</Radio>
                <Radio name="fw" checked={false} onChange={() => {}} disabled title={t('onboarding.sakEp')} badge={<Pill tone="muted">{t('onboarding.comingSoon')}</Pill>}>{t('onboarding.notAvailableYet')}</Radio>
              </div>
              <Notice tone="info">
                {t('onboarding.sakEmkmEntitiesMeetMicro')} </Notice>
              <label htmlFor="eligible" className="flex items-start gap-3 text-sm">
                <Checkbox id="eligible" checked={eligible} onCheckedChange={(c) => setEligible(!!c)} className="mt-0.5" />
                {t('onboarding.theCompanyHasMetSak')} </label>
            </>
          )}
          {step === 3 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.financialYear')}</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t('onboarding.startOfTheFinancialYear')} htmlFor="fy" hint={t('onboarding.profitBeforeMonthGoesRetained')}><Choice id="fy" value={fyStart} onChange={setFyStart} options={MONTHS} /></Field>
                <Field label={t('onboarding.startTheBooksInAequitas')} htmlFor="start"><Input id="start" type="month" value={startPeriod} onChange={(e) => setStartPeriod(e.target.value)} className="num h-9 bg-card" /></Field>
              </div>
              <p className="text-sm text-muted-foreground">{t('onboarding.theBooksKeptRupiahIndonesian')}</p>
            </>
          )}
          {step === 4 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.chartOfAccounts')}</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {TEMPLATES.map((item) => (
                  <Radio key={item.id} name="tpl" checked={template === item.id} onChange={() => setTemplate(item.id)} title={item.label} badge={<span className="num text-xs text-muted-foreground">{item.count} {t('onboarding.account')}</span>}>{item.desc}</Radio>
                ))}
              </div>
              {template !== 'empty' && (
                <div className="max-h-64 overflow-y-auto rounded-md border">
                  <table className="w-full text-sm">
                    <tbody>
                      {accounts.filter((a) => template === 'trading' || a.code !== '1-1030').map((a) => (
                        <tr key={a.code} className="border-b last:border-b-0">
                          <td className="num w-24 py-2 pl-4 text-muted-foreground">{a.code}</td>
                          <td className="py-2">{a.name}</td>
                          <td className="py-2 pr-4 text-right text-xs text-muted-foreground">{a.group}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-sm text-muted-foreground">{t('onboarding.accountsCanAddedDeactivatedLater')}</p>
            </>
          )}
          {step === 5 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.openingBalances')}</h2>
              <p className="text-sm text-muted-foreground">{t('onboarding.balancesStartBooksStoredOpening')}</p>
              <Tabs defaultValue="manual" className="gap-4">
                <TabsList className="h-9">
                  <TabsTrigger value="manual" className="px-3">{t('onboarding.enterManually')}</TabsTrigger>
                  <TabsTrigger value="csv" className="px-3">{t('onboarding.uploadCsv')}</TabsTrigger>
                </TabsList>
                <TabsContent value="manual" className="min-w-0">
                  <div className="relative max-h-80 overflow-auto rounded-md border">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead className="sticky top-0 bg-card">
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th scope="col" className="py-2 pl-4 font-medium">{t('onboarding.accountColumn')}</th>
                          <th scope="col" className="w-40 px-2 py-2 text-right font-medium">{t('onboarding.debitRp')}</th>
                          <th scope="col" className="w-40 py-2 pr-4 text-right font-medium">{t('onboarding.creditRp')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {accounts.filter((a) => a.active && ['asset', 'liability', 'equity'].includes(a.kind)).map((a) => (
                          <tr key={a.code} className="border-b last:border-b-0">
                            <td className="py-1.5 pl-4"><span className="num mr-2 text-muted-foreground">{a.code}</span>{a.name}</td>
                            {(['d', 'c'] as const).map((side) => (
                              <td key={side} className={side === 'd' ? 'px-2 py-1.5' : 'py-1.5 pr-4'}>
                                <Input
                                  aria-label={`${side === 'd' ? t('onboarding.debit') : t('onboarding.credit')} ${a.name}`}
                                  inputMode="numeric"
                                  value={opening[a.code]?.[side] ? num(opening[a.code][side]) : ''}
                                  onChange={(e) => setOpening({ ...opening, [a.code]: { ...(opening[a.code] ?? { d: 0, c: 0 }), [side]: parse(e.target.value) } })}
                                  className="num h-8 bg-card text-right"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div role="status" className={cn('mt-3 flex items-center gap-2 rounded-md px-3 py-2 text-sm', debit === credit ? 'bg-accent text-accent-foreground' : tried ? 'bg-danger-soft text-destructive' : 'bg-muted text-muted-foreground')}>
                    {debit === credit ? <CheckCircle2 className="size-4" aria-hidden /> : <AlertCircle className="size-4" aria-hidden />}
                    {t('onboarding.debit')} {rp(debit)}{t('onboarding.creditCommaPrefix')} {rp(credit)}{debit === credit ? t('onboarding.balancedSuffix') : '.'}
                  </div>
                </TabsContent>
                <TabsContent value="csv" className="min-w-0 space-y-3">
                  <div className="flex flex-col items-center rounded-md border border-dashed bg-background px-6 py-10 text-center">
                    <Upload className="size-5 text-muted-foreground" aria-hidden />
                    <p className="mt-2 text-sm font-medium">{t('onboarding.dropCsvHereChooseFile')}</p>
                    <p className="text-xs text-muted-foreground">{t('onboarding.columnsAccountCodeDebitCredit')}</p>
                    <Button type="button" variant="outline" className="mt-4 h-8" onClick={() => toast(t('periodClose.prototypeNothingIsSaved'), { description: t('onboarding.theCsvTemplateWillDownload') })}>{t('onboarding.downloadTheTemplate')}</Button>
                  </div>
                  <Notice tone="danger" icon={AlertCircle}>{t('onboarding.errorExampleLine4Uses')}</Notice>
                </TabsContent>
              </Tabs>
            </>
          )}
          {tried && problem && <Notice tone="danger" icon={AlertCircle}>{problem}</Notice>}
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-5 py-4 sm:px-6">
          <Button type="button" variant="ghost" className="h-9" onClick={() => (step ? (setTried(false), setStep(step - 1)) : router.push('/companies'))}>
            {step ? t('onboarding.back') : t('onboarding.cancel')}
          </Button>
          <Button type="submit" className="h-9">{last ? t('onboarding.createTheCompany') : t('onboarding.continue')}</Button>
        </div>
      </form>
    </div>
  );
}
