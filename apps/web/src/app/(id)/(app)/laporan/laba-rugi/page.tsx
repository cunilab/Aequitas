import { balanceOf, statements } from '@/lib/demo-data';
import { ReportFrame } from '../report-frame';

export default function IncomeStatementPage() {
  const s = statements();
  return (
    <ReportFrame
      title="Laporan laba rugi"
      subtitle="Periode 1 sampai 31 Desember 2026"
      rows={[
        { label: 'Pendapatan', kind: 'heading' },
        { label: 'Pendapatan usaha', value: s.income, indent: true },
        { label: 'Beban', kind: 'heading' },
        { label: 'Beban jasa', value: balanceOf('5-1010'), indent: true },
        { label: 'Beban gaji', value: balanceOf('5-1020'), indent: true },
        { label: 'Jumlah beban', value: s.expense, kind: 'subtotal' },
        { label: 'Laba tahun berjalan', value: s.profit, kind: 'total' },
      ]}
      note="Kolom komparatif adalah rentang sebelumnya yang sama panjang (November 2026) dan bernilai nol karena Desember 2026 adalah bulan pertama pembukuan. Pajak penghasilan badan tidak dihitung dalam laporan ini."
    />
  );
}
