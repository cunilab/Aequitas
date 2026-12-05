'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { EmptyState, PageHeader, Panel } from '@/components/kit';

const TERMS = [
  ['PKP', 'Pengusaha Kena Pajak: pengusaha yang dikukuhkan DJP untuk memungut PPN. Status dan masa berlakunya diambil dari surat pengukuhan (SPPKP).'],
  ['Non-PKP', 'Pengusaha yang belum dikukuhkan. Tidak boleh memungut PPN; PPN atas pembelian menjadi bagian harga perolehan.'],
  ['DPP', 'Dasar pengenaan pajak, yaitu nilai yang dikalikan tarif PPN. Untuk tarif umum: 11/12 dari harga jual. DPP bukan angka pendapatan.'],
  ['PPN keluaran', 'PPN yang dipungut saat menjual. Terutang sejak titik pajak (penyerahan), walaupun faktur pajaknya belum terbit.'],
  ['PPN masukan', 'PPN yang dibayar saat membeli. Bisa dikreditkan setelah faktur disetujui DJP dan ditinjau.'],
  ['Faktur pajak', 'Bukti pungutan PPN yang dibuat di Coretax. Aequitas menyiapkan datanya dan mencatat nomor yang diberikan Coretax, tidak pernah membuat nomor sendiri.'],
  ['Titik pajak', 'Saat PPN terutang: tanggal barang diserahkan atau jasa selesai.'],
  ['Masa pajak', 'Satu bulan kalender. SPT Masa PPN dan PPh dilaporkan per masa.'],
  ['NPWP', 'Nomor Pokok Wajib Pajak, 16 digit.'],
  ['NITKU', 'Nomor Identitas Tempat Kegiatan Usaha. Disimpan persis seperti diketik.'],
  ['Bukti potong', 'Bukti bahwa pajak penghasilan (misalnya PPh 23 atau PPh 21) sudah dipotong oleh pembayar. Dibuat di Coretax (e-Bupot).'],
  ['Coretax', 'Sistem administrasi pajak DJP. Pengunggahan, persetujuan dan pelaporan terjadi di sana; Aequitas hanya mencatat statusnya.'],
  ['SAK EMKM', 'Standar akuntansi untuk usaha mikro, kecil dan menengah. Paketnya: posisi keuangan, laba rugi dan catatan.'],
  ['Posting', 'Memasukkan draf ke buku besar. Entri yang sudah diposting tidak pernah diubah; koreksi lewat entri pembalik.'],
  ['Tutup buku', 'Mengunci satu bulan sehingga posting baru ke bulan itu ditolak. Bisa dibuka kembali dengan alasan tertulis.'],
];

const GUIDES = [
  { title: 'Menyiapkan pembukuan perusahaan', href: '/onboarding' },
  { title: 'Membuat faktur penjualan pertama', href: '/sales/new' },
  { title: 'Menerima pembayaran yang dipotong PPh 23', href: '/payments/receive' },
  { title: 'Memeriksa PPN sebelum lapor', href: '/tax/vat' },
  { title: 'Menutup buku bulanan', href: '/period-close' },
];

export default function HelpPage() {
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const rows = TERMS.filter(([t, d]) => !query || t.toLowerCase().includes(query) || d.toLowerCase().includes(query));
  return (
    <>
      <PageHeader title="Bantuan" description="Panduan singkat dan daftar istilah pajak dan akuntansi yang dipakai di Aequitas." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Panel title="Daftar istilah" flush>
          <div className="border-b px-5 py-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <label htmlFor="search-term" className="sr-only">Cari istilah</label>
              <Input id="search-term" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari istilah, misalnya DPP" className="h-9 bg-card pl-8" />
            </div>
          </div>
          {rows.length === 0 ? (
            <EmptyState icon={SearchX} title="Istilah tidak ditemukan">Coba kata lain, atau hubungi tim dukungan.</EmptyState>
          ) : (
            <dl className="divide-y">
              {rows.map(([t, d]) => (
                <div key={t} className="grid gap-1 px-5 py-3.5 sm:grid-cols-[140px_1fr] sm:gap-4">
                  <dt className="text-sm font-semibold">{t}</dt>
                  <dd className="text-sm text-muted-foreground">{d}</dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>
        <aside className="space-y-6">
          <Panel title="Panduan" flush>
            <ul className="divide-y text-sm">
              {GUIDES.map((g) => (
                <li key={g.href}><Link href={g.href} className="block px-5 py-3 hover:bg-muted/60 hover:underline">{g.title}</Link></li>
              ))}
            </ul>
          </Panel>
          <Panel title="Butuh bantuan?">
            <p className="text-sm text-muted-foreground">Aequitas bukan konsultan pajak. Untuk keputusan pajak, hubungi konsultan Anda. Untuk masalah aplikasi, kirim email ke tim dukungan.</p>
          </Panel>
        </aside>
      </div>
    </>
  );
}
