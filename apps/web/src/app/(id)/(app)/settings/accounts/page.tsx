'use client';

import { Fragment } from 'react';
import { Plus } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { ConfirmAction } from '@/components/confirm';
import { HistoryButton } from '@/components/history';
import { GuardedButton, PageHeader, Pill } from '@/components/kit';
import { accounts, balanceOf, simpleHistory, type AccountKind } from '@/lib/demo-data';
import { num } from '@/lib/format';
import { SettingsNav } from '../nav';
import { LiveOrDemo } from '@/components/books-kit';
import { LiveAccounts } from './live';
import { useTranslations } from 'next-intl';

function DemoAccounts() {
  const t = useTranslations();
const KINDS: { id: AccountKind; label: string }[] = [
  { id: 'asset', label: t('dashboard.assets') },
  { id: 'liability', label: t('dashboard.liabilities') },
  { id: 'equity', label: t('dashboard.equity') },
  { id: 'revenue', label: t('salesNew.revenue') },
  { id: 'expense', label: t('settingsAccounts.expenses') },
];

  const { can, fakeSave, company } = useDemo();
  return (
    <>
      <PageHeader
        title={t('settingsAccounts.settings')}
        description={t('settingsAccounts.chartAccountsOnlyActiveAccount')}
        actions={<GuardedButton allowed={can('settings')} onClick={() => fakeSave(undefined, t('settingsAccounts.theNewAccountFormWill'))}><Plus /> {t('settingsAccounts.addAnAccount')}</GuardedButton>}
      />
      <SettingsNav />
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28 pl-5">{t('settingsAccounts.code')}</TableHead>
              <TableHead>{t('settingsAccounts.accountName')}</TableHead>
              <TableHead className="hidden sm:table-cell">{t('settingsAccounts.group')}</TableHead>
              <TableHead>{t('settingsAccounts.status')}</TableHead>
              <TableHead className="text-right">{t('settingsAccounts.balanceRp')}</TableHead>
              <TableHead className="pr-5 text-right"><span className="sr-only">{t('settingsAccounts.action')}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {KINDS.map((k) => (
              <Fragment key={k.id}>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableCell colSpan={6} className="pl-5 text-[13px] font-semibold">{k.label}</TableCell>
                </TableRow>
                {accounts.filter((a) => a.kind === k.id).map((a) => (
                  <TableRow key={a.code}>
                    <TableCell className="num pl-5 text-muted-foreground">{a.code}</TableCell>
                    <TableCell>{a.name}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{a.group}</TableCell>
                    <TableCell>{a.active ? <Pill tone="accent">{t('settingsAccounts.active')}</Pill> : <Pill tone="muted">{t('settingsAccounts.archived')}</Pill>}</TableCell>
                    <TableCell className="num text-right">{num(company.hasData ? balanceOf(a.code) : 0)}</TableCell>
                    <TableCell className="pr-5">
                      <div className="flex items-start justify-end gap-2">
                        <HistoryButton
                          record={`Akun ${a.code} ${a.name}`}
                          versions={simpleHistory(
                            `account:${a.code}`,
                            { Kode: a.code, Nama: a.name, Kelompok: a.group, Status: t('settingsAccounts.active') },
                            { at: '2026-12-01T08:40', by: 'Andi Pratama', action: 'Dibuat dari templat' },
                            a.active ? [] : [{ at: '2026-12-02T10:00', by: 'Andi Pratama', action: 'Diarsipkan', reason: t('settingsAccounts.notUseUseServiceExpense'), set: { Status: t('settingsAccounts.archived') } }],
                          )}
                          restore={can('settings')}
                          onRestore={(m) => fakeSave(undefined, m)}
                        />
                        <ConfirmAction
                          variant="outline"
                          allowed={can('settings')}
                          label={a.active ? t('settingsAccounts.archive') : t('settingsAccounts.activateAgain')}
                          title={`${a.active ? t('settingsAccounts.archive') : t('settingsAccounts.activateAgain')} ${a.code} ${a.name}?`}
                          description={a.active ? t('settingsAccounts.theAccountCannotChosenNew') : t('settingsAccounts.theAccountCanChosenAgain')}
                          confirmLabel={a.active ? t('settingsAccounts.archiveAccount') : t('settingsAccounts.activateAgain')}
                          needReason
                          onConfirm={() => fakeSave(undefined, t('settingsAccounts.accountcodeWillBeAction', { accountCode: a.code, action: a.active ? t('settingsAccounts.archivedAction') : t('settingsAccounts.activatedAgainAction') }))}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

export default function ChartOfAccountsPage() {
  return <LiveOrDemo demo={<DemoAccounts />} live={(companyId) => <LiveAccounts companyId={companyId} />} />;
}
