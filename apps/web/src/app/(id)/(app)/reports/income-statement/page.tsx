import { balanceOf, statements } from '@/lib/demo-data';
import { ReportFrame } from '../report-frame';
import { getTranslations } from 'next-intl/server';

export default async function IncomeStatementPage() {
  const t = await getTranslations();

  const s = statements();
  return (
    <ReportFrame
      title={t('reportsIncomeStatement.laporan-laba-rugi')}
      subtitle={t('reportsIncomeStatement.periode-1-sampai-31-desember-2026')}
      rows={[
        { label: t('salesNew.pendapatan'), kind: 'heading' },
        { label: 'Pendapatan usaha', value: s.income, indent: true },
        { label: 'Beban', kind: 'heading' },
        { label: 'Beban jasa', value: balanceOf('5-1010'), indent: true },
        { label: t('journalNew.beban-gaji'), value: balanceOf('5-1020'), indent: true },
        { label: 'Jumlah beban', value: s.expense, kind: 'subtotal' },
        { label: 'Laba tahun berjalan', value: s.profit, kind: 'total' },
      ]}
      note="Kolom komparatif adalah rentang sebelumnya yang sama panjang (November 2026) dan bernilai nol karena Desember 2026 adalah bulan pertama pembukuan. Pajak penghasilan badan tidak dihitung dalam laporan ini."
    />
  );
}
