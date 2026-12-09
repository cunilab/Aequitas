'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { Field, GuardedButton, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { simpleHistory } from '@/lib/demo-data';
import { roleLabel } from '@/i18n/labels';
import { date } from '@/lib/format';
import { CompanyDefaults } from './company-defaults';
import { settingsNav } from './nav';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

export default function SettingsPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, can, fakeSave, role } = useDemo();
  const allowed = can('settings');
  const [framework] = useState('emkm');

  return (
    <>
      <PageHeader
        title={t('settings.pengaturan')}
        description={t('settings.perubahan-pengaturan-berlaku-sejak-tanggal')}
        actions={
          <HistoryButton
            record={`Pengaturan ${company.name}`}
            versions={simpleHistory(
              `settings:${company.id}`,
              { Nama: company.name, NPWP: company.npwp, [t('settings.awal-tahun-buku')]: company.fiscalYearStart, Kerangka: t('settings.belum-dipilih'), [t('settings.status-pkp')]: t('onboarding.belum-pkp') },
              { at: '2026-12-01T08:20', by: 'Andi Pratama', action: 'Dibuat saat penyiapan' },
              [
                { at: '2026-12-01T08:30', by: 'Andi Pratama', action: 'Kerangka ditetapkan', reason: 'Pengaturan awal perusahaan', set: { Kerangka: 'SAK EMKM, berlaku 1 Des 2026' } },
                ...(company.pkp.status === 'pkp' ? [{ at: '2026-12-01T08:34', by: 'Andi Pratama', action: 'Status PKP dicatat', reason: t('settings.sesuai-sppkp-p0', { p0: company.pkp.sppkp ?? '' }), set: { [t('settings.status-pkp')]: 'PKP sejak masa Desember 2026' } }] : []),
              ],
            )}
            restore={{ ok: false, reason: 'Pengaturan diubah lewat formulirnya dengan tanggal berlaku, bukan dipulihkan dari riwayat.' }}
            onRestore={(m) => fakeSave(undefined, m)}
          />
        }
      />
      <SubNav items={settingsNav} />
      {!allowed.ok && (
        <p className="mb-6 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
          {t('settings.anda-melihat-pengaturan-sebagai')} {roleLabel(t, role)}{t('settings.hanya-admin-yang-dapat-mengubahnya')} </p>
      )}
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          fakeSave('/settings', t('settings.perubahan-pengaturan-akan-dicatat-di-jejak'));
        }}
      >
        <Panel title={t('settings.identitas-perusahaan')}>
          <fieldset disabled={!allowed.ok} className="grid gap-5 sm:grid-cols-2">
            <Field label={t('settings.nama-perusahaan')} htmlFor="name"><Input id="name" defaultValue={company.name} className="h-9 bg-card" /></Field>
            <Field label={t('settings.bentuk-usaha')} htmlFor="legal-form"><Input id="legal-form" defaultValue={company.name.startsWith('PT') ? t('settings.perseroan-terbatas-pt') : t('settings.persekutuan-komanditer-cv')} className="h-9 bg-card" /></Field>
            <Field label={t('settings.npwp-16-digit')} htmlFor="npwp"><Input id="npwp" defaultValue={company.npwp} className="num h-9 bg-card" /></Field>
            <Field label={t('settings.nitku-22-digit')} htmlFor="nitku"><Input id="nitku" defaultValue={company.nitku} className="num h-9 bg-card" /></Field>
            <Field label={t('settings.awal-tahun-buku')} htmlFor="fiscal-year-start"><Input id="fiscal-year-start" defaultValue={company.fiscalYearStart} className="h-9 bg-card" /></Field>
            <Field label={t('settings.mata-uang-dan-bahasa-buku')} htmlFor="currency" hint={t('settings.ditetapkan-oleh-uu-kup-pasal-28-izin-lain-')}>
              <Input id="currency" defaultValue={t('settings.rupiah-idr-bahasa-indonesia')} readOnly className="h-9 bg-muted" />
            </Field>
          </fieldset>
        </Panel>

        <Panel title={t('settings.kerangka-pelaporan')}>
          <fieldset disabled={!allowed.ok} className="space-y-3">
            <legend className="sr-only">{t('settings.kerangka-pelaporan')}</legend>
            <label className="flex items-start gap-3 rounded-md border border-primary/40 bg-accent/60 p-4">
              <input type="radio" name="framework" value="emkm" checked={framework === 'emkm'} readOnly className="mt-1 accent-[var(--primary)]" />
              <span>
                <span className="block text-sm font-medium">{t('settings.sak-emkm')}</span>
                <span className="block text-sm text-muted-foreground">{t('settings.untuk-usaha-mikro-kecil-dan-menengah-berla')} {fmt.date('2026-12-01')}.</span>
              </span>
            </label>
            <label className="flex cursor-not-allowed items-start gap-3 rounded-md border p-4 opacity-70">
              <input type="radio" name="framework" value="ep" disabled className="mt-1" />
              <span>
                <span className="flex items-center gap-2 text-sm font-medium">{t('settings.sak-ep')} <Pill tone="muted">{t('settings.segera-hadir')}</Pill></span>
                <span className="block text-sm text-muted-foreground">{t('settings.belum-tersedia-laporan-sak-ep-baru-bisa-di')}</span>
              </span>
            </label>
          </fieldset>
        </Panel>

        <Panel title={t('settings.status-pkp')} action={<Link href="/settings/tax" className="text-sm text-primary hover:underline">{t('settings.kelola-di-pajak-pkp')}</Link>}>
          <p className="text-sm">
            {company.pkp.status === 'pkp' ? <>{t('settings.pengusaha-kena-pajak-sejak-masa-desember-2')} <span className="num">{company.pkp.sppkp}</span>.</> : t('settings.bukan-pkp-faktur-penjualan-tidak-memungut-')}
          </p>
        </Panel>

        <GuardedButton type="submit" allowed={allowed}>{t('settings.simpan-pengaturan')}</GuardedButton>
      </form>

      <section aria-labelledby="defaults-title" className="mt-10">
        <h2 id="defaults-title" className="text-lg font-semibold tracking-tight">{t('settings.bawaan-perusahaan')}</h2>
        <p className="mt-1 mb-4 max-w-[70ch] text-sm text-muted-foreground">{t('settings.setiap-nilai-punya-tanggal-mulai-berlaku-d')}</p>
        <CompanyDefaults />
      </section>
    </>
  );
}
