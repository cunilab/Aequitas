'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Facts, Field, GuardedButton, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { actorById, DEMO_NOW, pkpHistory } from '@/lib/demo-data';
import { localStateLabel, roleLabel, uiText } from '@/i18n/labels';
import { useStore } from '@/lib/demo-store';
import { currentVersion, reconciliationItems, ruleFamilies } from '@/lib/tax-rules';
import { PhaseLabel } from '@/components/rule-views';
import { date, dateTime, period as formatPeriod } from '@/lib/format';
import { settingsNav } from '../nav';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const applied = ruleFamilies.filter((f) => f.example).map((f) => ({ f, v: currentVersion(f) }));

export default function TaxSettingsPage() {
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
      <PageHeader title={t('settingsTax.pengaturan')} description={t('settingsTax.status-pkp-dan-aturan-pajak-berlaku-sejak-')} />
      <SubNav items={settingsNav} />
      {!allowed.ok && <p className="mb-6 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">{t('settingsTax.anda-melihat-sebagai')} {roleLabel(t, role)}{t('settingsTax.hanya-admin-yang-dapat-mengubah-status-pkp')}</p>}
      <div className="space-y-6">
        <Panel title={t('settingsTax.riwayat-status-pkp')} description={t('settingsTax.diisi-dari-surat-pengukuhan-sppkp-tidak-ad')} action={<GuardedButton variant="outline" className="h-8" allowed={allowed} onClick={() => { setTried(false); setRef(''); setOpen(true); }}>{t('settingsTax.catat-perubahan-status')}</GuardedButton>} flush>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">{t('settingsTax.status')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTax.berlaku-sejak-masa')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTax.dasar')}</th>
                  <th scope="col" className="py-2.5 pr-5 font-medium">{t('settingsTax.dicatat')}</th>
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((h, i) => (
                  <tr key={h.from} className="border-b last:border-b-0">
                    <td className="py-2.5 pl-5">{h.status === 'pkp' ? <Pill tone="accent">PKP</Pill> : <Pill tone="muted">{t('settingsTax.bukan-pkp')}</Pill>} {i === 0 && <span className="ml-1 text-xs text-muted-foreground">{t('settingsTax.berlaku')}</span>}</td>
                    <td className="px-3">{fmt.period(h.from)}{h.to && i > 0 ? ` sampai ${fmt.period(h.to)}` : ''}</td>
                    <td className="num px-3">{h.ref}</td>
                    <td className="px-3 pr-5 text-muted-foreground">{actorById(h.by).name}, <span className="num">{fmt.dateTime(h.at)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={t('settingsTax.tanggal-pkp')} description={t('settingsTax.dua-tanggal-dicatat-terpisah-pengukuhan-da')}>
          <Facts
            items={[
              { label: t('settingsTax.tanggal-pengukuhan-pkp-sppkp'), value: company.pkp.since ? <span className="num">{fmt.date(company.pkp.since)}</span> : t('onboarding.belum-pkp') },
              { label: t('settingsTax.masa-pertama-wajib-memungut-ppn'), value: company.pkp.since ? fmt.period(company.pkp.since.slice(0, 7)) : t('settingsTax.belum-ada') },
              { label: t('onboarding.nomor-sppkp'), value: company.pkp.sppkp ? <span className="num">{company.pkp.sppkp}</span> : '—' },
            ]}
          />
        </Panel>

        <Panel
          title={t('settingsTax.aturan-yang-berlaku')}
          description={t('settingsTax.dari-pustaka-aturan-pajak-aequitas-per-p', { p0: fmt.date(DEMO_NOW) })}
          flush
        >
          {company.pkp.status !== 'pkp' && <p className="border-b px-5 py-3 text-sm text-muted-foreground">{company.name} {t('settingsTax.bukan-pkp-aturan-ppn-tidak-dipakai-untuk-f')}</p>}
          <ul className="divide-y">
            {applied.map(({ f, v }) => (
              <li key={f.id} className="grid gap-x-6 gap-y-1.5 px-5 py-4 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
                <div>
                  <p className="text-sm font-medium">{f.name}</p>
                  <p className="text-xs text-muted-foreground">{t('settingsTax.v')}{v.v}{t('settingsTax.mulai-berlaku')} <span className="num">{v.from ? fmt.date(v.from) : t('settingsTax.sebelum-riwayat-dimuat')}</span></p>
                  <div className="mt-1.5"><PhaseLabel phase={f.phase} /></div>
                </div>
                <div className="min-w-0 space-y-1 text-sm">
                  <p>{v.summary}. <span className="text-muted-foreground">{t('settingsTax.sumber')}</span> <a href={v.source.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{v.source.label}</a></p>
                  <p className="text-muted-foreground"><span className="text-foreground">{t('settingsTax.contoh')}</span> {f.example}</p>
                  {f.next && <p className="text-primary">{t('settingsTax.terjadwal')} <span className="num">{fmt.date(f.next.from)}</span>: {uiText(t, f.next.summary)}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title={t('settingsTax.aturan-khusus-dan-rekonsiliasi')}>
          <ul className="grid gap-4 sm:grid-cols-2">
            <li>
              <Link href="/settings/tax/local-rules" className="font-medium text-primary hover:underline">{t('settingsTax.aturan-khusus-perusahaan')}</Link>
              <p className="text-sm text-muted-foreground">{t('settingsTax.versi-darurat-bila-peraturan-baru-belum-di')} {company.hasData && <>{t('settingsTax.saat-ini')} {localStateLabel(t, localState)}.</>}</p>
            </li>
            <li>
              <Link href="/settings/tax/reconciliation" className="font-medium text-primary hover:underline">{t('settingsTax.perlu-rekonsiliasi')}</Link>
              <p className="text-sm text-muted-foreground">{t('settingsTax.selisih-setelah-aturan-resmi-menggantikan-')} {company.hasData && localState === 'superseded' ? t('settingsTax.p0-catatan-menunggu-penutup-buku', { p0: reconciliationItems.length }) : t('settingsTax.tidak-ada-yang-menunggu')}</p>
            </li>
          </ul>
        </Panel>

        <Panel title={t('settingsTax.izin-pembukuan')}>
          <p className="text-sm">{t('settingsTax.tidak-ada-izin-khusus-buku-diselenggarakan')}</p>
        </Panel>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settingsTax.catat-perubahan-status-pkp')}</DialogTitle>
            <DialogDescription>{t('settingsTax.status-lama-tetap-tersimpan-faktur-bertang')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label={t('settingsTax.status-baru')} htmlFor="new-status"><Choice id="new-status" value={status} onChange={setStatus} options={[{ value: 'pkp', label: 'PKP' }, { value: 'non_pkp', label: t('settingsTax.bukan-pkp-pencabutan') }]} /></Field>
            <Field label={t('settingsTax.berlaku-sejak-masa')} htmlFor="period"><Input id="period" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="num h-9 bg-card" /></Field>
            <Field label={t('settingsTax.nomor-surat-sppkp-atau-pencabutan')} htmlFor="ref">
              <Input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} aria-invalid={tried && refMissing ? true : undefined} className="num h-9 bg-card" />
              {tried && refMissing && <p className="text-xs text-destructive">{t('settingsTax.nomor-surat-wajib-diisi-dicatat-di-jejak-a')}</p>}
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t('settingsTax.batal')}</Button>
            <Button onClick={() => { setTried(true); if (refMissing) return; setOpen(false); fakeSave(undefined, t('settingsTax.perubahan-status-pkp-akan-dicatat-dan-diau')); }}>{t('settingsTax.simpan')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
