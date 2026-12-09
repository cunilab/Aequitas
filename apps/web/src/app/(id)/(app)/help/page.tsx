'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { EmptyState, PageHeader, Panel } from '@/components/kit';
import { useTranslations } from 'next-intl';

export default function HelpPage() {
  const t = useTranslations();
const GUIDES = [
  { title: t('help.menyiapkan-pembukuan-perusahaan'), href: '/onboarding' },
  { title: t('help.membuat-faktur-penjualan-pertama'), href: '/sales/new' },
  { title: t('help.menerima-pembayaran-yang-dipotong-pph-23'), href: '/payments/receive' },
  { title: t('help.memeriksa-ppn-sebelum-lapor'), href: '/tax/vat' },
  { title: t('help.menutup-buku-bulanan'), href: '/period-close' },
];
const TERMS = [
  ['PKP', t('help.pengusaha-kena-pajak-pengusaha-yang-dikuku')],
  [t('appShell.non-pkp'), t('help.pengusaha-yang-belum-dikukuhkan-tidak-bole')],
  ['DPP', t('help.dasar-pengenaan-pajak-yaitu-nilai-yang-dik')],
  [t('taxVat.ppn-keluaran'), t('help.ppn-yang-dipungut-saat-menjual-terutang-se')],
  [t('purchasesNew.ppn-masukan'), t('help.ppn-yang-dibayar-saat-membeli-bisa-dikredi')],
  [t('invoiceDetail.faktur-pajak'), t('help.bukti-pungutan-ppn-yang-dibuat-di-coretax')],
  [t('tax.titik-pajak'), t('help.saat-ppn-terutang-tanggal-barang-diserahka')],
  [t('help.masa-pajak'), t('help.satu-bulan-kalender-spt-masa-ppn-dan-pph-d')],
  ['NPWP', t('help.nomor-pokok-wajib-pajak-16-digit')],
  ['NITKU', t('help.nomor-identitas-tempat-kegiatan-usaha-disi')],
  [t('taxWithholdingSlips.bukti-potong'), t('help.bukti-bahwa-pajak-penghasilan-misalnya-pph')],
  [t('tax.coretax'), t('help.sistem-administrasi-pajak-djp-pengunggahan')],
  [t('onboarding.sak-emkm'), t('help.standar-akuntansi-untuk-usaha-mikro-kecil')],
  [t('dashboard.posting'), t('help.memasukkan-draf-ke-buku-besar-entri-yang-s')],
  ['Tutup buku', t('help.mengunci-satu-bulan-sehingga-posting-baru')],
];

  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const rows = TERMS.filter(([t, d]) => !query || t.toLowerCase().includes(query) || d.toLowerCase().includes(query));
  return (
    <>
      <PageHeader title={t('help.bantuan')} description={t('help.panduan-singkat-dan-daftar-istilah-pajak-d')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Panel title={t('help.daftar-istilah')} flush>
          <div className="border-b px-5 py-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <label htmlFor="search-term" className="sr-only">{t('help.cari-istilah')}</label>
              <Input id="search-term" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('help.cari-istilah-misalnya-dpp')} className="h-9 bg-card pl-8" />
            </div>
          </div>
          {rows.length === 0 ? (
            <EmptyState icon={SearchX} title={t('help.istilah-tidak-ditemukan')}>{t('help.coba-kata-lain-atau-hubungi-tim-dukungan')}</EmptyState>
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
          <Panel title={t('help.panduan')} flush>
            <ul className="divide-y text-sm">
              {GUIDES.map((g) => (
                <li key={g.href}><Link href={g.href} className="block px-5 py-3 hover:bg-muted/60 hover:underline">{g.title}</Link></li>
              ))}
            </ul>
          </Panel>
          <Panel title={t('help.butuh-bantuan')}>
            <p className="text-sm text-muted-foreground">{t('help.aequitas-bukan-konsultan-pajak-untuk-keput')}</p>
          </Panel>
        </aside>
      </div>
    </>
  );
}
