'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useDemo } from '@/components/demo-context';
import { GuardedButton, NoDataYet, PageHeader, Panel, SubNav } from '@/components/kit';
import { balanceOf } from '@/lib/demo-data';
import { rp } from '@/lib/format';
import { ExportButtons, Framework } from '../report-frame';
import { useTranslations } from 'next-intl';

export default function NotesPage() {
  const t = useTranslations();
const INITIAL = [
  { title: t('paymentsPaymentForm.kas'), text: `Kas terdiri dari rekening giro BCA. Saldo per 31 Desember 2026 ${rp(balanceOf('1-1010'))}, sesuai rekonsiliasi bank setelah setoran PPN Rp 396.000 yang masih dalam perjalanan.` },
  { title: t('reportsOpenDocuments.piutang-usaha'), text: `Piutang kepada PT Cahaya Abadi Teknik ${rp(balanceOf('1-1020'))}, jatuh tempo 5 Januari 2027. Tidak ada penyisihan piutang tak tertagih.` },
  { title: t('reportsNotes.peristiwa-setelah-periode-pelaporan'), text: '' },
];

  const { company, can, fakeSave } = useDemo();
  const [notes, setNotes] = useState(INITIAL);
  const allowed = can('draft');

  return (
    <>
      <PageHeader title={t('reportsNotes.laporan')} description={t('reportsNotes.catatan-atas-laporan-keuangan-bagian-dasar')} actions={<><Framework /><ExportButtons what="catatan atas laporan keuangan" /></>} />
      <SubNav items={[
        { href: '/reports/financial-position', label: t('reportsReportFrame.posisi-keuangan') },
        { href: '/reports/income-statement', label: t('reportsReportFrame.laba-rugi') },
        { href: '/reports/notes', label: t('reportsReportFrame.catatan-calk') },
        { href: '/reports/open-documents', label: t('reportsReportFrame.dokumen-belum-lunas') },
      ]} />
      <NoDataYet>
        <article className="rounded-lg border bg-card">
          <header className="border-b px-6 py-5">
            <p className="text-sm text-muted-foreground">{company.name}</p>
            <h2 className="mt-0.5 text-lg font-semibold">{t('reportsNotes.catatan-atas-laporan-keuangan')}</h2>
            <p className="text-sm text-muted-foreground">{t('reportsNotes.untuk-periode-yang-berakhir-31-desember-20')}</p>
          </header>
          <div className="space-y-6 px-6 py-6 text-sm leading-relaxed">
            <section>
              <h3 className="font-semibold">{t('reportsNotes.1-informasi-umum')}</h3>
              <p className="mt-1 text-muted-foreground">{company.name} {t('reportsNotes.adalah-perseroan-terbatas-dengan-npwp')} <span className="num">{company.npwp}</span>{t('reportsNotes.dikukuhkan-sebagai-pengusaha-kena-pajak-se')}</p>
            </section>
            <section>
              <h3 className="font-semibold">{t('reportsNotes.2-dasar-penyusunan')}</h3>
              <p className="mt-1 text-muted-foreground">{t('reportsNotes.laporan-keuangan-disusun-sesuai-standar-ak')}</p>
            </section>
            <section>
              <h3 className="font-semibold">{t('reportsNotes.3-kebijakan-akuntansi-penting')}</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                <li>{t('reportsNotes.pendapatan-diakui-saat-barang-diserahkan-a')}</li>
                <li>{t('reportsNotes.persediaan-dicatat-sebesar-biaya-perolehan')}</li>
                <li>{t('reportsNotes.ppn-keluaran-dan-ppn-masukan-yang-dapat-di')}</li>
                <li>{t('reportsNotes.laba-tahun-berjalan-dihitung-dari-pendapat')}</li>
              </ul>
            </section>
            <p className="rounded-md border border-dashed bg-background px-4 py-3 text-xs text-muted-foreground">{t('reportsNotes.bagian-1-sampai-3-dibuat-dari-pengaturan-p')}</p>
            {notes.map((n, i) => (
              <section key={i} className="space-y-1.5">
                <label htmlFor={`note-${i}`} className="block font-semibold">{i + 4}. {n.title}</label>
                <Textarea
                  id={`note-${i}`}
                  rows={3}
                  value={n.text}
                  disabled={!allowed.ok}
                  placeholder={t('reportsNotes.belum-ada-pengungkapan-untuk-periode-ini')}
                  onChange={(e) => setNotes(notes.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                  className="bg-card"
                />
              </section>
            ))}
          </div>
          <footer className="flex flex-wrap items-start gap-3 border-t px-6 py-4">
            <GuardedButton allowed={allowed} onClick={() => fakeSave(undefined, t('reportsNotes.pengungkapan-periode-desember-2026-akan-di'))}>{t('reportsNotes.simpan-pengungkapan')}</GuardedButton>
            {allowed.ok && <Button variant="outline" className="h-9" onClick={() => setNotes([...notes, { title: t('reportsNotes.pengungkapan-lain'), text: '' }])}><Plus /> {t('reportsNotes.tambah-bagian')}</Button>}
          </footer>
        </article>
      </NoDataYet>
    </>
  );
}
