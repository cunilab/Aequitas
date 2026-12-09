'use client';

import Link from 'next/link';
import { PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { date } from '@/lib/format';
import { cn } from '@/lib/utils';
import { HOLIDAYS_2026, rollDeadline, weekday } from '@/lib/tax-rules';
import { taxRulesNav } from '../nav';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

/** Deadline examples: payment and filing roll to the next working day; faktur upload does not. */
const EXAMPLES = [
  { what: 'Setor PPh 23 masa Februari 2026', due: '2026-03-15', rolls: true, note: 'Minggu' },
  { what: 'Lapor SPT Masa PPh 23 masa Februari 2026', due: '2026-03-20', rolls: true, note: 'Cuti bersama, lalu akhir pekan, Idul Fitri dan cuti bersama' },
  { what: 'Unggah faktur Februari 2026', due: '2026-03-20', rolls: false, note: 'Tenggat faktur tidak bergeser' },
  { what: 'Setor dan lapor PPN masa Februari 2026', due: '2026-03-31', rolls: true, note: 'Hari kerja biasa' },
  { what: 'Setor PPh 23 masa April 2026', due: '2026-05-15', rolls: true, note: 'Cuti bersama Kenaikan, lalu akhir pekan' },
  { what: 'Setor PPh 23 masa Desember 2026', due: '2027-01-15', rolls: true, note: 'Tahun 2027: memakai kalender 2027 yang terjadwal' },
];

export default function TaxCalendarPage() {
  const t = useTranslations();
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', t('appShell.desember')];
  const fmt = useFormat();

  return (
    <>
      <PageHeader
        title={t('adminTaxRulesCalendar.kalender-pajak')}
        description={t('adminTaxRulesCalendar.libur-nasional-dan-cuti-bersama-2026-menur')}
      />
      <SubNav items={taxRulesNav} />
      <div className="space-y-6">
        <Panel title={t('adminTaxRulesCalendar.tenggat-yang-bergeser')} description={t('adminTaxRulesCalendar.hanya-setor-dan-lapor-yang-bergeser-ke-har')} flush>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2.5 pl-5 font-medium">{t('adminTaxRulesCalendar.kewajiban')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRulesCalendar.tenggat-aturan')}</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">{t('adminTaxRulesCalendar.tenggat-dipakai')}</th>
                  <th scope="col" className="py-2.5 pr-5 font-medium">{t('adminTaxRulesCalendar.alasan')}</th>
                </tr>
              </thead>
              <tbody>
                {EXAMPLES.map((e) => {
                  const used = e.rolls && e.due < '2027-01-01' ? rollDeadline(e.due) : e.due;
                  return (
                    <tr key={e.what} className="border-b last:border-b-0">
                      <td className="py-2.5 pl-5">{e.what}</td>
                      <td className="num px-3 whitespace-nowrap">{weekday(e.due)}, {fmt.date(e.due)}</td>
                      <td className={cn('num px-3 whitespace-nowrap', used !== e.due && 'font-semibold')}>{weekday(used)}, {fmt.date(used)}</td>
                      <td className="pr-5 text-muted-foreground">{e.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={t('adminTaxRulesCalendar.kalender-2026')} description={t('adminTaxRulesCalendar.versi-v1-berlaku-1-jan-2026-sampai-31-des-')} action={<Link href="/admin/tax-rules/holidays" className="text-sm text-primary hover:underline">{t('adminTaxRulesCalendar.riwayat-versi-di-pustaka')}</Link>}>
          <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {MONTHS.map((m, i) => {
              const days = HOLIDAYS_2026.filter((h) => Number(h.date.slice(5, 7)) === i + 1);
              return (
                <section key={m} aria-label={m}>
                  <h3 className="mb-1.5 text-sm font-semibold">{m}</h3>
                  {days.length ? (
                    <ul className="space-y-1 text-sm">
                      {days.map((h) => (
                        <li key={h.date} className="flex items-baseline gap-2">
                          <span className="num w-14 shrink-0 text-muted-foreground">{weekday(h.date).slice(0, 3)} {Number(h.date.slice(8))}</span>
                          <span className="min-w-0 flex-1">{h.name}</span>
                          {h.kind === 'cuti' && <Pill tone="muted">{t('adminTaxRulesCalendar.cuti-bersama')}</Pill>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">{t('adminTaxRulesCalendar.tidak-ada-libur')}</p>
                  )}
                </section>
              );
            })}
          </div>
        </Panel>
      </div>
    </>
  );
}
