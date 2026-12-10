import { balanceOf, statements } from '@/lib/demo-data';
import { ReportFrame } from '../report-frame';
import { getTranslations } from 'next-intl/server';

export default async function FinancialPositionPage() {
  const t = await getTranslations();

  const s = statements();
  return (
    <ReportFrame
      title={t('reportsFinancialPosition.statementOfFinancialPosition')}
      subtitle={t('reportsFinancialPosition.at31December2026')}
      rows={[
        { label: t('dashboard.assets'), kind: 'heading' },
        { label: t('paymentsPaymentForm.kas'), value: balanceOf('1-1010'), indent: true },
        { label: t('reportsOpenDocuments.accountsReceivable'), value: balanceOf('1-1020'), indent: true },
        { label: t('purchasesNew.inventoryAccount'), value: balanceOf('1-1030'), indent: true },
        { label: 'Jumlah aset', value: s.assets, kind: 'total' },
        { label: t('dashboard.liabilities'), kind: 'heading' },
        { label: t('purchasesNew.accountsPayable'), value: balanceOf('2-1010'), indent: true },
        { label: 'Utang PPh 23', value: balanceOf('2-1040'), indent: true },
        { label: t('journalNew.pph21Payable'), value: balanceOf('2-1030'), indent: true },
        { label: 'Jumlah liabilitas', value: s.liabilities, kind: 'subtotal' },
        { label: t('dashboard.equity'), kind: 'heading' },
        { label: 'Modal disetor', value: s.paidIn, indent: true },
        { label: 'Saldo laba', value: s.retained, indent: true },
        { label: 'Laba tahun berjalan', value: s.profit, indent: true },
        { label: 'Jumlah ekuitas', value: s.equity, kind: 'subtotal' },
        { label: 'Jumlah liabilitas dan ekuitas', value: s.liabilities + s.equity, kind: 'total' },
      ]}
      note={t('reportsFinancialPosition.retainedEarningsZeroBecauseThere')}
    />
  );
}
