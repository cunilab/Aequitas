'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { LiveOrDemo } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { Facts, Field, GuardedButton, PageHeader, Panel, Pill } from '@/components/kit';
import { actorById, DEMO_NOW, pkpHistory } from '@/lib/demo-data';
import { localStateLabel, roleLabel, uiText } from '@/i18n/labels';
import { useStore } from '@/lib/demo-store';
import { currentVersion, reconciliationItems, ruleFamilies } from '@/lib/tax-rules';
import { PhaseLabel } from '@/components/rule-views';
import { date, dateTime, period as formatPeriod } from '@/lib/format';
import { SettingsNav } from '../nav';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const applied = ruleFamilies.filter((f) => f.example).map((f) => ({ f, v: currentVersion(f) }));

export default function TaxSettingsPage() {
  return <LiveOrDemo demo={<DemoTaxSettings />} live={() => <LiveTaxSettings />} />;
}

function LiveTaxSettings() {
  const t = useTranslations('settingsTax');
  return (
    <>
      <PageHeader title={t('settings')} />
      <SettingsNav />
      <Panel title={t('pkpStatusHistory')}>
        <p className="text-sm text-muted-foreground">{t('liveUnavailable')}</p>
      </Panel>
    </>
  );
}

function DemoTaxSettings() {
  const t = useTranslations();
  const fmt = useFormat();

  const { can, fakeSave, company, role } = useDemo();
  const allowed = can('settings');
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<string | null>('non_pkp');
  const [period, setPeriod] = useState('2027-01');
  const [ref, setRef] = useState('');
  const [tried, setTried] = useState(false);
  const history = company.pkp.status === 'pkp' ? pkpHistory : pkpHistory.slice(0, 1);
  const refMissing = ref.trim().length < 5;
  const localState = useStore().localRule;

  return (
    <>
      <PageHeader title={t('settingsTax.settings')} description={t('settingsTax.pkpStatusTaxRulesTake')} />
      <SettingsNav />
      {!allowed.ok && <p className="mb-6 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">{t('settingsTax.youAreViewingAs')} {roleLabel(t, role)}{t('settingsTax.adminOnlyPkpSuffix')}</p>}
      <div className="space-y-6">
        <Panel title={t('settingsTax.pkpStatusHistory')} description={t('settingsTax.filledRegistrationLetterSppkpThere')} action={<GuardedButton variant="outline" className="h-8" allowed={allowed} onClick={() => { setTried(false); setRef(''); setOpen(true); }}>{t('settingsTax.recordAStatusChange')}</GuardedButton>} flush>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">{t('settingsTax.status')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTax.effectiveFromThePeriod')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTax.basis')}</th>
                  <th scope="col" className="py-2.5 pr-5 font-medium">{t('settingsTax.recorded')}</th>
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((h, i) => (
                  <tr key={h.from} className="border-b last:border-b-0">
                    <td className="py-2.5 pl-5">{h.status === 'pkp' ? <Pill tone="accent">PKP</Pill> : <Pill tone="muted">{t('settingsTax.notPkp')}</Pill>} {i === 0 && <span className="ml-1 text-xs text-muted-foreground">{t('settingsTax.inEffect')}</span>}</td>
                    <td className="px-3">{fmt.period(h.from)}{h.to && i > 0 ? ` sampai ${fmt.period(h.to)}` : ''}</td>
                    <td className="num px-3">{h.ref}</td>
                    <td className="px-3 pr-5 text-muted-foreground">{actorById(h.by).name}, <span className="num">{fmt.dateTime(h.at)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={t('settingsTax.pkpDate')} description={t('settingsTax.twoDatesStoredSeparatelyRegistration')}>
          <Facts
            items={[
              { label: t('settingsTax.pkpRegistrationDateSppkp'), value: company.pkp.since ? <span className="num">{fmt.date(company.pkp.since)}</span> : t('onboarding.notPkpYet') },
              { label: t('settingsTax.firstPeriodMustCollectPpn'), value: company.pkp.since ? fmt.period(company.pkp.since.slice(0, 7)) : t('settingsTax.noneYet') },
              { label: t('onboarding.sppkpNumber'), value: company.pkp.sppkp ? <span className="num">{company.pkp.sppkp}</span> : '—' },
            ]}
          />
        </Panel>

        <Panel
          title={t('settingsTax.ruleInEffect')}
          description={t('settingsTax.fromAequitasTaxRuleLibrary', { asOfDate: fmt.date(DEMO_NOW) })}
          flush
        >
          {company.pkp.status !== 'pkp' && <p className="border-b px-5 py-3 text-sm text-muted-foreground">{company.name} {t('settingsTax.isNotPkpPpnRules')}</p>}
          <ul className="divide-y">
            {applied.map(({ f, v }) => (
              <li key={f.id} className="grid gap-x-6 gap-y-1.5 px-5 py-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
                <div>
                  <p className="text-sm font-medium">{f.name}</p>
                  <p className="text-xs text-muted-foreground">{t('settingsTax.v')}{v.v}{t('settingsTax.effectiveFromPrefix')} <span className="num">{v.from ? fmt.date(v.from) : t('settingsTax.beforeHistoryIsLoaded')}</span></p>
                  <div className="mt-1.5"><PhaseLabel phase={f.phase} /></div>
                </div>
                <div className="min-w-0 space-y-1 text-sm">
                  <p>{v.summary}. <span className="text-muted-foreground">{t('settingsTax.source')}</span> <a href={v.source.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{v.source.label}</a></p>
                  <p className="text-muted-foreground"><span className="text-foreground">{t('settingsTax.example')}</span> {f.example}</p>
                  {f.next && <p className="text-primary">{t('settingsTax.scheduled')} <span className="num">{fmt.date(f.next.from)}</span>: {uiText(t, f.next.summary)}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title={t('settingsTax.emergencyRulesAndReconciliation')}>
          <ul className="grid gap-4 sm:grid-cols-2">
            <li>
              <Link href="/settings/tax/local-rules" className="font-medium text-primary hover:underline">{t('settingsTax.companyEmergencyRule')}</Link>
              <p className="text-sm text-muted-foreground">{t('settingsTax.anEmergencyVersionNewRegulation')} {company.hasData && <>{t('settingsTax.currently')} {localStateLabel(t, localState)}.</>}</p>
            </li>
            <li>
              <Link href="/settings/tax/reconciliation" className="font-medium text-primary hover:underline">{t('settingsTax.needsReconciliation')}</Link>
              <p className="text-sm text-muted-foreground">{t('settingsTax.theDifferenceAfterOfficialRule')} {company.hasData && localState === 'superseded' ? t('settingsTax.countRecordsWaitingCloser', { count: reconciliationItems.length }) : t('settingsTax.nothingIsWaiting')}</p>
            </li>
          </ul>
        </Panel>

        <Panel title={t('settingsTax.permissionToKeepTheBooks')}>
          <p className="text-sm">{t('settingsTax.thereNoSpecialPermissionBooks')}</p>
        </Panel>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settingsTax.recordAPkpStatusChange')}</DialogTitle>
            <DialogDescription>{t('settingsTax.theOldStatusStaysStored')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label={t('settingsTax.newStatus')} htmlFor="new-status"><Choice id="new-status" value={status} onChange={setStatus} options={[{ value: 'pkp', label: 'PKP' }, { value: 'non_pkp', label: t('settingsTax.notPkpRevoked') }]} /></Field>
            <Field label={t('settingsTax.effectiveFromThePeriod')} htmlFor="period"><Input id="period" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="num h-9 bg-card" /></Field>
            <Field label={t('settingsTax.letterNumberSppkpOrRevocation')} htmlFor="ref">
              <Input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} aria-invalid={tried && refMissing ? true : undefined} className="num h-9 bg-card" />
              {tried && refMissing && <p className="text-xs text-destructive">{t('settingsTax.theLetterNumberRequiredRecorded')}</p>}
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t('settingsTax.cancel')}</Button>
            <Button onClick={() => { setTried(true); if (refMissing) return; setOpen(false); fakeSave(undefined, t('settingsTax.thePkpStatusChangeWill')); }}>{t('settingsTax.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
