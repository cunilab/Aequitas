// Prototype-only demo data. Numbers follow the PRD worked example (section 12):
// six posted December 2026 entries (plus one voided sale and its reversal, which net to zero),
// profit 4,600,000, total assets 31,508,000. Nothing here is persisted.

export type RoleId = 'preparer' | 'reviewer' | 'closer' | 'admin' | 'auditor';
export type AccountKind = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export type EntryStatus = 'draft' | 'posted';

export interface Company {
  id: string;
  name: string;
  shortName: string;
  npwp: string;
  nitku: string;
  framework: 'SAK EMKM';
  pkp: { status: 'pkp' | 'non_pkp'; since?: string; sppkp?: string };
  fiscalYearStart: string;
  activePeriod: string;
  hasData: boolean;
}

export interface Actor {
  id: string;
  name: string;
  role: RoleId;
}

export interface Account {
  code: string;
  name: string;
  kind: AccountKind;
  group: string;
  active: boolean;
}

export interface Party {
  id: string;
  name: string;
  /** Customer, vendor, both, or a non-trading counterparty (payroll, bank). */
  kind: 'customer' | 'supplier' | 'both' | 'other';
  npwp: string;
  nitku: string;
  nik?: string;
  pkp: boolean;
  address: string;
  email?: string;
}

export interface JournalLine {
  account: string;
  debit: number;
  credit: number;
  partyId?: string;
  memo?: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  status: EntryStatus;
  memo: string;
  source: 'manual' | 'sales_tax_invoice' | 'purchase_bill' | 'payment' | 'vat_settlement' | 'reversal';
  reversalOf?: string;
  partyId?: string;
  taxDocId?: string;
  draftedBy: string;
  draftedAt: string;
  postedBy?: string;
  postedAt?: string;
  selfPosted?: boolean;
  lines: JournalLine[];
}

export type ReviewTrack = 'prepared' | 'reviewed';
export type DjpTrack = 'not_exported' | 'exported' | 'submitted' | 'djp_approved' | 'djp_rejected' | 'cancelled' | 'replaced';
export type CreditTrack = 'pending' | 'creditable' | 'non_creditable';

export interface TaxEvent {
  at: string;
  track: 'review' | 'djp' | 'credit' | 'report';
  label: string;
  by: string;
  note?: string;
}

export interface TaxDocument {
  id: string;
  kind: 'output_tax_invoice' | 'input_tax_invoice' | 'withholding_slip_issued' | 'withholding_slip_received';
  taxType: 'PPN' | 'PPh 21' | 'PPh 23';
  partyId: string;
  entryId: string;
  taxPointDate: string;
  taxInvoiceDate?: string;
  coretaxNumber?: string;
  invoicePeriod: string;
  sellingPrice: number;
  dpp: number;
  tax: number;
  tracks: {
    review: ReviewTrack;
    djp: DjpTrack;
    credit?: CreditTrack;
    reportedPeriod?: string;
  };
  flag?: string;
  events: TaxEvent[];
}

export interface AuditEvent {
  seq: number;
  at: string;
  actor: string;
  role: RoleId;
  action: 'POSTING' | 'REVERSAL' | 'LOCK' | 'UNLOCK' | 'SETTINGS' | 'DRAFT';
  target: string;
  summary: string;
  reason?: string;
  selfPosted?: boolean;
}

export interface BankLine {
  id: string;
  date: string;
  description: string;
  amount: number; // + in, - out
  matchedEntryId?: string;
}

// ---------------------------------------------------------------------------

export const companies: Company[] = [
  {
    id: 'nsp',
    name: 'PT Nusantara Solusi Persada',
    shortName: 'Nusantara Solusi',
    npwp: '0123 4567 8901 2345',
    nitku: '0123456789012345000000',
    framework: 'SAK EMKM',
    pkp: { status: 'pkp', since: '2026-12-01', sppkp: 'S-1207/PKP/WPJ.04/KP.0303/2026' },
    fiscalYearStart: 'Januari',
    activePeriod: '2026-12',
    hasData: true,
  },
  {
    id: 'smj',
    name: 'CV Sinar Mandiri Jaya',
    shortName: 'Sinar Mandiri',
    npwp: '0987 6543 2109 8765',
    nitku: '0987654321098765000000',
    framework: 'SAK EMKM',
    pkp: { status: 'non_pkp' },
    fiscalYearStart: 'Januari',
    activePeriod: '2026-12',
    hasData: false,
  },
];

export const roles: { id: RoleId; label: string; can: string }[] = [
  { id: 'preparer', label: 'Penyusun', can: 'Menyusun draf jurnal dan dokumen pajak' },
  { id: 'reviewer', label: 'Peninjau', can: 'Memposting draf yang disusun orang lain' },
  { id: 'closer', label: 'Penutup Buku', can: 'Mengunci dan membuka periode, menyetor PPN' },
  { id: 'admin', label: 'Admin', can: 'Mengelola akun, anggota dan pengaturan' },
  { id: 'auditor', label: 'Auditor', can: 'Hanya membaca' },
];

export const actors: Actor[] = [
  { id: 'siti', name: 'Siti Rahmawati', role: 'preparer' },
  { id: 'budi', name: 'Budi Santoso', role: 'reviewer' },
  { id: 'rina', name: 'Rina Wijaya', role: 'closer' },
  { id: 'andi', name: 'Andi Pratama', role: 'admin' },
  { id: 'dewi', name: 'Dewi Lestari', role: 'auditor' },
];

