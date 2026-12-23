'use client';

import { balanceOf, statements } from '@/lib/demo-data';
import { StatementPage } from '../live';
import { ReportFrame } from '../report-frame';
import { useTranslations } from 'next-intl';

export default function FinancialPositionPage() {
  return <StatementPage view="position" demo={<Sample />} />;
}

function Sample() {
  const t = useTranslations();

  const s = statements();
  return (
    <ReportFrame
      title={t('reportsFinancialPosition.statementOfFinancialPosition')}
      subtitle={t('reportsFinancialPosition.at31December2026')}
      rows={[
        { label: t('dashboard.assets'), kind: 'heading' },
        { label: t('paymentsPaymentForm.kas'), value: balanceOf('1-1010'), indent: true },
        { label: t('reportsOpenDocuments.accountsReceivable'), value: balanceOf('1-1020'), indent: true },
        { label: t('dashboard.inventory'), value: balanceOf('1-1030'), indent: true },
        { label: t('reportsFinancialPosition.totalAssets'), value: s.assets, kind: 'total' },
        { label: t('dashboard.liabilities'), kind: 'heading' },
        { label: t('dashboard.accountsPayable'), value: balanceOf('2-1010'), indent: true },
        { label: t('reportsFinancialPosition.pph23Payable'), value: balanceOf('2-1040'), indent: true },
        { label: t('journalNew.pph21Payable'), value: balanceOf('2-1030'), indent: true },
        { label: t('reportsFinancialPosition.totalLiabilities'), value: s.liabilities, kind: 'subtotal' },
        { label: t('dashboard.equity'), kind: 'heading' },
        { label: t('reportsFinancialPosition.paidInCapital'), value: s.paidIn, indent: true },
        { label: t('reportsFinancialPosition.retainedEarnings'), value: s.retained, indent: true },
        { label: t('reportsFinancialPosition.currentYearProfit'), value: s.profit, indent: true },
        { label: t('reportsFinancialPosition.totalEquity'), value: s.equity, kind: 'subtotal' },
        { label: t('reportsFinancialPosition.totalLiabilitiesAndEquity'), value: s.liabilities + s.equity, kind: 'total' },
      ]}
      note={t('reportsFinancialPosition.retainedEarningsZeroBecauseThere')}
    />
  );
}
