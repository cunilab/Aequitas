import type { Metadata } from 'next';
import Link from 'next/link';
import type { ComponentType } from 'react';
import { BookCheck, History, Landmark, Lock, Scale, Users } from 'lucide-react';
import { LinkButton, PhaseBadge, Pill } from '@/components/kit';
import { balanceOf, drafts, entryTotal, grossPosted, statements } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';

// The docs worker is routed at /docs on the web app's custom domain (apps/web/worker.mjs, wrangler.jsonc).
const DOCS_URL = 'https://aequitas.andresholivin.tech/docs';

type Lang = 'id' | 'en';
type Feature = { icon: ComponentType<{ className?: string }>; title: string; body: string };
type TaxRow = { rule: string; body: string; phase?: 2 | 3 };

const copy = {
  id: {
    title: 'Aequitas — Pembukuan dan pajak untuk perusahaan Indonesia',
    description:
      'Buku besar bersama untuk PT dan CV di Indonesia: jurnal seimbang, pemeriksa terpisah, tutup buku bulanan dan laporan SAK EMKM, dalam Rupiah dan Bahasa Indonesia.',
    nav: { features: 'Fitur', how: 'Cara kerja', tax: 'Pajak', faq: 'Tanya jawab', docs: 'Panduan', pricing: 'Harga', signIn: 'Masuk', menu: 'Navigasi utama' },
    switchTo: { href: '/en', label: 'English', short: 'EN', lang: 'en' },
    hero: {
      title: 'Pembukuan perusahaan yang seimbang, dari jurnal sampai laporan.',
      body: 'Aequitas adalah buku besar bersama untuk PT dan CV di Indonesia. Satu orang menyusun jurnal, orang lain memeriksa dan mempostingnya, lalu periode dikunci. Semua dalam Rupiah dan Bahasa Indonesia, dengan laporan SAK EMKM.',
      primary: 'Masuk',
      secondary: 'Baca panduan',
      status: 'Aequitas masih dikembangkan. Yang bisa dicoba sekarang adalah prototipe tampilan dengan data contoh; tidak ada yang disimpan.',
      accounts: 'Akun dibuat oleh tim Aequitas untuk pelanggan berlangganan. Tidak ada pendaftaran mandiri.',
    },
    visual: {
      label: 'Contoh dasbor Aequitas',
      caption: 'Dasbor prototipe dengan data contoh PT Nusantara Solusi Persada.',
    },
    features: {
      title: 'Apa yang dikerjakan Aequitas',
      intro: 'Untuk perusahaan jasa dengan lebih dari satu orang di bagian keuangan, dan konsultan yang memeriksa bukunya.',
      items: [
        { icon: Scale, title: 'Jurnal yang selalu seimbang', body: 'Pembukuan berpasangan dalam Rupiah utuh. Jurnal tidak bisa diposting sebelum debit sama dengan kredit.' },
        { icon: Users, title: 'Penyusun dan pemeriksa terpisah', body: 'Lima peran: Penyusun, Peninjau, Penutup, Manajer dan Auditor. Orang yang menyusun jurnal tidak bisa mempostingnya sendiri.' },
        { icon: BookCheck, title: 'Laporan SAK EMKM', body: 'Laporan posisi keuangan, laporan laba rugi dan catatan atas laporan keuangan, dengan kolom pembanding, langsung dari buku besar.' },
        { icon: Landmark, title: 'Rekonsiliasi bank', body: 'Unggah mutasi rekening dalam CSV atau catat manual, lalu cocokkan di lembar kerja. Tidak ada koneksi langsung ke bank, dan tidak ada yang terposting otomatis.' },
        { icon: Lock, title: 'Tutup buku bulanan', body: 'Kunci periode setelah diperiksa. Membuka kembali periode harus disertai alasan, dan alasannya tercatat.' },
        { icon: History, title: 'Jejak audit', body: 'Catatan siapa melakukan apa dan kapan, yang hanya bisa ditambah. Jurnal yang sudah diposting tidak bisa dihapus; koreksi dibuat lewat jurnal pembalik.' },
      ] satisfies Feature[],
    },
    how: {
      title: 'Cara kerjanya',
      steps: [
        { title: 'Siapkan perusahaan', body: 'Isi identitas dan NPWP, pilih bagan akun Indonesia, lalu masukkan saldo awal.' },
        { title: 'Catat transaksi', body: 'Buat tagihan pelanggan, pembayaran dan jurnal manual sebagai draf.' },
        { title: 'Periksa dan posting', body: 'Peninjau, bukan penyusunnya, memeriksa draf lalu mempostingnya ke buku besar.' },
        { title: 'Tutup dan laporkan', body: 'Cocokkan bank, kunci bulan itu, lalu lihat laporan SAK EMKM.' },
      ],
    },
    tax: {
      title: 'Dibuat untuk aturan Indonesia',
      intro:
        'Aturan pajak di Aequitas dicatat bersama tanggal berlakunya. Aequitas tidak terhubung ke Coretax dan tidak menerbitkan nomor faktur atau bukti potong: Anda mengunggah di Coretax, lalu mencatat nomor dari DJP di Aequitas.',
      ruleHead: 'Aturan',
      bodyHead: 'Yang dilakukan Aequitas',
      later: (p: number) => `Menyusul di fase ${p}`,
      now: 'Rilis pertama',
      rows: [
        { rule: 'SAK EMKM', body: 'Tiga laporan keuangan untuk perusahaan yang memenuhi syarat, dengan pemisahan saldo laba dan laba tahun berjalan.' },
        { rule: 'PPN 12%', body: 'PPN 12% dari DPP 11/12 harga jual (PMK 131/2024) untuk PKP, dihitung sejak tanggal pengukuhan di SPPKP.', phase: 2 },
        { rule: 'e-Faktur di Coretax', body: 'Daftar dokumen pajak: nomor faktur dari Coretax diketik atau ditempel, dan statusnya dilacak.', phase: 2 },
        { rule: 'PPh 23', body: 'Pemotongan dicatat di jurnal pembelian dari jumlah e-Bupot atau aturan tarif yang dimuat perusahaan. Tarif tidak ditanam di aplikasi.', phase: 2 },
        { rule: 'SAK EP', body: 'Paket lima laporan dari buku besar yang sama, setelah standarnya selesai dipetakan.', phase: 3 },
      ] satisfies TaxRow[],
      outTitle: 'Belum dicakup',
      out: 'PPh 21 (tabel TER), PPh Badan, aset tetap dan penyusutan, persediaan, multi mata uang, dan koneksi API ke Coretax atau bank.',
      note: 'Aequitas membantu pembukuan, bukan memberi nasihat pajak. Periksa perlakuan pajak perusahaan Anda dengan konsultan pajak.',
    },
    pricing: {
      title: 'Harga dan akses',
      body: 'Aequitas dijual sebagai langganan per perusahaan. Tim Aequitas membuat perusahaan dan akun pemiliknya setelah pembayaran, lalu mengirim tautan aktivasi.',
      items: [
        { title: 'Harga segera hadir', body: 'Paket dan harga langganan belum diumumkan.' },
        { title: 'Permintaan akses segera hadir', body: 'Formulir untuk meminta akses belum dibuka. Pelanggan yang sudah berlangganan bisa langsung masuk.' },
      ],
    },
    faq: {
      title: 'Tanya jawab',
      items: [
        { q: 'Untuk siapa Aequitas?', a: 'PT dan CV di Indonesia yang wajib pajak badan, terutama perusahaan jasa tanpa persediaan, dengan lebih dari satu orang yang mengerjakan pembukuan.' },
        { q: 'Apakah Aequitas melaporkan pajak ke DJP untuk saya?', a: 'Tidak. Aequitas tidak terhubung ke Coretax. Pelaporan tetap Anda lakukan di Coretax, lalu nomor yang diterbitkan DJP dicatat di Aequitas.' },
        { q: 'Apakah aplikasinya berbahasa Inggris?', a: 'Halaman ini dan panduannya tersedia dalam dua bahasa. Aplikasinya berbahasa Indonesia, karena pembukuan di Indonesia wajib dalam Bahasa Indonesia dan Rupiah.' },
        { q: 'Bagaimana kalau ada jurnal yang salah?', a: 'Jurnal yang sudah diposting tidak bisa diubah atau dihapus. Koreksinya dibuat dengan jurnal pembalik yang tertaut ke jurnal aslinya, dan keduanya tercatat di jejak audit.' },
        { q: 'Bisakah konsultan atau auditor kami ikut melihat?', a: 'Bisa. Peran Auditor hanya bisa membaca buku, laporan dan jejak audit, tanpa bisa mengubah apa pun.' },
        { q: 'Bagaimana cara mendapatkan akun?', a: 'Akun dibuat oleh tim Aequitas untuk pelanggan berlangganan; tidak ada pendaftaran mandiri. Pemilik bisnis menerima tautan aktivasi, lalu meminta akun tambahan untuk stafnya dari dalam aplikasi. Permintaan akses untuk pelanggan baru segera hadir.' },
        { q: 'Berapa harganya?', a: 'Harga segera hadir. Aequitas akan dijual sebagai langganan per perusahaan.' },
        { q: 'Bisakah tim Aequitas melihat buku kami?', a: 'Hanya bila pemilik bisnis memberi akses dukungan: baca saja, untuk satu area, paling lama 24 jam, dan bisa dicabut kapan saja. Setiap tampilan dicatat di jejak audit perusahaan.' },
        { q: 'Apakah data bisa dihapus?', a: 'Catatan tidak dihapus. Kontak dan akun diarsipkan, draf dibuang sebagai status, dan jurnal yang diposting dikoreksi dengan pembalik. Setiap perubahan punya riwayat versi.' },
        { q: 'Apakah sudah bisa dipakai?', a: 'Belum untuk pembukuan sungguhan. Aequitas masih dikembangkan; yang tersedia sekarang adalah prototipe tampilan dengan data contoh.' },
      ],
    },
    cta: { title: 'Sudah berlangganan?', body: 'Masuk dengan akun yang dibuat tim Aequitas, atau baca panduan untuk melihat cara kerja tiap fitur.' },
    footer: {
      law: 'Pembukuan di Indonesia wajib dalam Bahasa Indonesia dan Rupiah (UU KUP Pasal 28).',
      language: 'Bahasa',
    },
  },
  en: {
    title: 'Aequitas — Bookkeeping and tax for Indonesian companies',
    description:
      'A shared ledger for Indonesian PTs and CVs: balanced journals, separate reviewers, monthly close and SAK EMKM statements, kept in rupiah and Indonesian.',
    nav: { features: 'Features', how: 'How it works', tax: 'Tax', faq: 'FAQ', docs: 'Docs', pricing: 'Pricing', signIn: 'Sign in', menu: 'Main navigation' },
    switchTo: { href: '/', label: 'Bahasa Indonesia', short: 'ID', lang: 'id' },
    hero: {
      title: 'Company books that balance, from journal to statements.',
      body: 'Aequitas is a shared ledger for Indonesian PTs and CVs. One person drafts the journal, another reviews and posts it, then the period is locked. Everything is kept in rupiah and Indonesian, with SAK EMKM statements.',
      primary: 'Sign in',
      secondary: 'Read the docs',
      status: 'Aequitas is still in development. What you can try today is a clickable prototype with sample data; nothing is saved.',
      accounts: 'Accounts are created by the Aequitas team for subscribers. There is no self sign-up.',
    },
    visual: {
      label: 'Sample Aequitas dashboard',
      caption: 'The prototype dashboard with sample data for PT Nusantara Solusi Persada. The app itself is in Indonesian.',
    },
    features: {
      title: 'What Aequitas does',
      intro: 'For service companies with more than one person in finance, and the consultants who review their books.',
      items: [
        { icon: Scale, title: 'Journals that always balance', body: 'Double-entry bookkeeping in whole rupiah. A journal cannot be posted until debits equal credits.' },
        { icon: Users, title: 'Separate drafting and review', body: 'Five roles: Preparer, Reviewer, Closer, Manager and Auditor. Whoever drafts a journal cannot post it themselves.' },
        { icon: BookCheck, title: 'SAK EMKM statements', body: 'Statement of financial position, income statement and notes, with a comparative column, straight from the ledger.' },
        { icon: Landmark, title: 'Bank reconciliation', body: 'Upload a bank statement CSV or enter lines by hand, then match them in a worksheet. No live bank connection, and nothing posts automatically.' },
        { icon: Lock, title: 'Monthly close', body: 'Lock a period once it is reviewed. Reopening one requires a reason, and the reason is recorded.' },
        { icon: History, title: 'Audit trail', body: 'An append-only record of who did what, and when. Posted journals cannot be deleted; corrections are made with a reversing entry.' },
      ] satisfies Feature[],
    },
    how: {
      title: 'How it works',
      steps: [
        { title: 'Set up the company', body: 'Enter its details and NPWP, choose an Indonesian chart of accounts, and enter opening balances.' },
        { title: 'Record transactions', body: 'Create customer invoices, payments and manual journals as drafts.' },
        { title: 'Review and post', body: 'A reviewer, not the person who drafted it, checks each draft and posts it to the ledger.' },
        { title: 'Close and report', body: 'Reconcile the bank, lock the month, and read the SAK EMKM statements.' },
      ],
    },
    tax: {
      title: 'Built for Indonesian rules',
      intro:
        'Tax rules in Aequitas are stored with the date they take effect. Aequitas does not connect to Coretax and does not issue tax invoice or withholding slip numbers: you upload in Coretax, then record the numbers DJP issues in Aequitas.',
      ruleHead: 'Rule',
      bodyHead: 'What Aequitas does',
      later: (p: number) => `Coming in phase ${p}`,
      now: 'First release',
      rows: [
        { rule: 'SAK EMKM', body: 'Three financial statements for eligible companies, with retained earnings split from current-year profit.' },
        { rule: 'PPN 12%', body: 'VAT at 12% of a base of 11/12 of the selling price (PMK 131/2024) for VAT-registered companies (PKP), from the date on their SPPKP letter.', phase: 2 },
        { rule: 'e-Faktur in Coretax', body: 'A tax document register: Coretax invoice numbers are typed or pasted in, and their status is tracked.', phase: 2 },
        { rule: 'PPh 23', body: 'Withholding is recorded on purchase journals from e-Bupot amounts or rate rules the company loads. No rate is built into the app.', phase: 2 },
        { rule: 'SAK EP', body: 'A five-statement pack from the same ledger, once the standard has been mapped.', phase: 3 },
      ] satisfies TaxRow[],
      outTitle: 'Not covered',
      out: 'PPh 21 (TER tables), corporate income tax, fixed assets and depreciation, inventory, multiple currencies, and API connections to Coretax or banks.',
      note: 'Aequitas helps you keep the books; it does not give tax advice. Check your company’s tax treatment with a tax consultant.',
    },
    pricing: {
      title: 'Pricing and access',
      body: 'Aequitas is sold as a subscription per company. After payment, the Aequitas team creates the company and its owner account, then sends an activation link.',
      items: [
        { title: 'Pricing coming soon', body: 'Subscription plans and prices have not been announced yet.' },
        { title: 'Access requests coming soon', body: 'The form to request access is not open yet. Existing subscribers can sign in now.' },
      ],
    },
    faq: {
      title: 'Questions',
      items: [
        { q: 'Who is Aequitas for?', a: 'Indonesian PTs and CVs that file as corporate taxpayers, especially service companies without inventory, where more than one person works on the books.' },
        { q: 'Does Aequitas file taxes with DJP for me?', a: 'No. Aequitas does not connect to Coretax. You still file in Coretax, then record the numbers DJP issues in Aequitas.' },
        { q: 'Is the app in English?', a: 'This page and the docs are in both languages. The app is in Indonesian, because Indonesian law requires books to be kept in Indonesian and rupiah.' },
        { q: 'What if a journal is wrong?', a: 'Posted journals cannot be edited or deleted. A correction is a reversing entry linked to the original, and both appear in the audit trail.' },
        { q: 'Can our consultant or auditor look at the books?', a: 'Yes. The Auditor role can read the books, statements and audit trail, and cannot change anything.' },
        { q: 'How do I get an account?', a: 'Accounts are created by the Aequitas team for subscribers; there is no self sign-up. The business owner receives an activation link, then requests extra logins for their staff from inside the app. Access requests for new customers are coming soon.' },
        { q: 'How much does it cost?', a: 'Pricing is coming soon. Aequitas will be sold as a subscription per company.' },
        { q: 'Can the Aequitas team see our books?', a: 'Only when the business owner grants support access: read-only, for one area, for at most 24 hours, and revocable at any time. Every view is recorded in the company audit trail.' },
        { q: 'Can data be deleted?', a: 'Records are never deleted. Contacts and accounts are archived, drafts are discarded as a status, and posted journals are corrected with a reversal. Every change keeps a version history.' },
        { q: 'Can I use it today?', a: 'Not for real books yet. Aequitas is still in development; what is available now is a clickable prototype with sample data.' },
      ],
    },
    cta: { title: 'Already a subscriber?', body: 'Sign in with the account the Aequitas team created for you, or read the docs to see how each feature works.' },
    footer: {
      law: 'Books in Indonesia must be kept in Indonesian and rupiah (UU KUP Article 28).',
      language: 'Language',
    },
  },
};