export const accounts: Account[] = [
  { code: '1-1010', name: 'Kas', kind: 'asset', group: 'Aset lancar', active: true },
  { code: '1-1020', name: 'Piutang usaha', kind: 'asset', group: 'Aset lancar', active: true },
  { code: '1-1030', name: 'Persediaan', kind: 'asset', group: 'Aset lancar', active: true },
  { code: '1-1040', name: 'PPN masukan', kind: 'asset', group: 'Aset lancar', active: true },
  { code: '1-1050', name: 'PPN masukan ditangguhkan', kind: 'asset', group: 'Aset lancar', active: true },
  { code: '1-1060', name: 'PPh 23 dibayar dimuka', kind: 'asset', group: 'Aset lancar', active: true },
  { code: '2-1010', name: 'Utang usaha', kind: 'liability', group: 'Liabilitas jangka pendek', active: true },
  { code: '2-1020', name: 'Utang PPN keluaran', kind: 'liability', group: 'Liabilitas jangka pendek', active: true },
  { code: '2-1030', name: 'Utang PPh 21', kind: 'liability', group: 'Liabilitas jangka pendek', active: true },
  { code: '2-1040', name: 'Utang PPh 23', kind: 'liability', group: 'Liabilitas jangka pendek', active: true },
  { code: '3-1010', name: 'Modal disetor', kind: 'equity', group: 'Ekuitas', active: true },
  { code: '4-1010', name: 'Pendapatan', kind: 'revenue', group: 'Pendapatan usaha', active: true },
  { code: '5-1010', name: 'Beban jasa', kind: 'expense', group: 'Beban usaha', active: true },
  { code: '5-1020', name: 'Beban gaji', kind: 'expense', group: 'Beban usaha', active: true },
  { code: '5-1030', name: 'Beban administrasi bank', kind: 'expense', group: 'Beban usaha', active: true },
  { code: '5-1090', name: 'Beban lain-lain', kind: 'expense', group: 'Beban usaha', active: false },
];

export const parties: Party[] = [
  { id: 'cahaya', name: 'PT Cahaya Abadi Teknik', kind: 'customer', npwp: '0712 3456 7890 1234', nitku: '0712345678901234000000', pkp: true, address: 'Jl. Industri Raya No. 12, Cikarang, Bekasi', email: 'keuangan@cahayaabadi.co.id' },
  { id: 'sumber', name: 'CV Sumber Makmur', kind: 'supplier', npwp: '0823 4567 8901 2345', nitku: '0823456789012345000000', pkp: true, address: 'Jl. Pasar Baru No. 45, Bandung', email: 'admin@sumbermakmur.id' },
  { id: 'arunika', name: 'PT Arunika Konsultan', kind: 'supplier', npwp: '0934 5678 9012 3456', nitku: '0934567890123456000000', pkp: true, address: 'Gedung Arunika Lt. 7, Jl. Sudirman Kav. 21, Jakarta Selatan' },
  { id: 'lintas', name: 'PT Lintas Niaga Sejahtera', kind: 'both', npwp: '0645 6789 0123 4567', nitku: '0645678901234567000000', pkp: true, address: 'Jl. Pemuda No. 88, Surabaya', email: 'ap@lintasniaga.co.id' },
  { id: 'sari', name: 'Toko Sari Rejeki', kind: 'customer', npwp: '—', nitku: '—', nik: '3273 0156 0890 0003', pkp: false, address: 'Jl. Cihampelas No. 3, Bandung' },
  { id: 'karyawan', name: 'Karyawan (gaji Desember)', kind: 'other', npwp: '—', nitku: '—', pkp: false, address: '—' },
  { id: 'bank', name: 'Bank Central Asia', kind: 'other', npwp: '—', nitku: '—', pkp: false, address: '—' },
];

