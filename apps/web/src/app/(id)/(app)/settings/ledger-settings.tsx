'use client';

import { useTranslations } from 'next-intl';
import { ConfirmAction } from '@/components/confirm';
import { LiveHistory, LoadGate, useSave } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { Facts, Panel, Pill } from '@/components/kit';
import { books, historyPath } from '@/lib/books';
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
          </div>
        )}
      </LoadGate>
    </Panel>
  );
}
