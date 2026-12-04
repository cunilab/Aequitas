'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useDemo } from '@/components/demo-context';
import { GuardedButton, NoDataYet, PageHeader, Panel, SubNav } from '@/components/kit';
import { balanceOf } from '@/lib/demo-data';
import { rp } from '@/lib/format';
import { ExportButtons, Framework, reportNav } from '../report-frame';

const INITIAL = [
  { title: 'Kas', text: `Kas terdiri dari rekening giro BCA. Saldo per 31 Desember 2026 ${rp(balanceOf('1-1010'))}, sesuai rekonsiliasi bank setelah setoran PPN Rp 396.000 yang masih dalam perjalanan.` },
  { title: 'Piutang usaha', text: `Piutang kepada PT Cahaya Abadi Teknik ${rp(balanceOf('1-1020'))}, jatuh tempo 5 Januari 2027. Tidak ada penyisihan piutang tak tertagih.` },
  { title: 'Peristiwa setelah periode pelaporan', text: '' },
];

export default function NotesPage() {
  const { company, can, fakeSave } = useDemo();
  const [notes, setNotes] = useState(INITIAL);
  const allowed = can('draft');

  return (
    <>
      <PageHeader title="Laporan" description="Catatan atas laporan keuangan: bagian dasar penyusunan diisi otomatis dari pengaturan; pengungkapan ditulis pengguna untuk setiap periode." actions={<><Framework /><ExportButtons what="catatan atas laporan keuangan" /></>} />
      <SubNav items={reportNav} />
      <NoDataYet>
        <article className="rounded-lg border bg-card">
          <header className="border-b px-6 py-5">
            <p className="text-sm text-muted-foreground">{company.name}</p>
            <h2 className="mt-0.5 text-lg font-semibold">Catatan atas laporan keuangan</h2>
            <p className="text-sm text-muted-foreground">Untuk periode yang berakhir 31 Desember 2026</p>
          </header>
          <div className="space-y-6 px-6 py-6 text-sm leading-relaxed">
            <section>
              <h3 className="font-semibold">1. Informasi umum</h3>
              <p className="mt-1 text-muted-foreground">{company.name} adalah perseroan terbatas dengan NPWP <span className="num">{company.npwp}</span>, dikukuhkan sebagai Pengusaha Kena Pajak sejak masa Desember 2026. Pembukuan dimulai 1 Desember 2026.</p>
            </section>
            <section>
              <h3 className="font-semibold">2. Dasar penyusunan</h3>
              <p className="mt-1 text-muted-foreground">Laporan keuangan disusun sesuai Standar Akuntansi Keuangan Entitas Mikro, Kecil dan Menengah (SAK EMKM), dengan dasar akrual dan biaya historis. Mata uang penyajian adalah Rupiah, dibulatkan ke Rupiah penuh. Paket SAK EMKM terdiri dari laporan posisi keuangan, laporan laba rugi dan catatan ini.</p>
            </section>
            <section>
              <h3 className="font-semibold">3. Kebijakan akuntansi penting</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Pendapatan diakui saat barang diserahkan atau jasa selesai, bukan saat kas diterima.</li>
                <li>Persediaan dicatat sebesar biaya perolehan.</li>
                <li>PPN keluaran dan PPN masukan yang dapat dikreditkan dicatat terpisah dari pendapatan dan biaya.</li>
                <li>Laba tahun berjalan dihitung dari pendapatan dan beban; tidak ada jurnal penutup bulanan.</li>
              </ul>
            </section>
            <p className="rounded-md border border-dashed bg-background px-4 py-3 text-xs text-muted-foreground">Bagian 1 sampai 3 dibuat dari pengaturan perusahaan dan tidak dapat diubah di sini. Bagian berikut ditulis pengguna dan disimpan per periode.</p>
            {notes.map((n, i) => (
              <section key={i} className="space-y-1.5">
                <label htmlFor={`catatan-${i}`} className="block font-semibold">{i + 4}. {n.title}</label>
                <Textarea
                  id={`catatan-${i}`}
                  rows={3}
                  value={n.text}
                  disabled={!allowed.ok}
                  placeholder="Belum ada pengungkapan untuk periode ini."
                  onChange={(e) => setNotes(notes.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                  className="bg-card"
                />
              </section>
            ))}
          </div>
          <footer className="flex flex-wrap items-start gap-3 border-t px-6 py-4">
            <GuardedButton allowed={allowed} onClick={() => fakeSave(undefined, 'Pengungkapan periode Desember 2026 akan disimpan.')}>Simpan pengungkapan</GuardedButton>
            {allowed.ok && <Button variant="outline" className="h-9" onClick={() => setNotes([...notes, { title: 'Pengungkapan lain', text: '' }])}><Plus /> Tambah bagian</Button>}
          </footer>
        </article>
      </NoDataYet>
    </>
  );
}