export const entries: JournalEntry[] = [
  {
    id: 'JE-2026-1201',
    date: '2026-12-01',
    status: 'posted',
    memo: 'Setoran modal awal pemegang saham',
    source: 'manual',
    draftedBy: 'siti',
    draftedAt: '2026-12-01T09:12',
    postedBy: 'budi',
    postedAt: '2026-12-01T10:05',
    lines: [
      { account: '1-1010', debit: 20_000_000, credit: 0 },
      { account: '3-1010', debit: 0, credit: 20_000_000 },
    ],
  },
  {
    id: 'JE-2026-1202',
    date: '2026-12-06',
    status: 'posted',
    memo: 'Penjualan barang ke PT Cahaya Abadi Teknik',
    source: 'sales_tax_invoice',
    partyId: 'cahaya',
    taxDocId: 'FK-2026-0001',
    draftedBy: 'siti',
    draftedAt: '2026-12-06T13:40',
    postedBy: 'budi',
    postedAt: '2026-12-06T15:02',
    lines: [
      { account: '1-1020', debit: 13_320_000, credit: 0, partyId: 'cahaya' },
      { account: '4-1010', debit: 0, credit: 12_000_000 },
      { account: '2-1020', debit: 0, credit: 1_320_000 },
    ],
  },
  {
    id: 'JE-2026-1203',
    date: '2026-12-10',
    status: 'posted',
    memo: 'Pembelian persediaan secara kredit dari CV Sumber Makmur',
    source: 'purchase_bill',
    partyId: 'sumber',
    taxDocId: 'FM-2026-0001',
    draftedBy: 'siti',
    draftedAt: '2026-12-10T10:21',
    postedBy: 'budi',
    postedAt: '2026-12-10T11:47',
    lines: [
      { account: '1-1030', debit: 6_000_000, credit: 0 },
      { account: '1-1040', debit: 660_000, credit: 0 },
      { account: '2-1010', debit: 0, credit: 6_660_000, partyId: 'sumber' },
    ],
  },
  {
    id: 'JE-2026-1204',
    date: '2026-12-15',
    status: 'posted',
    memo: 'Jasa konsultan sistem, dibayar tunai',
    source: 'payment',
    partyId: 'arunika',
    taxDocId: 'FM-2026-0002',
    draftedBy: 'siti',
    draftedAt: '2026-12-15T09:03',
    postedBy: 'budi',
    postedAt: '2026-12-15T09:58',
    lines: [
      { account: '5-1010', debit: 2_400_000, credit: 0 },
      { account: '1-1040', debit: 264_000, credit: 0 },
      { account: '2-1040', debit: 0, credit: 48_000, partyId: 'arunika' },
      { account: '1-1010', debit: 0, credit: 2_616_000 },
    ],
  },
  {
    id: 'JE-2026-1209',
    date: '2026-12-18',
    status: 'posted',
    memo: 'Penjualan jasa instalasi ke PT Lintas Niaga Sejahtera (dibatalkan)',
    source: 'sales_tax_invoice',
    partyId: 'lintas',
    taxDocId: 'FK-2026-0003',
    draftedBy: 'siti',
    draftedAt: '2026-12-18T09:30',
    postedBy: 'budi',
    postedAt: '2026-12-18T10:02',
    lines: [
      { account: '1-1020', debit: 3_330_000, credit: 0, partyId: 'lintas' },
      { account: '4-1010', debit: 0, credit: 3_000_000 },
      { account: '2-1020', debit: 0, credit: 330_000 },
    ],
  },
  {
    id: 'JE-2026-1210',
    date: '2026-12-19',
    status: 'posted',
    memo: 'Pembalikan JE-2026-1209: faktur INV-2026-0003 dibatalkan, harga salah',
    source: 'reversal',
    reversalOf: 'JE-2026-1209',
    partyId: 'lintas',
    draftedBy: 'siti',
    draftedAt: '2026-12-19T08:40',
    postedBy: 'budi',
    postedAt: '2026-12-19T09:15',
    lines: [
      { account: '4-1010', debit: 3_000_000, credit: 0 },
      { account: '2-1020', debit: 330_000, credit: 0 },
      { account: '1-1020', debit: 0, credit: 3_330_000, partyId: 'lintas' },
    ],
  },
  {
    id: 'JE-2026-1205',
    date: '2026-12-25',
    status: 'posted',
    memo: 'Gaji karyawan Desember 2026',
    source: 'manual',
    partyId: 'karyawan',
    taxDocId: 'BP-2026-0002',
    draftedBy: 'siti',
    draftedAt: '2026-12-24T16:30',
    postedBy: 'budi',
    postedAt: '2026-12-25T08:15',
    lines: [
      { account: '5-1020', debit: 5_000_000, credit: 0 },
      { account: '2-1030', debit: 0, credit: 200_000 },
      { account: '1-1010', debit: 0, credit: 4_800_000 },
    ],
  },
  {
    id: 'JE-2026-1206',
    date: '2026-12-30',
    status: 'posted',
    memo: 'Penyetoran PPN masa Desember 2026',
    source: 'vat_settlement',
    draftedBy: 'rina',
    draftedAt: '2026-12-30T14:00',
    postedBy: 'rina',
    postedAt: '2026-12-30T14:20',
    lines: [
      { account: '2-1020', debit: 1_320_000, credit: 0 },
      { account: '1-1040', debit: 0, credit: 924_000 },
      { account: '1-1010', debit: 0, credit: 396_000 },
    ],
  },
  {
    id: 'JE-2026-1207-DRF',
    date: '2026-12-31',
    status: 'draft',
    memo: 'Penjualan barang ke PT Lintas Niaga Sejahtera',
    source: 'sales_tax_invoice',
    partyId: 'lintas',
    taxDocId: 'FK-2026-0002',
    draftedBy: 'siti',
    draftedAt: '2026-12-31T10:10',
    lines: [
      { account: '1-1020', debit: 6_660_000, credit: 0, partyId: 'lintas' },
      { account: '4-1010', debit: 0, credit: 6_000_000 },
      { account: '2-1020', debit: 0, credit: 660_000 },
    ],
  },
  {
    id: 'JE-2026-1208-DRF',
    date: '2026-12-31',
    status: 'draft',
    memo: 'Biaya administrasi bank Desember',
    source: 'manual',
    partyId: 'bank',
    draftedBy: 'budi',
    draftedAt: '2026-12-31T11:25',
    lines: [
      { account: '5-1030', debit: 50_000, credit: 0 },
      { account: '1-1010', debit: 0, credit: 50_000 },
    ],
  },
  {
    id: 'JE-2026-1211-DRF',
    date: '2026-12-31',
    status: 'draft',
    memo: 'Penerimaan pembayaran INV-2026-0001 dari PT Cahaya Abadi Teknik, dipotong PPh 23',
    source: 'payment',
    partyId: 'cahaya',
    taxDocId: 'BPM-2026-0001',
    draftedBy: 'siti',
    draftedAt: '2026-12-31T14:05',
    lines: [
      { account: '1-1010', debit: 13_080_000, credit: 0 },
      { account: '1-1060', debit: 240_000, credit: 0, partyId: 'cahaya' },
      { account: '1-1020', debit: 0, credit: 13_320_000, partyId: 'cahaya' },
    ],
  },
];

