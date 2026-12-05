import { balanceOf, statements } from '@/lib/demo-data';
import { ReportFrame } from '../report-frame';

export default function FinancialPositionPage() {
  const s = statements();
  return (
    <ReportFrame
      title="Laporan posisi keuangan"
      subtitle="Per 31 Desember 2026"
      rows={[
        { label: 'Aset', kind: 'heading' },
        { label: 'Kas', value: balanceOf('1-1010'), indent: true },
        { label: 'Piutang usaha', value: balanceOf('1-1020'), indent: true },
        { label: 'Persediaan', value: balanceOf('1-1030'), indent: true },
        { label: 'Jumlah aset', value: s.assets, kind: 'total' },
        { label: 'Liabilitas', kind: 'heading' },
        { label: 'Utang usaha', value: balanceOf('2-1010'), indent: true },
        { label: 'Utang PPh 23', value: balanceOf('2-1040'), indent: true },
        { label: 'Utang PPh 21', value: balanceOf('2-1030'), indent: true },
        { label: 'Jumlah liabilitas', value: s.liabilities, kind: 'subtotal' },
        { label: 'Ekuitas', kind: 'heading' },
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