export function landingMetadata(lang: Lang): Metadata {
  const t = copy[lang];
  return {
    title: t.title,
    description: t.description,
    alternates: { languages: { id: '/', en: '/en' } },
  };
}

function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M12 3v17M5 20h14M4 8h16" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M4 8l-2.5 6h5L4 8zM20 8l-2.5 6h5L20 8z" fill="currentColor" opacity=".9" />
    </svg>
  );
}

/** Component-built dashboard mock from the prototype's sample data; its labels stay Indonesian like the app (D-23). */
function DashboardMock({ label }: { label: string }) {
  const s = statements();
  const total = grossPosted();
  const figures = [
    { label: 'Kas', value: balanceOf('1-1010') },
    { label: 'Piutang usaha', value: balanceOf('1-1020') },
    { label: 'Laba tahun berjalan', value: s.profit },
  ];
  return (
    <div role="img" aria-label={label} className="overflow-hidden rounded-lg border bg-card shadow-[0_1px_2px_rgb(21_25_28/0.04),0_12px_32px_-12px_rgb(21_25_28/0.12)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3 sm:px-5">
        <Mark className="size-4 text-primary" />
        <span className="text-sm font-medium">PT Nusantara Solusi Persada</span>
        <span className="text-sm text-muted-foreground">Desember 2026</span>
        <Pill tone="accent" className="ml-auto">Periode terbuka</Pill>
      </div>
      <div className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {figures.map((f) => (
          <div key={f.label} className="flex items-baseline justify-between gap-4 px-4 py-3 sm:block sm:px-5 sm:py-4">
            <div className="text-xs text-muted-foreground">{f.label}</div>
            <div className="num font-semibold tracking-tight sm:mt-1 sm:text-lg">{rp(f.value)}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 border-t lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:divide-x">
        <div className="min-w-0 px-4 py-4 sm:px-5">
          <div className="mb-2 text-sm font-medium">Menunggu pemeriksaan</div>
          <ul className="divide-y text-sm">
            {drafts.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2.5">
                <span className="num hidden w-36 shrink-0 text-muted-foreground sm:block">{e.id}</span>
                <span className="min-w-0 flex-1 truncate">{e.memo}</span>
                <span className="num text-right">{num(entryTotal(e))}</span>
                <Pill tone="warning">Draf</Pill>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 border-t px-4 py-4 sm:px-5 lg:border-t-0">
          <div className="mb-2 text-sm font-medium">Neraca saldo</div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Total debit</dt><dd className="num">{num(total)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Total kredit</dt><dd className="num">{num(total)}</dd></div>
          </dl>
          <div className="mt-3 rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground">Seimbang</div>
        </div>
      </div>
    </div>
  );
}

export function Landing({ lang }: { lang: Lang }) {
  const t = copy[lang];
  const home = lang === 'id' ? '/' : '/en';
  const sw = t.switchTo;
  const langLink = (className: string) => (
    <a href={sw.href} hrefLang={sw.lang} lang={sw.lang} className={className}>
      <span className="sm:hidden" aria-hidden>{sw.short}</span>
      <span className="hidden sm:inline">{sw.label}</span>
      <span className="sr-only sm:hidden">{sw.label}</span>
    </a>
  );
  const section = 'mx-auto w-full max-w-6xl px-5 sm:px-8';

  return (
    <>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm">
        {lang === 'id' ? 'Langsung ke konten' : 'Skip to content'}
      </a>
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
        <div className={`${section} flex h-14 items-center gap-2 sm:gap-6`}>
          <Link href={home} className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <Mark className="size-6 text-primary" />
            Aequitas
          </Link>
          <nav aria-label={t.nav.menu} className="hidden lg:block">
            <ul className="flex gap-5 text-sm text-muted-foreground">
              <li><a href="#features" className="hover:text-foreground">{t.nav.features}</a></li>
              <li><a href="#how-it-works" className="hover:text-foreground">{t.nav.how}</a></li>
              <li><a href="#tax" className="hover:text-foreground">{t.nav.tax}</a></li>
              <li><a href="#pricing" className="hover:text-foreground">{t.nav.pricing}</a></li>
              <li><a href="#faq" className="hover:text-foreground">{t.nav.faq}</a></li>
              <li><a href={DOCS_URL} className="hover:text-foreground">{t.nav.docs}</a></li>
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            {langLink('rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground')}
            <LinkButton href="/login" className="px-2.5 sm:px-3.5">{t.nav.signIn}</LinkButton>
          </div>
        </div>
      </header>

      <main id="content" className="flex-1">
        <section aria-labelledby="title" className={`${section} pt-14 pb-12 sm:pt-20 sm:pb-16`}>
          <h1 id="title" className="max-w-[20ch] text-[2rem] leading-[1.15] font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.1]">
            {t.hero.title}
          </h1>
          <p className="mt-5 max-w-[62ch] text-base leading-relaxed text-muted-foreground sm:text-lg">{t.hero.body}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <LinkButton href="/login" className="h-10 px-4">{t.hero.primary}</LinkButton>
            <LinkButton href={DOCS_URL} variant="outline" className="h-10 px-4">{t.hero.secondary}</LinkButton>
          </div>
          <p className="mt-6 max-w-[62ch] text-sm text-muted-foreground">{t.hero.accounts} {t.hero.status}</p>

          <figure className="mt-12 sm:mt-16">
            <DashboardMock label={t.visual.label} />
            <figcaption className="mt-3 text-sm text-muted-foreground">{t.visual.caption}</figcaption>
          </figure>
        </section>

        <section id="features" aria-labelledby="features-title" className="scroll-mt-16 border-t bg-card">
          <div className={`${section} py-16 sm:py-20`}>
            <h2 id="features-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.features.title}</h2>
            <p className="mt-3 max-w-[60ch] text-muted-foreground">{t.features.intro}</p>
            <ul className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
              {t.features.items.map(({ icon: Icon, title, body }) => (
                <li key={title} className="border-t pt-5">
                  <Icon className="size-5 text-primary" aria-hidden />
                  <h3 className="mt-3 font-medium">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-16 border-t">
          <div className={`${section} py-16 sm:py-20`}>
            <h2 id="how-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.how.title}</h2>
            <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
              {t.how.steps.map((step, i) => (
                <li key={step.title} className="relative">
                  <div className="flex items-center gap-3">
                    <span className="num flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/40 text-sm font-medium text-primary" aria-hidden>{i + 1}</span>
                    {i < t.how.steps.length - 1 && <span className="hidden h-px flex-1 bg-border lg:block" aria-hidden />}
                  </div>
                  <h3 className="mt-4 font-medium">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground lg:pr-4">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="tax" aria-labelledby="tax-title" className="scroll-mt-16 border-t bg-card">
          <div className={`${section} py-16 sm:py-20`}>
            <h2 id="tax-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.tax.title}</h2>
            <p className="mt-3 max-w-[68ch] leading-relaxed text-muted-foreground">{t.tax.intro}</p>
            <table className="mt-10 w-full text-sm">
              <thead className="sr-only md:not-sr-only">
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="pb-2.5 font-normal md:w-48">{t.tax.ruleHead}</th>
                  <th scope="col" className="pb-2.5 font-normal">{t.tax.bodyHead}</th>
                  <th scope="col" className="pb-2.5 font-normal md:w-44"><span className="sr-only">Status</span></th>
                </tr>
              </thead>
              <tbody>
                {t.tax.rows.map((r) => (
                  <tr key={r.rule} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 border-b py-4 md:table-row md:py-0">
                    <th scope="row" className="text-left font-medium md:py-4 md:pr-6 md:align-top">{r.rule}</th>
                    <td className="col-span-2 row-start-2 leading-relaxed text-muted-foreground md:py-4 md:pr-6 md:align-top">{r.body}</td>
                    <td className="col-start-2 row-start-1 text-right md:py-4 md:align-top">
                      {r.phase ? <PhaseBadge phase={r.phase} label={t.tax.later(r.phase)} /> : <Pill tone="accent">{t.tax.now}</Pill>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="text-sm font-medium">{t.tax.outTitle}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t.tax.out}</p>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground md:pt-6">{t.tax.note}</p>
            </div>
          </div>
        </section>

        <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-16 border-t">
          <div className={`${section} grid gap-8 py-16 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16`}>
            <div>
              <h2 id="pricing-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.pricing.title}</h2>
              <p className="mt-3 max-w-[48ch] leading-relaxed text-muted-foreground">{t.pricing.body}</p>
            </div>
            <ul className="grid gap-6 sm:grid-cols-2">
              {t.pricing.items.map((i) => (
                <li key={i.title} className="rounded-lg border border-dashed p-5">
                  <h3 className="font-medium">{i.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{i.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16 border-t bg-card">
          <div className={`${section} grid gap-8 py-16 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16`}>
            <h2 id="faq-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.faq.title}</h2>
            <div className="divide-y border-y">
              {t.faq.items.map((f) => (
                <details key={f.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span className="text-lg leading-none text-muted-foreground transition-transform group-open:rotate-45 motion-reduce:transition-none" aria-hidden>+</span>
                  </summary>
                  <p className="max-w-[65ch] pb-5 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="cta-title" className="border-t bg-primary text-primary-foreground">
          <div className={`${section} flex flex-col items-start gap-6 py-14 md:flex-row md:items-center md:justify-between`}>
            <div>
              <h2 id="cta-title" className="text-2xl font-semibold tracking-tight">{t.cta.title}</h2>
              <p className="mt-2 max-w-[56ch] text-primary-foreground/85">{t.cta.body}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <LinkButton href="/login" variant="secondary" className="h-10 px-4">{t.nav.signIn}</LinkButton>
              <LinkButton href={DOCS_URL} variant="ghost" className="h-10 border-primary-foreground/40 px-4 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground">{t.hero.secondary}</LinkButton>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className={`${section} flex flex-col gap-6 py-10 text-sm text-muted-foreground md:flex-row md:items-start md:justify-between`}>
          <div className="space-y-2">
            <Link href={home} className="flex items-center gap-2 font-semibold text-foreground">
              <Mark className="size-5 text-primary" />
              Aequitas
            </Link>
            <p className="max-w-[48ch]">{t.footer.law}</p>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            <li><a href={DOCS_URL} className="hover:text-foreground">{t.nav.docs}</a></li>
            <li><Link href="/login" className="hover:text-foreground">{t.nav.signIn}</Link></li>
            <li>{t.footer.language}: {langLink('hover:text-foreground underline underline-offset-4')}</li>
          </ul>
        </div>
      </footer>
    </>
  );
}