export const taxDocuments: TaxDocument[] = [
  {
    id: 'FK-2026-0001',
    kind: 'output_tax_invoice',
    taxType: 'PPN',
    partyId: 'cahaya',
    entryId: 'JE-2026-1202',
    taxPointDate: '2026-12-06',
    taxInvoiceDate: '2026-12-06',
    coretaxNumber: '04002600000123',
    invoicePeriod: '2026-12',
    sellingPrice: 12_000_000,
    dpp: 11_000_000,
    tax: 1_320_000,
    tracks: { review: 'reviewed', djp: 'djp_approved', reportedPeriod: '2026-12' },
    events: [
      { at: '2026-12-06T13:45', track: 'review', label: 'Disiapkan', by: 'siti' },
      { at: '2026-12-06T15:05', track: 'review', label: 'Ditinjau', by: 'budi' },
      { at: '2026-12-06T15:20', track: 'djp', label: 'Diekspor (XML)', by: 'siti' },
      { at: '2026-12-06T16:02', track: 'djp', label: 'Diunggah ke Coretax', by: 'siti' },
      { at: '2026-12-07T09:30', track: 'djp', label: 'Disetujui DJP', by: 'siti', note: 'Nomor faktur 04002600000123 dicatat dari Coretax' },
      { at: '2026-12-31T16:00', track: 'report', label: 'Dilaporkan', by: 'rina', note: 'SPT Masa PPN Desember 2026' },
    ],
  },
  {
    id: 'FK-2026-0002',
    kind: 'output_tax_invoice',
    taxType: 'PPN',
    partyId: 'lintas',
    entryId: 'JE-2026-1207-DRF',
    taxPointDate: '2026-12-31',
    invoicePeriod: '2026-12',
    sellingPrice: 6_000_000,
    dpp: 5_500_000,
    tax: 660_000,
    tracks: { review: 'prepared', djp: 'not_exported' },
    flag: 'Faktur belum terbit. PPN Rp 660.000 tetap terutang sejak titik pajak 31 Des 2026.',
    events: [{ at: '2026-12-31T10:12', track: 'review', label: 'Disiapkan', by: 'siti' }],
  },
  {
    id: 'FK-2026-0003',
    kind: 'output_tax_invoice',
    taxType: 'PPN',
    partyId: 'lintas',
    entryId: 'JE-2026-1209',
    taxPointDate: '2026-12-18',
    taxInvoiceDate: '2026-12-18',
    coretaxNumber: '04002600000188',
    invoicePeriod: '2026-12',
    sellingPrice: 3_000_000,
    dpp: 2_750_000,
    tax: 330_000,
    tracks: { review: 'reviewed', djp: 'cancelled' },
    events: [
      { at: '2026-12-18T09:32', track: 'review', label: 'Disiapkan', by: 'siti' },
      { at: '2026-12-18T10:04', track: 'review', label: 'Ditinjau', by: 'budi' },
      { at: '2026-12-18T11:20', track: 'djp', label: 'Disetujui DJP', by: 'siti', note: 'Nomor faktur 04002600000188 dicatat dari Coretax' },
      { at: '2026-12-19T09:00', track: 'djp', label: 'Dibatalkan di Coretax', by: 'siti', note: 'Harga salah; jurnal dibalik dengan JE-2026-1210' },
    ],
  },
  {
    id: 'FM-2026-0001',
    kind: 'input_tax_invoice',
    taxType: 'PPN',
    partyId: 'sumber',
    entryId: 'JE-2026-1203',
    taxPointDate: '2026-12-10',
    taxInvoiceDate: '2026-12-10',
    coretaxNumber: '04002600004417',
    invoicePeriod: '2026-12',
    sellingPrice: 6_000_000,
    dpp: 5_500_000,
    tax: 660_000,
    tracks: { review: 'reviewed', djp: 'djp_approved', credit: 'creditable', reportedPeriod: '2026-12' },
    events: [
      { at: '2026-12-10T10:25', track: 'review', label: 'Disiapkan', by: 'siti' },
      { at: '2026-12-10T11:40', track: 'review', label: 'Ditinjau', by: 'budi' },
      { at: '2026-12-10T11:41', track: 'djp', label: 'Disetujui DJP', by: 'siti', note: 'Faktur dari penjual, nomor dicatat dari Coretax' },
      { at: '2026-12-10T11:45', track: 'credit', label: 'Dapat dikreditkan', by: 'budi', note: 'Dikreditkan masa Desember 2026' },
      { at: '2026-12-31T16:00', track: 'report', label: 'Dilaporkan', by: 'rina' },
    ],
  },
  {
    id: 'FM-2026-0002',
    kind: 'input_tax_invoice',
    taxType: 'PPN',
    partyId: 'arunika',
    entryId: 'JE-2026-1204',
    taxPointDate: '2026-12-15',
    taxInvoiceDate: '2026-12-15',
    coretaxNumber: '04002600005102',
    invoicePeriod: '2026-12',
    sellingPrice: 2_400_000,
    dpp: 2_200_000,
    tax: 264_000,
    tracks: { review: 'reviewed', djp: 'djp_approved', credit: 'creditable', reportedPeriod: '2026-12' },
    events: [
      { at: '2026-12-15T09:05', track: 'review', label: 'Disiapkan', by: 'siti' },
      { at: '2026-12-15T09:50', track: 'review', label: 'Ditinjau', by: 'budi' },
      { at: '2026-12-15T09:52', track: 'djp', label: 'Disetujui DJP', by: 'siti' },
      { at: '2026-12-15T09:55', track: 'credit', label: 'Dapat dikreditkan', by: 'budi' },
      { at: '2026-12-31T16:00', track: 'report', label: 'Dilaporkan', by: 'rina' },
    ],
  },
  {
    id: 'BP-2026-0001',
    kind: 'withholding_slip_issued',
    taxType: 'PPh 23',
    partyId: 'arunika',
    entryId: 'JE-2026-1204',
    taxPointDate: '2026-12-15',
    invoicePeriod: '2026-12',
    sellingPrice: 2_400_000,
    dpp: 2_400_000,
    tax: 48_000,
    tracks: { review: 'reviewed', djp: 'submitted' },
    flag: 'Bukti potong menunggu tanda tangan di Coretax. Setor paling lambat 15 Jan 2027.',
    events: [
      { at: '2026-12-15T09:10', track: 'review', label: 'Disiapkan', by: 'siti' },
      { at: '2026-12-15T09:58', track: 'review', label: 'Ditinjau', by: 'budi' },
      { at: '2026-12-16T10:00', track: 'djp', label: 'Diekspor (XML)', by: 'siti' },
      { at: '2026-12-16T10:30', track: 'djp', label: 'Diunggah ke Coretax', by: 'siti' },
    ],
  },
  {
    id: 'BP-2026-0002',
    kind: 'withholding_slip_issued',
    taxType: 'PPh 21',
    partyId: 'karyawan',
    entryId: 'JE-2026-1205',
    taxPointDate: '2026-12-25',
    coretaxNumber: '2612A0000031',
    invoicePeriod: '2026-12',
    sellingPrice: 5_000_000,
    dpp: 5_000_000,
    tax: 200_000,
    tracks: { review: 'reviewed', djp: 'djp_approved' },
    events: [
      { at: '2026-12-24T16:35', track: 'review', label: 'Disiapkan', by: 'siti' },
      { at: '2026-12-25T08:10', track: 'review', label: 'Ditinjau', by: 'budi' },
      { at: '2026-12-26T11:00', track: 'djp', label: 'Disetujui DJP', by: 'siti', note: 'e-Bupot 21 terbit' },
    ],
  },
  {
    id: 'BPM-2026-0001',
    kind: 'withholding_slip_received',
    taxType: 'PPh 23',
    partyId: 'cahaya',
    entryId: 'JE-2026-1211-DRF',
    taxPointDate: '2026-12-31',
    coretaxNumber: '2612B0000874',
    invoicePeriod: '2026-12',
    sellingPrice: 12_000_000,
    dpp: 12_000_000,
    tax: 240_000,
    tracks: { review: 'prepared', djp: 'djp_approved' },
    events: [
      { at: '2026-12-31T13:50', track: 'djp', label: 'Diterima dari pemotong', by: 'siti', note: 'Bukti potong dari PT Cahaya Abadi Teknik, nomor dicatat dari Coretax' },
      { at: '2026-12-31T14:05', track: 'review', label: 'Disiapkan', by: 'siti' },
    ],
  },
];

