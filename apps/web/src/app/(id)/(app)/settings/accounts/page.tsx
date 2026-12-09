'use client';

import { Fragment } from 'react';
import { Plus } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { ConfirmAction } from '@/components/confirm';
import { HistoryButton } from '@/components/history';
import { GuardedButton, PageHeader, Pill, SubNav } from '@/components/kit';
import { accounts, balanceOf, simpleHistory, type AccountKind } from '@/lib/demo-data';
import { num } from '@/lib/format';
import { settingsNav } from '../nav';
import { useTranslations } from 'next-intl';

export default function ChartOfAccountsPage() {
  const t = useTranslations();
const KINDS: { id: AccountKind; label: string }[] = [
  { id: 'asset', label: t('dashboard.aset') },
  { id: 'liability', label: t('dashboard.liabilitas') },
  { id: 'equity', label: t('dashboard.ekuitas') },
  { id: 'revenue', label: t('salesNew.pendapatan') },
  { id: 'expense', label: 'Beban' },
];

  const { can, fakeSave, company } = useDemo();
  return (
    <>
      <PageHeader
        title={t('settingsAccounts.pengaturan')}
        description={t('settingsAccounts.bagan-akun-hanya-akun-aktif-yang-bisa-dipa')}
        actions={<GuardedButton allowed={can('settings')} onClick={() => fakeSave(undefined, t('settingsAccounts.formulir-akun-baru-akan-dibuka'))}><Plus /> {t('settingsAccounts.tambah-akun')}</GuardedButton>}
      />
      <SubNav items={settingsNav} />
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28 pl-5">{t('settingsAccounts.kode')}</TableHead>
              <TableHead>{t('settingsAccounts.nama-akun')}</TableHead>
              <TableHead className="hidden sm:table-cell">{t('settingsAccounts.kelompok')}</TableHead>
              <TableHead>{t('settingsAccounts.status')}</TableHead>
              <TableHead className="text-right">{t('settingsAccounts.saldo-rp')}</TableHead>
              <TableHead className="pr-5 text-right"><span className="sr-only">{t('settingsAccounts.tindakan')}</span></TableHead>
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
                    <TableCell>{a.active ? <Pill tone="accent">{t('settingsAccounts.aktif')}</Pill> : <Pill tone="muted">{t('settingsAccounts.diarsipkan')}</Pill>}</TableCell>
                    <TableCell className="num text-right">{num(company.hasData ? balanceOf(a.code) : 0)}</TableCell>
                    <TableCell className="pr-5">
                      <div className="flex items-start justify-end gap-2">
                        <HistoryButton
                          record={`Akun ${a.code} ${a.name}`}
                          versions={simpleHistory(
                            `account:${a.code}`,
                            { Kode: a.code, Nama: a.name, Kelompok: a.group, Status: t('settingsAccounts.aktif') },
                            { at: '2026-12-01T08:40', by: 'Andi Pratama', action: 'Dibuat dari templat' },
                            a.active ? [] : [{ at: '2026-12-02T10:00', by: 'Andi Pratama', action: 'Diarsipkan', reason: t('settingsAccounts.tidak-dipakai-gunakan-beban-jasa'), set: { Status: t('settingsAccounts.diarsipkan') } }],
                          )}
                          restore={can('settings')}
                          onRestore={(m) => fakeSave(undefined, m)}
                        />
                        <ConfirmAction
                          variant="outline"
                          allowed={can('settings')}
                          label={a.active ? t('settingsAccounts.arsipkan') : t('settingsAccounts.aktifkan-kembali')}
                          title={`${a.active ? t('settingsAccounts.arsipkan') : t('settingsAccounts.aktifkan-kembali')} ${a.code} ${a.name}?`}
                          description={a.active ? t('settingsAccounts.akun-tidak-bisa-dipilih-di-jurnal-baru-sal') : t('settingsAccounts.akun-bisa-dipilih-lagi-di-jurnal-baru-peru')}
                          confirmLabel={a.active ? 'Arsipkan akun' : t('settingsAccounts.aktifkan-kembali')}
                          needReason
                          onConfirm={() => fakeSave(undefined, t('settingsAccounts.p0-akan-p1', { p0: a.code, p1: a.active ? 'diarsipkan' : 'diaktifkan kembali' }))}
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
