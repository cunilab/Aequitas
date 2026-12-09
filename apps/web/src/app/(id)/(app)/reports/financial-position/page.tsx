import { balanceOf, statements } from '@/lib/demo-data';
import { ReportFrame } from '../report-frame';
import { getTranslations } from 'next-intl/server';

export default async function FinancialPositionPage() {
  const t = await getTranslations();

  const s = statements();
  return (
    <ReportFrame
      title={t('reportsFinancialPosition.laporan-posisi-keuangan')}
      subtitle={t('reportsFinancialPosition.per-31-desember-2026')}
      rows={[
        { label: t('dashboard.aset'), kind: 'heading' },
        { label: t('paymentsPaymentForm.kas'), value: balanceOf('1-1010'), indent: true },
        { label: t('reportsOpenDocuments.piutang-usaha'), value: balanceOf('1-1020'), indent: true },
        { label: t('purchasesNew.persediaan'), value: balanceOf('1-1030'), indent: true },
        { label: 'Jumlah aset', value: s.assets, kind: 'total' },
        { label: t('dashboard.liabilitas'), kind: 'heading' },
        { label: t('purchasesNew.utang-usaha'), value: balanceOf('2-1010'), indent: true },
        { label: 'Utang PPh 23', value: balanceOf('2-1040'), indent: true },
        { label: t('journalNew.utang-pph-21'), value: balanceOf('2-1030'), indent: true },
        { label: 'Jumlah liabilitas', value: s.liabilities, kind: 'subtotal' },
        { label: t('dashboard.ekuitas'), kind: 'heading' },
        { label: 'Modal disetor', value: s.paidIn, indent: true },
        { label: 'Saldo laba', value: s.retained, indent: true },
        { label: 'Laba tahun berjalan', value: s.profit, indent: true },
        { label: 'Jumlah ekuitas', value: s.equity, kind: 'subtotal' },
        { label: 'Jumlah liabilitas dan ekuitas', value: s.liabilities + s.equity, kind: 'total' },
      ]}
      note="Saldo laba nol karena belum ada tahun buku sebelumnya. Laba tahun berjalan dihitung dari pendapatan dan beban, bukan dari jurnal penutup. SAK EMKM tidak mewajibkan laporan arus kas."
    />
  );
}