export const auditEvents: AuditEvent[] = [
  { seq: 1, at: '2026-12-01T08:30', actor: 'andi', role: 'admin', action: 'SETTINGS', target: 'Perusahaan', summary: 'Kerangka pelaporan ditetapkan: SAK EMKM, berlaku 1 Des 2026', reason: 'Pengaturan awal perusahaan' },
  { seq: 2, at: '2026-12-01T08:34', actor: 'andi', role: 'admin', action: 'SETTINGS', target: 'Perusahaan', summary: 'Status PKP dicatat sejak masa Desember 2026', reason: 'Sesuai SPPKP S-1207/PKP/WPJ.04/KP.0303/2026' },
  { seq: 3, at: '2026-12-01T10:05', actor: 'budi', role: 'reviewer', action: 'POSTING', target: 'JE-2026-1201', summary: 'Draf → diposting senilai Rp 20.000.000' },
  { seq: 4, at: '2026-12-06T15:02', actor: 'budi', role: 'reviewer', action: 'POSTING', target: 'JE-2026-1202', summary: 'Draf → diposting senilai Rp 13.320.000' },
  { seq: 5, at: '2026-12-10T11:47', actor: 'budi', role: 'reviewer', action: 'POSTING', target: 'JE-2026-1203', summary: 'Draf → diposting senilai Rp 6.660.000' },
  { seq: 6, at: '2026-12-15T09:58', actor: 'budi', role: 'reviewer', action: 'POSTING', target: 'JE-2026-1204', summary: 'Draf → diposting senilai Rp 2.664.000' },
  { seq: 7, at: '2026-12-18T10:02', actor: 'budi', role: 'reviewer', action: 'POSTING', target: 'JE-2026-1209', summary: 'Draf → diposting senilai Rp 3.330.000' },
  { seq: 8, at: '2026-12-19T09:15', actor: 'budi', role: 'reviewer', action: 'REVERSAL', target: 'JE-2026-1210', summary: 'Membalik JE-2026-1209 senilai Rp 3.330.000; INV-2026-0003 dibatalkan', reason: 'Harga salah, faktur diterbitkan ulang' },
  { seq: 9, at: '2026-12-25T08:15', actor: 'budi', role: 'reviewer', action: 'POSTING', target: 'JE-2026-1205', summary: 'Draf → diposting senilai Rp 5.000.000' },
  { seq: 10, at: '2026-12-30T14:20', actor: 'rina', role: 'closer', action: 'POSTING', target: 'JE-2026-1206', summary: 'Usulan setoran PPN → diposting senilai Rp 1.320.000', reason: 'Setoran PPN dari baris PPN yang sudah diposting' },
  { seq: 11, at: '2026-12-31T10:10', actor: 'siti', role: 'preparer', action: 'DRAFT', target: 'JE-2026-1207-DRF', summary: 'Draf dibuat senilai Rp 6.660.000' },
  { seq: 12, at: '2026-12-31T11:25', actor: 'budi', role: 'reviewer', action: 'DRAFT', target: 'JE-2026-1208-DRF', summary: 'Draf dibuat senilai Rp 50.000' },
  { seq: 13, at: '2026-12-31T14:05', actor: 'siti', role: 'preparer', action: 'DRAFT', target: 'JE-2026-1211-DRF', summary: 'Draf penerimaan pembayaran dibuat senilai Rp 13.320.000' },
];

