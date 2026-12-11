'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { Field, GuardedButton, PageHeader, Panel, Pill } from '@/components/kit';
import { simpleHistory } from '@/lib/demo-data';
import { roleLabel } from '@/i18n/labels';
import { date } from '@/lib/format';
import { CompanyDefaults } from './company-defaults';
import { LedgerSettingsPanel } from './ledger-settings';
import { SettingsNav } from './nav';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

export default function SettingsPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, can, fakeSave, role, live, session } = useDemo();
  const liveCompanyId = live ? session?.company?.id : undefined;
  const allowed = can('settings');
  const [framework] = useState('emkm');

  return (
    <>
      <PageHeader
        title={t('settings.settings')}
        description={t('settings.aSettingsChangeTakesEffect')}
        actions={
          <HistoryButton
            record={`Pengaturan ${company.name}`}
            versions={simpleHistory(
              `settings:${company.id}`,
              { Nama: company.name, NPWP: company.npwp, [t('settings.startOfTheFinancialYear')]: company.fiscalYearStart, Kerangka: t('settings.notChosen'), [t('settings.pkpStatus')]: t('onboarding.notPkpYet') },
              { at: '2026-12-01T08:20', by: 'Andi Pratama', action: 'Dibuat saat penyiapan' },
              [
                { at: '2026-12-01T08:30', by: 'Andi Pratama', action: 'Kerangka ditetapkan', reason: 'Pengaturan awal perusahaan', set: { Kerangka: 'SAK EMKM, berlaku 1 Des 2026' } },
                ...(company.pkp.status === 'pkp' ? [{ at: '2026-12-01T08:34', by: 'Andi Pratama', action: 'Status PKP dicatat', reason: t('settings.perTheSppkpSppkpnumber', { sppkpNumber: company.pkp.sppkp ?? '' }), set: { [t('settings.pkpStatus')]: 'PKP sejak masa Desember 2026' } }] : []),
              ],
            )}
            restore={{ ok: false, reason: 'Pengaturan diubah lewat formulirnya dengan tanggal berlaku, bukan dipulihkan dari riwayat.' }}
            onRestore={(m) => fakeSave(undefined, m)}
          />
        }
      />
      <SettingsNav />
      {!allowed.ok && (
        <p className="mb-6 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
          {t('settings.youAreViewingSettingsAs')} {roleLabel(t, role)}{t('settings.adminOnlySuffix')} </p>
      )}
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          fakeSave('/settings', t('settings.theSettingsChangeWillRecorded'));
        }}
      >
        <Panel title={t('settings.companyIdentity')}>
          <fieldset disabled={!allowed.ok} className="grid gap-5 sm:grid-cols-2">
            <Field label={t('settings.companyName')} htmlFor="name"><Input id="name" defaultValue={company.name} className="h-9 bg-card" /></Field>
            <Field label={t('settings.legalForm')} htmlFor="legal-form"><Input id="legal-form" defaultValue={company.name.startsWith('PT') ? t('settings.limitedLiabilityCompanyPt') : t('settings.limitedPartnershipCv')} className="h-9 bg-card" /></Field>
            <Field label={t('settings.npwp16Digits')} htmlFor="npwp"><Input id="npwp" defaultValue={company.npwp} className="num h-9 bg-card" /></Field>
            <Field label={t('settings.nitku22Digits')} htmlFor="nitku"><Input id="nitku" defaultValue={company.nitku} className="num h-9 bg-card" /></Field>
            <Field label={t('settings.startOfTheFinancialYear')} htmlFor="fiscal-year-start"><Input id="fiscal-year-start" defaultValue={company.fiscalYearStart} className="h-9 bg-card" /></Field>
            <Field label={t('settings.currencyLanguageBooks')} htmlFor="currency" hint={t('settings.setUuKupArticle28')}>
              <Input id="currency" defaultValue={t('settings.rupiahIdrIndonesian')} readOnly className="h-9 bg-muted" />
            </Field>
          </fieldset>
        </Panel>

        <Panel title={t('settings.reportingFramework')}>
          <fieldset disabled={!allowed.ok} className="space-y-3">
            <legend className="sr-only">{t('settings.reportingFramework')}</legend>
            <label className="flex items-start gap-3 rounded-md border border-primary/40 bg-accent/60 p-4">
              <input type="radio" name="framework" value="emkm" checked={framework === 'emkm'} readOnly className="mt-1 accent-[var(--primary)]" />
              <span>
                <span className="block text-sm font-medium">{t('settings.sakEmkm')}</span>
                <span className="block text-sm text-muted-foreground">{t('settings.forMicroSmallMediumEntities')} {fmt.date('2026-12-01')}.</span>
              </span>
            </label>
            <label className="flex cursor-not-allowed items-start gap-3 rounded-md border p-4 opacity-70">
              <input type="radio" name="framework" value="ep" disabled className="mt-1" />
              <span>
                <span className="flex items-center gap-2 text-sm font-medium">{t('settings.sakEp')} <Pill tone="muted">{t('settings.comingSoon')}</Pill></span>
                <span className="block text-sm text-muted-foreground">{t('settings.notAvailableYetSakEp')}</span>
              </span>
            </label>
          </fieldset>
        </Panel>

        <Panel title={t('settings.pkpStatus')} action={<Link href="/settings/tax" className="text-sm text-primary hover:underline">{t('settings.manageUnderTaxPkp')}</Link>}>
          <p className="text-sm">
            {company.pkp.status === 'pkp' ? <>{t('settings.pkpFromDecember2026Sppkp')} <span className="num">{company.pkp.sppkp}</span>.</> : t('settings.notPkpSalesInvoicesDo')}
          </p>
        </Panel>

        <GuardedButton type="submit" allowed={allowed}>{t('settings.saveSettings')}</GuardedButton>
      </form>

      {liveCompanyId && (
        <section className="mt-10">
          <LedgerSettingsPanel key={liveCompanyId} companyId={liveCompanyId} />
        </section>
      )}

      <section aria-labelledby="defaults-title" className="mt-10">
        <h2 id="defaults-title" className="text-lg font-semibold tracking-tight">{t('settings.companyDefault')}</h2>
        <p className="mt-1 mb-4 max-w-[70ch] text-sm text-muted-foreground">{t('settings.eachValueHasEffectiveDate')}</p>
        <CompanyDefaults />
      </section>
    </>
  );
}
