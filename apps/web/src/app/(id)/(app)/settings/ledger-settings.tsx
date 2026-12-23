'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { ConfirmAction } from '@/components/confirm';
import { LiveHistory, LoadGate, useSave } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { Facts, Field, Panel, Pill } from '@/components/kit';
import { books, historyPath, type LedgerSettings } from '@/lib/books';
import { useJakartaMonth } from '@/lib/current-month';
import { fiscalStart, isMonth } from '@/lib/months';
import { useLoad } from '@/lib/use-load';
import { useFormat } from '@/i18n/format-hook';

/** Real ledger settings of the active company. The caller renders it only for a live session. */
export function LedgerSettingsPanel({ companyId }: { companyId: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const { can } = useDemo();
  const load = useLoad(companyId, books.settings);
  const save = useSave(load.reload);
  return (
    <Panel title={t('booksSettings.title')} description={t('booksSettings.intro')} action={<LiveHistory path={historyPath(companyId, 'ledger-settings')} record={t('booksSettings.title')} />}>
      <LoadGate load={load}>
        {(settings) => (
          <div className="space-y-5">
            <Facts
              items={[
                { label: t('booksSettings.solo'), value: settings.solo_override ? <Pill tone="warning">{t('booksSettings.soloOn')}</Pill> : <Pill tone="muted">{t('booksSettings.soloOff')}</Pill> },
                { label: t('booksSettings.fiscalStart'), value: fmt.period(`2000-${String(settings.fiscal_year_start_month).padStart(2, '0')}`).split(' ')[0] },
              ]}
            />
            <p className="text-sm text-muted-foreground">{t('booksSettings.soloHint')}</p>
            <ConfirmAction
              variant="outline"
              allowed={can('settings')}
              label={settings.solo_override ? t('booksSettings.turnOff') : t('booksSettings.turnOn')}
              title={settings.solo_override ? t('booksSettings.turnOffTitle') : t('booksSettings.turnOnTitle')}
              description={settings.solo_override ? t('booksSettings.turnOffBody') : t('booksSettings.turnOnBody')}
              confirmLabel={settings.solo_override ? t('booksSettings.turnOff') : t('booksSettings.turnOn')}
              needReason
              onConfirm={(reason) => void save(
                () => books.setSolo(companyId, { solo_override: !settings.solo_override, expected_version: settings.row_version, reason }),
                t('booksSettings.saved'),
              )}
            />
            <Emkm companyId={companyId} settings={settings} save={save} />
          </div>
        )}
      </LoadGate>
    </Panel>
  );
}

/** The reports link here with `#sak-emkm`; the block is there only once the settings are loaded. */
const arrive = (element: HTMLElement | null) => {
  if (element && window.location.hash === '#sak-emkm') {
    element.scrollIntoView();
    element.focus();
  }
};

/** The record that the company uses SAK EMKM. It is a person's decision: nothing here says the company qualifies. */
function Emkm({ companyId, settings, save }: { companyId: string; settings: LedgerSettings; save: ReturnType<typeof useSave> }) {
  const t = useTranslations();
  const fmt = useFormat();
  const { can } = useDemo();
  const current = useJakartaMonth();
  const [typed, setTyped] = useState<string | null>(null);
  const recorded = settings.emkm_from;
  // Proposed: the recorded month, else the first month of the current fiscal year.
  const month = typed ?? recorded?.slice(0, 7) ?? fiscalStart(current, settings.fiscal_year_start_month);
  const problem = !isMonth(month) ? t('booksSettings.emkmMonthMissing') : recorded === `${month}-01` ? t('booksSettings.emkmSameDate') : null;
  const write = (emkm_from: string | null, reason: string) =>
    void save(() => books.setEmkm(companyId, { emkm_from, expected_version: settings.row_version, reason }), t('booksSettings.saved'));

  return (
    <div id="sak-emkm" ref={arrive} tabIndex={-1} className="scroll-mt-20 space-y-3 border-t pt-5">
      <h3 className="text-sm font-semibold">{t('booksSettings.emkmTitle')}</h3>
      <Facts items={[{ label: t('booksSettings.emkmState'), value: recorded ? <Pill tone="accent">{t('booksSettings.emkmSince', { date: fmt.date(recorded) })}</Pill> : <Pill tone="muted">{t('booksSettings.emkmNone')}</Pill> }]} />
      <p className="text-sm text-muted-foreground">{t('booksSettings.emkmHint')}</p>
      <div className="flex flex-wrap items-start gap-2">
        <ConfirmAction
          variant="outline"
          allowed={can('settings')}
          label={recorded ? t('booksSettings.emkmChange') : t('booksSettings.emkmRecord')}
          title={recorded ? t('booksSettings.emkmChangeTitle') : t('booksSettings.emkmRecordTitle')}
          description={recorded ? t('booksSettings.emkmChangeBody') : t('booksSettings.emkmRecordBody')}
          confirmLabel={recorded ? t('booksSettings.emkmChange') : t('booksSettings.emkmRecord')}
          needReason
          problem={problem}
          onConfirm={(reason) => write(`${month}-01`, reason)}
        >
          <Field label={t('booksSettings.emkmMonth')} htmlFor="emkm-month" hint={isMonth(month) ? t('booksSettings.emkmFirstDay', { date: fmt.date(`${month}-01`) }) : undefined}>
            <Input id="emkm-month" type="month" required placeholder="YYYY-MM" value={month} onChange={(event) => setTyped(event.target.value)} className="num h-9 bg-card" />
          </Field>
        </ConfirmAction>
        {recorded && (
          <ConfirmAction
            variant="outline"
            allowed={can('settings')}
            label={t('booksSettings.emkmWithdraw')}
            title={t('booksSettings.emkmWithdrawTitle')}
            description={t('booksSettings.emkmWithdrawBody')}
            confirmLabel={t('booksSettings.emkmWithdraw')}
            needReason
            onConfirm={(reason) => write(null, reason)}
          />
        )}
      </div>
    </div>
  );
}