// Bank statement (BCA giro) for December. The 396,000 VAT payment has not cleared yet.
export const bankStatement = {
  account: 'BCA Giro 123-456-7890',
  closingBalance: 12_584_000,
  lines: [
    { id: 'b1', date: '2026-12-01', description: 'SETORAN MODAL PT NUSANTARA SOLUSI', amount: 20_000_000, matchedEntryId: 'JE-2026-1201' },
    { id: 'b2', date: '2026-12-15', description: 'TRF KE PT ARUNIKA KONSULTAN', amount: -2_616_000, matchedEntryId: 'JE-2026-1204' },
    { id: 'b3', date: '2026-12-25', description: 'PAYROLL DES 2026', amount: -4_800_000, matchedEntryId: 'JE-2026-1205' },
  ] as BankLine[],
  outstanding: [{ entryId: 'JE-2026-1206', date: '2026-12-30', description: 'Penyetoran PPN masa Desember 2026', amount: -396_000 }],
};

// Rows parsed from an uploaded CSV, shown on the review worksheet (never posted).
export const csvPreview = {
  fileName: 'mutasi-bca-desember-2026.csv',
  rows: [
    { row: 2, date: '01/12/2026', description: 'SETORAN MODAL PT NUSANTARA SOLUSI', amount: 20_000_000, suggestion: 'JE-2026-1201', state: 'matched' as const },
    { row: 3, date: '15/12/2026', description: 'TRF KE PT ARUNIKA KONSULTAN', amount: -2_616_000, suggestion: 'JE-2026-1204', state: 'matched' as const },
    { row: 4, date: '25/12/2026', description: 'PAYROLL DES 2026', amount: -4_800_000, suggestion: 'JE-2026-1205', state: 'matched' as const },
    { row: 5, date: '31/12/2026', description: 'BIAYA ADM', amount: -50_000, suggestion: 'JE-2026-1208-DRF', state: 'draft' as const },
    { row: 6, date: '32/12/2026', description: 'BUNGA JASA GIRO', amount: 12_500, state: 'error' as const, error: 'Tanggal tidak valid (32/12/2026). Perbaiki di file lalu unggah ulang.' },
  ],
};

export const members = [
  { actor: 'siti', email: 'siti@nusantarasolusi.co.id', roles: ['preparer'] as RoleId[] },
  { actor: 'budi', email: 'budi@nusantarasolusi.co.id', roles: ['reviewer', 'preparer'] as RoleId[] },
  { actor: 'rina', email: 'rina@nusantarasolusi.co.id', roles: ['closer'] as RoleId[] },
  { actor: 'andi', email: 'andi@nusantarasolusi.co.id', roles: ['admin'] as RoleId[] },
  { actor: 'dewi', email: 'dewi@kap-lestari.co.id', roles: ['auditor'] as RoleId[] },
];

export const invites = [{ email: 'fajar@nusantarasolusi.co.id', roles: ['preparer'] as RoleId[], sentAt: '2026-12-29T10:00', by: 'andi' }];

// ---------------------------------------------------------------------------
// Business documents. Each posted document links to exactly one journal entry.

export type DocStatus = 'draft' | 'posted' | 'partial' | 'paid' | 'voided';

