'use client';

import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { NoDataYet, PageHeader } from '@/components/kit';
import { ExportButtons } from '@/app/(id)/(app)/reports/report-frame';
import { trialBalance } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { LedgerNav } from '../nav';
import { useTranslations } from 'next-intl';
import { LiveOrDemo } from '@/components/books-kit';
import { LiveTrialBalance } from '../live';

const tb = trialBalance();

function DemoTrialBalance() {
  const t = useTranslations();

  return (
    <>
      <PageHeader title={t('ledgerTrialBalance.generalLedger')} actions={<ExportButtons what={t('ledgerTrialBalance.exportName')} />} description={t('ledgerTrialBalance.trialBalance31Dec2026')} />
      <LedgerNav />
      <NoDataYet>
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28 pl-5">{t('ledgerTrialBalance.code')}</TableHead>
                <TableHead>{t('ledgerTrialBalance.account')}</TableHead>
                <TableHead className="w-48 text-right">{t('ledgerTrialBalance.debitRp')}</TableHead>
                <TableHead className="w-48 pr-5 text-right">{t('ledgerTrialBalance.creditRp')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tb.rows.map((r) => (
                <TableRow key={r.account.code}>
                  <TableCell className="num pl-5 text-muted-foreground">{r.account.code}</TableCell>
                  <TableCell>
                    <Link prefetch={false} href={`/ledger?account=${r.account.code}`} className="hover:underline">{r.account.name}</Link>
                  </TableCell>
                  <TableCell className="num text-right">{r.debit ? num(r.debit) : ''}</TableCell>
                  <TableCell className="num pr-5 text-right">{r.credit ? num(r.credit) : ''}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="pl-5" />
                <TableCell className="font-medium">{t('ledgerTrialBalance.amount')}</TableCell>
                <TableCell className="num text-right font-semibold">{num(tb.debit)}</TableCell>
                <TableCell className="num pr-5 text-right font-semibold">{num(tb.credit)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
          <p className="flex items-center gap-2 border-t bg-accent px-5 py-3 text-sm text-accent-foreground" role="status">
            <CheckCircle2 className="size-4" aria-hidden />
            {t('ledgerTrialBalance.debit')} {rp(tb.debit)} {t('ledgerTrialBalance.equalsCredits')} {rp(tb.credit)}{t('ledgerTrialBalance.vatClearedSuffix')} </p>
        </div>
      </NoDataYet>
    </>
  );
}

export default function TrialBalancePage() {
  return <LiveOrDemo demo={<DemoTrialBalance />} live={(companyId) => <LiveTrialBalance companyId={companyId} />} />;
}
