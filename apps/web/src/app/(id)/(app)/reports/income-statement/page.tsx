'use client';

import { balanceOf, statements } from '@/lib/demo-data';
import { StatementPage } from '../live';
import { ReportFrame } from '../report-frame';
import { useTranslations } from 'next-intl';

export default function IncomeStatementPage() {
  return <StatementPage view="income" demo={<Sample />} />;
}

function Sample() {
  const t = useTranslations();

  const s = statements();
  return (
    <ReportFrame
      title={t('reportsIncomeStatement.incomeStatement')}
      subtitle={t('reportsIncomeStatement.period1To31December2026')}
      rows={[
        { label: t('salesNew.revenue'), kind: 'heading' },
        { label: t('reportsIncomeStatement.operatingRevenue'), value: s.income, indent: true },
        { label: t('reportsIncomeStatement.expenses'), kind: 'heading' },
        { label: t('reportsIncomeStatement.serviceExpense'), value: balanceOf('5-1010'), indent: true },
        { label: t('journalNew.payrollExpense'), value: balanceOf('5-1020'), indent: true },
        { label: t('reportsIncomeStatement.totalExpenses'), value: s.expense, kind: 'subtotal' },
        { label: t('reportsIncomeStatement.currentYearProfit'), value: s.profit, kind: 'total' },
      ]}
      note={t('reportsIncomeStatement.theComparativeColumnPreviousSpan')}
    />
  );
}