export interface Invoice {
  id: string;
  kind: 'sales' | 'purchases';
  partyId: string;
  /** Vendor's own number on a bill; customer invoices use `id`. */
  reference?: string;
  date: string;
  dueDate: string;
  description: string;
  subtotal: number;
  dpp: number;
  vat: number;
  total: number;
  entryId: string;
  taxDocId?: string;
  status: DocStatus;
  reversedBy?: string;
  voidReason?: string;
}

export const invoices: Invoice[] = [
  { id: 'INV-2026-0001', kind: 'sales', partyId: 'cahaya', date: '2026-12-06', dueDate: '2027-01-05', description: 'Perangkat jaringan kantor, 2 paket', subtotal: 12_000_000, dpp: 11_000_000, vat: 1_320_000, total: 13_320_000, entryId: 'JE-2026-1202', taxDocId: 'FK-2026-0001', status: 'posted' },
  { id: 'INV-2026-0003', kind: 'sales', partyId: 'lintas', date: '2026-12-18', dueDate: '2027-01-17', description: 'Jasa instalasi jaringan', subtotal: 3_000_000, dpp: 2_750_000, vat: 330_000, total: 3_330_000, entryId: 'JE-2026-1209', taxDocId: 'FK-2026-0003', status: 'voided', reversedBy: 'JE-2026-1210', voidReason: 'Harga salah, faktur diterbitkan ulang sebagai INV-2026-0002' },
  { id: 'INV-2026-0002', kind: 'sales', partyId: 'lintas', date: '2026-12-31', dueDate: '2027-01-30', description: 'Perangkat jaringan kantor, 1 paket', subtotal: 6_000_000, dpp: 5_500_000, vat: 660_000, total: 6_660_000, entryId: 'JE-2026-1207-DRF', taxDocId: 'FK-2026-0002', status: 'draft' },
  { id: 'BILL-2026-0001', kind: 'purchases', partyId: 'sumber', reference: 'SM/INV/2026/1210', date: '2026-12-10', dueDate: '2027-01-09', description: 'Persediaan kabel dan perangkat', subtotal: 6_000_000, dpp: 5_500_000, vat: 660_000, total: 6_660_000, entryId: 'JE-2026-1203', taxDocId: 'FM-2026-0001', status: 'posted' },
  { id: 'BILL-2026-0002', kind: 'purchases', partyId: 'arunika', reference: 'ARK-2026-118', date: '2026-12-15', dueDate: '2026-12-15', description: 'Jasa konsultan sistem', subtotal: 2_400_000, dpp: 2_200_000, vat: 264_000, total: 2_664_000, entryId: 'JE-2026-1204', taxDocId: 'FM-2026-0002', status: 'paid' },
];

export interface Payment {
  id: string;
  direction: 'in' | 'out';
  partyId: string;
  date: string;
  cashAccount: string;
  cash: number;
  withheld: number;
  withholdingType?: 'PPh 23';
  taxDocId?: string;
  allocations: { invoiceId: string; amount: number }[];
  entryId: string;
  status: 'draft' | 'posted';
}

export const payments: Payment[] = [
  { id: 'PAY-2026-0001', direction: 'out', partyId: 'arunika', date: '2026-12-15', cashAccount: '1-1010', cash: 2_616_000, withheld: 48_000, withholdingType: 'PPh 23', taxDocId: 'BP-2026-0001', allocations: [{ invoiceId: 'BILL-2026-0002', amount: 2_664_000 }], entryId: 'JE-2026-1204', status: 'posted' },
  { id: 'PAY-2026-0002', direction: 'in', partyId: 'cahaya', date: '2026-12-31', cashAccount: '1-1010', cash: 13_080_000, withheld: 240_000, withholdingType: 'PPh 23', taxDocId: 'BPM-2026-0001', allocations: [{ invoiceId: 'INV-2026-0001', amount: 13_320_000 }], entryId: 'JE-2026-1211-DRF', status: 'draft' },
];

/** Settled = cash + withheld tax of posted payments only (drafts settle nothing yet). */
export const settledOf = (invoiceId: string) =>
  payments.filter((p) => p.status === 'posted').flatMap((p) => p.allocations).filter((a) => a.invoiceId === invoiceId).reduce((s, a) => s + a.amount, 0);
export const invoiceById = (id: string) => invoices.find((i) => i.id === id);
export const paymentById = (id: string) => payments.find((p) => p.id === id);

// Loaded tax rules: a rate is used only when its row exists, with its legal source and dates.
export const taxRules = [
  { id: 'pmk131-ordinary', tax: 'PPN', label: 'PPN tarif umum: DPP 11/12 × 12%', basis: 'DPP 11/12 dari harga jual, tarif 12/100', from: '2025-01-01', to: undefined as string | undefined, source: 'PMK 131 Tahun 2024', url: 'https://jdih.kemenkeu.go.id/', loaded: true },
  { id: 'pph23-jasa-lain', tax: 'PPh 23', label: 'PPh 23 atas jasa lain (contoh dimuat)', basis: '2/100 dari jumlah bruto, tanpa PPN', from: '2026-12-01', to: undefined as string | undefined, source: 'UU PPh Pasal 23; dimuat untuk uji', url: 'https://jdih.kemenkeu.go.id/', loaded: true },
  { id: 'pph4-2', tax: 'PPh 4(2)', label: 'PPh final Pasal 4 ayat (2)', basis: 'Belum dimuat', from: '—', to: undefined as string | undefined, source: 'Belum dibaca', url: '', loaded: false },
];

export const pkpHistory = [
  { status: 'non_pkp' as const, from: '2026-11', to: '2026-11', ref: 'Pendaftaran NPWP badan', by: 'andi', at: '2026-12-01T08:20' },
  { status: 'pkp' as const, from: '2026-12', to: undefined as string | undefined, ref: 'SPPKP S-1207/PKP/WPJ.04/KP.0303/2026', by: 'andi', at: '2026-12-01T08:34' },
];

export interface Notice {
  id: string;
  at: string;
  kind: 'task' | 'tax' | 'close' | 'system';
  title: string;
  body: string;
  href: string;
  read: boolean;
}

export const notices: Notice[] = [
  { id: 'n1', at: '2026-12-31T14:05', kind: 'task', title: 'Draf pembayaran menunggu posting', body: 'Siti menyusun PAY-2026-0002 dari PT Cahaya Abadi Teknik senilai Rp 13.320.000.', href: '/payments/PAY-2026-0002', read: false },
  { id: 'n2', at: '2026-12-31T10:12', kind: 'tax', title: 'Faktur FK-2026-0002 belum terbit', body: 'PPN Rp 660.000 tetap terutang untuk masa Desember. Unggah ke Coretax paling lambat 20 Jan 2027.', href: '/tax/FK-2026-0002', read: false },
  { id: 'n3', at: '2026-12-30T14:20', kind: 'close', title: 'Setoran PPN Desember diposting', body: 'Rina memposting setoran PPN Rp 396.000. Lapor SPT Masa PPN paling lambat 31 Jan 2027.', href: '/tax/vat', read: false },
  { id: 'n4', at: '2026-12-29T10:00', kind: 'system', title: 'Undangan terkirim', body: 'Andi mengundang fajar@nusantarasolusi.co.id sebagai Penyusun.', href: '/settings/users', read: true },
  { id: 'n5', at: '2026-12-16T10:30', kind: 'tax', title: 'Bukti potong PPh 23 diunggah', body: 'BP-2026-0001 menunggu persetujuan di Coretax. Setor Rp 48.000 paling lambat 15 Jan 2027.', href: '/tax/BP-2026-0001', read: true },
];

// ---------------------------------------------------------------------------
// Lookups and derived views (display only; the real app derives these server-side).

export const accountByCode = (code: string) => accounts.find((a) => a.code === code)!;
export const actorById = (id: string) => actors.find((a) => a.id === id)!;
export const partyById = (id?: string) => parties.find((p) => p.id === id);
export const roleLabel = (id: RoleId) => roles.find((r) => r.id === id)!.label;
export const entryById = (id: string) => entries.find((e) => e.id === id);
export const taxDocById = (id: string) => taxDocuments.find((t) => t.id === id);

export const posted = entries.filter((e) => e.status === 'posted');
export const drafts = entries.filter((e) => e.status === 'draft');
export const entryTotal = (e: JournalEntry) => e.lines.reduce((s, l) => s + l.debit, 0);

const debitNormal = (kind: AccountKind) => kind === 'asset' || kind === 'expense';

/** Net balance on the account's normal side, from posted lines only. */
export function balanceOf(code: string) {
  const kind = accountByCode(code).kind;
  let d = 0;
  let c = 0;
  for (const e of posted) for (const l of e.lines) if (l.account === code) { d += l.debit; c += l.credit; }
  return debitNormal(kind) ? d - c : c - d;
}

export function trialBalance() {
  const rows = accounts
    .map((a) => {
      const b = balanceOf(a.code);
      const debitSide = debitNormal(a.kind) ? b >= 0 : b < 0;
      return { account: a, debit: debitSide ? Math.abs(b) : 0, credit: debitSide ? 0 : Math.abs(b) };
    })
    .filter((r) => r.debit !== 0 || r.credit !== 0);
  return {
    rows,
    debit: rows.reduce((s, r) => s + r.debit, 0),
    credit: rows.reduce((s, r) => s + r.credit, 0),
  };
}

export function ledgerLines() {
  return posted.flatMap((e) =>
    e.lines.map((l, i) => ({ key: `${e.id}-${i}`, entry: e, line: l, account: accountByCode(l.account) })),
  );
}

const sumKind = (kind: AccountKind) =>
  accounts.filter((a) => a.kind === kind).reduce((s, a) => s + balanceOf(a.code), 0);

export function statements() {
  const income = sumKind('revenue');
  const expense = sumKind('expense');
  const profit = income - expense;
  const assets = sumKind('asset');
  const liabilities = sumKind('liability');
  const paidIn = sumKind('equity');
  const retained = 0; // first fiscal year: no prior Saldo laba
  return { income, expense, profit, assets, liabilities, paidIn, retained, equity: paidIn + retained + profit };
}

export const grossPosted = () => posted.reduce((s, e) => s + entryTotal(e), 0);

/** Open receivable (+) or payable (−… shown positive) for a party, from posted lines only. */
export function partyBalance(partyId: string) {
  let receivable = 0;
  let payable = 0;
  for (const e of posted)
    for (const l of e.lines)
      if (l.partyId === partyId) {
        if (l.account === '1-1020') receivable += l.debit - l.credit;
        if (l.account === '2-1010') payable += l.credit - l.debit;
      }
  return { receivable, payable };
}
