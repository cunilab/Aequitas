// Prototype-only demo data. Numbers follow the PRD worked example (section 12):
// six posted December 2026 entries (plus one voided sale and its reversal, which net to zero),
// profit 4,600,000, total assets 31,508,000. Nothing here is persisted.

export type RoleId = 'owner' | 'preparer' | 'reviewer' | 'closer' | 'manager' | 'auditor';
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
  /** Subscription state the operator recorded (D-27); the demo switch overrides it for the active company. */
  subscription: Subscription;
  /** Actor id of the business owner membership (D-26). */
  owner: string;
  /** Seat limit: active named logins, Auditors included for now (D-34). */
  seats: number;
}

export type Subscription = 'active' | 'past_due' | 'suspended' | 'ended';
export const SUBSCRIPTION_LABEL: Record<Subscription, string> = {
  active: 'Aktif',
  past_due: 'Lewat jatuh tempo',
  suspended: 'Ditangguhkan',
  ended: 'Berakhir',
};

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
  /** Actor id, or `operator` / `system` for platform actions. */
  actor: string;
  role?: RoleId;
  action: 'POSTING' | 'REVERSAL' | 'LOCK' | 'UNLOCK' | 'SETTINGS' | 'DRAFT' | 'ACCESS' | 'MEMBERSHIP' | 'SUBSCRIPTION' | 'HISTORY' | 'EXPORT';
  target: string;
  summary: string;
  reason?: string;
  selfPosted?: boolean;
  /** Mirrored from the platform audit (an operator or scheduled action that affects this company). */
  platform?: boolean;
  /** A support view receipt, committed before the data was shown. */
  receipt?: boolean;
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
    subscription: 'active',
    owner: 'andi',
    seats: 8,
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
    subscription: 'past_due',
    owner: 'andi',
    seats: 1,
  },
];

export const roles: { id: RoleId; label: string; can: string }[] = [
  { id: 'preparer', label: 'Penyusun', can: 'Menyusun draf jurnal dan dokumen pajak' },
  { id: 'reviewer', label: 'Peninjau', can: 'Memposting draf yang disusun orang lain' },
  { id: 'closer', label: 'Penutup Buku', can: 'Mengunci dan membuka periode, menyetor PPN' },
  { id: 'manager', label: 'Manajer', can: 'Mengelola akun, anggota dan pengaturan' },
  { id: 'auditor', label: 'Auditor', can: 'Hanya membaca' },
];

export const actors: Actor[] = [
  { id: 'siti', name: 'Siti Rahmawati', role: 'preparer' },
  { id: 'budi', name: 'Budi Santoso', role: 'reviewer' },
  { id: 'rina', name: 'Rina Wijaya', role: 'closer' },
  { id: 'andi', name: 'Andi Pratama', role: 'manager' },
  { id: 'dewi', name: 'Dewi Lestari', role: 'auditor' },
  // Not picked by the role switcher (first actor per role wins) unless named explicitly.
  { id: 'maya', name: 'Maya Kusuma', role: 'manager' },
  { id: 'joko', name: 'Joko Susilo', role: 'preparer' },
  { id: 'fajar', name: 'Fajar Nugroho', role: 'preparer' },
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

const bookEvents: AuditEvent[] = [
  { seq: 1, at: '2026-12-01T08:30', actor: 'andi', role: 'manager', action: 'SETTINGS', target: 'Perusahaan', summary: 'Kerangka pelaporan ditetapkan: SAK EMKM, berlaku 1 Des 2026', reason: 'Pengaturan awal perusahaan' },
  { seq: 2, at: '2026-12-01T08:34', actor: 'andi', role: 'manager', action: 'SETTINGS', target: 'Perusahaan', summary: 'Status PKP dicatat sejak masa Desember 2026', reason: 'Sesuai SPPKP S-1207/PKP/WPJ.04/KP.0303/2026' },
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

// Access, membership, subscription, history and export events, including platform actions mirrored into the customer trail.
const accountEvents: AuditEvent[] = [
  { seq: 0, at: '2026-11-30T16:00', actor: 'operator', action: 'SUBSCRIPTION', target: 'Langganan', summary: 'Perusahaan dibuat dengan status Aktif setelah pembayaran', reason: 'Pembayaran kontrak 12 bulan diterima', platform: true },
  { seq: 0, at: '2026-11-30T16:05', actor: 'operator', action: 'MEMBERSHIP', target: 'Andi Pratama', summary: 'Akun pemilik bisnis dibuat; tautan aktivasi dikirim', platform: true },
  { seq: 0, at: '2026-12-01T08:10', actor: 'andi', role: 'manager', action: 'MEMBERSHIP', target: 'Andi Pratama', summary: 'Akun diaktifkan dan MFA dipasang' },
  { seq: 0, at: '2026-12-20T09:30', actor: 'andi', role: 'manager', action: 'HISTORY', target: 'PT Cahaya Abadi Teknik', summary: 'Kontak diubah v2 → v3: alamat', reason: 'Pindah kantor per 20 Des 2026' },
  { seq: 0, at: '2026-12-28T09:10', actor: 'andi', role: 'manager', action: 'MEMBERSHIP', target: 'fajar@nusantarasolusi.co.id', summary: 'Minta akun baru: Penyusun', reason: 'Staf keuangan baru mulai Januari' },
  { seq: 0, at: '2026-12-29T10:00', actor: 'operator', action: 'MEMBERSHIP', target: 'fajar@nusantarasolusi.co.id', summary: 'Permintaan akun dipenuhi; tautan aktivasi dikirim', platform: true },
  { seq: 0, at: '2026-12-30T08:40', actor: 'andi', role: 'manager', action: 'MEMBERSHIP', target: 'Joko Susilo', summary: 'Keanggotaan dinonaktifkan; semua sesi dicabut', reason: 'Kontrak magang selesai' },
  { seq: 0, at: '2026-12-30T11:00', actor: 'operator', action: 'ACCESS', target: 'Akses dukungan', summary: 'Rizky Hidayat meminta akses dukungan: Jurnal, 1 jam', reason: 'Tiket #1042: selisih saldo kas Desember', platform: true },
  { seq: 0, at: '2026-12-30T11:20', actor: 'andi', role: 'manager', action: 'ACCESS', target: 'Akses dukungan', summary: 'Disetujui dengan MFA: Rizky Hidayat, Jurnal, baca saja, sampai 30 Des 2026 12.20' },
  { seq: 0, at: '2026-12-30T11:24', actor: 'operator', action: 'ACCESS', target: 'Tanda terima tampilan', summary: 'Rizky Hidayat melihat daftar Jurnal Desember 2026 (13 entri, versi saat ini)', platform: true, receipt: true },
  { seq: 0, at: '2026-12-30T11:26', actor: 'operator', action: 'ACCESS', target: 'JE-2026-1205', summary: 'Rizky Hidayat melihat JE-2026-1205 v2; NPWP dan nomor rekening disamarkan', platform: true, receipt: true },
  { seq: 0, at: '2026-12-30T11:41', actor: 'andi', role: 'manager', action: 'ACCESS', target: 'Akses dukungan', summary: 'Akses dicabut oleh pemilik; sesi dukungan ditutup', reason: 'Masalah sudah dijelaskan' },
  { seq: 0, at: '2026-12-31T00:05', actor: 'system', action: 'SUBSCRIPTION', target: 'Langganan', summary: 'Tagihan langganan Januari 2027 diterbitkan, jatuh tempo 1 Jan 2027', platform: true },
  { seq: 0, at: '2026-12-31T13:00', actor: 'andi', role: 'manager', action: 'EXPORT', target: 'Ekspor lengkap', summary: 'Ekspor lengkap dibuat dengan MFA; tautan unduh berlaku 24 jam', reason: 'Arsip akhir tahun' },
];

/** One trail in recording order; `seq` is the commit sequence. */
export const auditEvents: AuditEvent[] = [...bookEvents, ...accountEvents]
  .sort((a, b) => a.at.localeCompare(b.at))
  .map((e, i) => ({ ...e, seq: i + 1 }));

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

export interface Member {
  actor: string;
  email: string;
  roles: RoleId[];
  active: boolean;
  lastSeen: string;
  /** The login's one current session (D-33), if signed in. */
  session?: { device: string; place: string; since: string };
}

export const members: Member[] = [
  { actor: 'andi', email: 'andi@nusantarasolusi.co.id', roles: ['manager'], active: true, lastSeen: '2026-12-31T13:00', session: { device: 'Chrome di macOS', place: 'Jakarta', since: '2026-12-31T08:02' } },
  { actor: 'maya', email: 'maya@nusantarasolusi.co.id', roles: ['manager'], active: true, lastSeen: '2026-12-30T17:20', session: { device: 'Firefox di Windows', place: 'Tangerang', since: '2026-12-30T08:15' } },
  { actor: 'siti', email: 'siti@nusantarasolusi.co.id', roles: ['preparer'], active: true, lastSeen: '2026-12-31T14:05', session: { device: 'Chrome di Windows', place: 'Jakarta', since: '2026-12-31T07:55' } },
  { actor: 'budi', email: 'budi@nusantarasolusi.co.id', roles: ['reviewer', 'preparer'], active: true, lastSeen: '2026-12-31T11:25', session: { device: 'Safari di iPad', place: 'Bekasi', since: '2026-12-31T09:40' } },
  { actor: 'rina', email: 'rina@nusantarasolusi.co.id', roles: ['closer'], active: true, lastSeen: '2026-12-30T14:20', session: { device: 'Edge di Windows', place: 'Jakarta', since: '2026-12-30T08:01' } },
  { actor: 'dewi', email: 'dewi@kap-lestari.co.id', roles: ['auditor'], active: true, lastSeen: '2026-12-22T09:00' },
  { actor: 'joko', email: 'joko@nusantarasolusi.co.id', roles: ['preparer'], active: false, lastSeen: '2026-12-29T16:45' },
];

export type LoginRequestStatus = 'pending' | 'fulfilled' | 'declined' | 'withdrawn';
export const LOGIN_REQUEST_LABEL: Record<LoginRequestStatus, string> = { pending: 'Menunggu', fulfilled: 'Dipenuhi', declined: 'Ditolak', withdrawn: 'Ditarik' };

/** "Minta akun baru" requests, per company, as the owner sees them. */
export const loginRequests: { company: string; email: string; roles: RoleId[]; purpose: string; at: string; status: LoginRequestStatus; note?: string }[] = [
  { company: 'nsp', email: 'lina@nusantarasolusi.co.id', roles: ['reviewer'], purpose: 'Peninjau kedua selama Budi cuti', at: '2026-12-31T10:30', status: 'pending' },
  { company: 'nsp', email: 'fajar@nusantarasolusi.co.id', roles: ['preparer'], purpose: 'Staf keuangan baru mulai Januari', at: '2026-12-28T09:10', status: 'fulfilled', note: 'Tautan aktivasi dikirim 29 Des 2026; belum diterima' },
  { company: 'nsp', email: 'tono.keuangan@gmail.com', roles: ['preparer'], purpose: 'Bantuan input akhir tahun', at: '2026-12-20T15:00', status: 'declined', note: 'Gunakan email kerja perusahaan' },
  { company: 'nsp', email: 'magang@nusantarasolusi.co.id', roles: ['auditor'], purpose: 'Akses baca untuk magang', at: '2026-12-12T10:00', status: 'withdrawn' },
];

/** Operator-issued, single-use activation links (D-25). `actor` is the demo identity that accepts. */
export interface Invite { token: string; company: string; actor?: string; name: string; email: string; roles: RoleId[]; sentAt: string; expiresAt: string; status: 'pending' | 'used' | 'expired' }
export const invites: Invite[] = [
  { token: 'nsp-fajar-7c2d', company: 'nsp', actor: 'fajar', name: 'Fajar Nugroho', email: 'fajar@nusantarasolusi.co.id', roles: ['preparer'], sentAt: '2026-12-29T10:00', expiresAt: '2027-01-05T10:00', status: 'pending' },
  { token: 'smj-wulan-3b8e', company: 'smj', name: 'Wulan Sari', email: 'wulan@sinarmandiri.co.id', roles: ['preparer'], sentAt: '2026-12-30T16:30', expiresAt: '2027-01-06T16:30', status: 'pending' },
  { token: 'nsp-joko-1f40', company: 'nsp', actor: 'joko', name: 'Joko Susilo', email: 'joko@nusantarasolusi.co.id', roles: ['preparer'], sentAt: '2026-12-02T09:00', expiresAt: '2026-12-09T09:00', status: 'used' },
  { token: 'nsp-rudi-0e93', company: 'nsp', name: 'Rudi Hartono', email: 'rudi@nusantarasolusi.co.id', roles: ['auditor'], sentAt: '2026-12-01T11:00', expiresAt: '2026-12-08T11:00', status: 'expired' },
];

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
  kind: 'task' | 'tax' | 'close' | 'system' | 'access' | 'subscription';
  title: string;
  body: string;
  href: string;
  read: boolean;
  /** In-app actions shown under the notice (e.g. Lihat perubahan, Tinjau draf). */
  actions?: { label: string; href: string }[];
}

/** In-app only (no email): the library change that affects this company's drafts. */
export const ruleChangeNotice = {
  title: 'Aturan pajak berubah',
  body: 'Mulai 1 Jan 2027, kode Satuan Ukur DJP UM.0030 (Paket, lama) ditarik. 1 draf faktur, FK-2026-0002, memakai kode ini dan perlu ditinjau sebelum diunggah ke Coretax.',
  actions: [{ label: 'Lihat perubahan', href: '/settings/tax' }, { label: 'Tinjau draf', href: '/tax/FK-2026-0002' }],
};

export const notices: Notice[] = ([
  { id: 'n10', at: '2026-12-31T09:00', kind: 'tax', title: ruleChangeNotice.title, body: ruleChangeNotice.body, href: '/settings/tax', read: false, actions: ruleChangeNotice.actions },
  { id: 'n1', at: '2026-12-31T14:05', kind: 'task', title: 'Draf pembayaran menunggu posting', body: 'Siti menyusun PAY-2026-0002 dari PT Cahaya Abadi Teknik senilai Rp 13.320.000.', href: '/payments/PAY-2026-0002', read: false },
  { id: 'n2', at: '2026-12-31T10:12', kind: 'tax', title: 'Faktur FK-2026-0002 belum terbit', body: 'PPN Rp 660.000 tetap terutang untuk masa Desember. Unggah ke Coretax paling lambat 20 Jan 2027.', href: '/tax/FK-2026-0002', read: false },
  { id: 'n3', at: '2026-12-30T14:20', kind: 'close', title: 'Setoran PPN Desember diposting', body: 'Rina memposting setoran PPN Rp 396.000. Lapor SPT Masa PPN paling lambat 31 Jan 2027.', href: '/tax/vat', read: false },
  { id: 'n6', at: '2026-12-31T14:30', kind: 'access', title: 'Permintaan akses dukungan', body: 'Rizky Hidayat (tim Aequitas) meminta akses baca ke Jurnal selama 1 jam untuk tiket #1042. Setujui, persempit atau tolak di halaman perusahaan; tanpa jawaban, permintaan berakhir dalam 48 jam.', href: '/companies/nsp', read: false },
  { id: 'n7', at: '2026-12-31T00:05', kind: 'subscription', title: 'Tagihan langganan jatuh tempo 1 Jan 2027', body: 'Bila belum dibayar, status menjadi Lewat jatuh tempo dengan masa tenggang 7 hari sampai 8 Jan 2027. Setelah itu perusahaan ditangguhkan dan buku hanya bisa dibaca.', href: '/companies/nsp', read: false },
  { id: 'n4', at: '2026-12-29T10:00', kind: 'system', title: 'Permintaan akun dipenuhi', body: 'Tim Aequitas mengirim tautan aktivasi ke fajar@nusantarasolusi.co.id (Penyusun). Akun aktif setelah tautan dipakai.', href: '/settings/users', read: true },
  { id: 'n8', at: '2026-12-21T09:00', kind: 'system', title: 'Permintaan akun ditolak', body: 'Tim Aequitas menolak akun untuk tono.keuangan@gmail.com: gunakan email kerja perusahaan.', href: '/settings/users', read: true },
  { id: 'n5', at: '2026-12-16T10:30', kind: 'tax', title: 'Bukti potong PPh 23 diunggah', body: 'BP-2026-0001 menunggu persetujuan di Coretax. Setor Rp 48.000 paling lambat 15 Jan 2027.', href: '/tax/BP-2026-0001', read: true },
  { id: 'n9', at: '2026-12-31T08:02', kind: 'access', title: 'Masuk dari perangkat baru', body: 'Akun Anda masuk dari Chrome di macOS, sekitar Jakarta, 31 Des 2026 pukul 08.02. Sesi di Safari di iPhone diakhiri. Bukan Anda? Ganti kata sandi lalu beri tahu pemilik bisnis.', href: '/profile', read: true },
] satisfies Notice[]).sort((a, b) => b.at.localeCompare(a.at));

// ---------------------------------------------------------------------------
// Lookups and derived views (display only; the real app derives these server-side).

export const accountByCode = (code: string) => accounts.find((a) => a.code === code)!;
export const actorById = (id: string) => actors.find((a) => a.id === id)!;
export const partyById = (id?: string) => parties.find((p) => p.id === id);
export const roleLabel = (id: RoleId) => (id === 'owner' ? 'Pemilik bisnis' : roles.find((r) => r.id === id)!.label);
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

// ---------------------------------------------------------------------------
// Accounts, support access and record history (D-25 to D-32). Prototype only.

export const DEMO_NOW = '2026-12-31T15:00';

export const operators = [
  { id: 'rizky', name: 'Rizky Hidayat', email: 'rizky@aequitas.id' },
  { id: 'nadia', name: 'Nadia Putri', email: 'nadia@aequitas.id' },
];

export const SUPPORT_AREAS = [
  { value: 'journal', label: 'Jurnal' },
  { value: 'sales', label: 'Penjualan' },
  { value: 'purchases', label: 'Pembelian' },
  { value: 'bank', label: 'Bank' },
  { value: 'tax', label: 'Pajak' },
];

/** The demo support request/grant for the active company. */
export const supportRequest = {
  operator: 'Rizky Hidayat',
  area: 'journal',
  reason: 'Tiket #1042: saldo kas di laporan berbeda dengan mutasi bank',
  hours: 1,
  requestedAt: '2026-12-31T14:30',
  expiresAt: '2027-01-02T14:30',
};

/** Andi's recent sign-ins (D-33); other identities start from their member session. */
export const recentSignIns = [
  { at: '2026-12-31T08:02', device: 'Chrome di macOS', place: 'Jakarta', outcome: 'Masuk; sesi di Safari di iPhone diakhiri' },
  { at: '2026-12-30T19:15', device: 'Safari di iPhone', place: 'Jakarta', outcome: 'Masuk; sesi di Chrome di macOS diakhiri' },
  { at: '2026-12-30T07:58', device: 'Chrome di macOS', place: 'Jakarta', outcome: 'Masuk' },
  { at: '2026-12-27T19:40', device: 'Edge di Windows', place: 'Bandung', outcome: 'Kata sandi salah, ditolak' },
];

// Operator side: service metadata only, never book contents.
export interface Customer {
  id: string;
  name: string;
  npwp: string;
  owner: { name: string; email: string };
  state: Subscription;
  since: string;
  /** Paid-through date, grace end, suspension or end date, depending on state. */
  dueNote: string;
  logins: { name: string; email: string; status: 'Aktif' | 'Menunggu aktivasi' | 'Nonaktif'; lastSignIn?: string; owner?: boolean }[];
  seats: number;
  support: 'none' | 'pending' | 'active';
}

export const customers: Customer[] = [
  {
    id: 'nsp', name: 'PT Nusantara Solusi Persada', npwp: '0123 4567 8901 2345', owner: { name: 'Andi Pratama', email: 'andi@nusantarasolusi.co.id' },
    state: 'active', since: '2026-11-30', dueNote: 'Dibayar sampai 31 Des 2026; tagihan berikutnya jatuh tempo 1 Jan 2027', seats: 8, support: 'pending',
    logins: [
      { name: 'Andi Pratama', email: 'andi@nusantarasolusi.co.id', status: 'Aktif', lastSignIn: '2026-12-31T13:00', owner: true },
      { name: 'Maya Kusuma', email: 'maya@nusantarasolusi.co.id', status: 'Aktif', lastSignIn: '2026-12-30T17:20' },
      { name: 'Siti Rahmawati', email: 'siti@nusantarasolusi.co.id', status: 'Aktif', lastSignIn: '2026-12-31T14:05' },
      { name: 'Budi Santoso', email: 'budi@nusantarasolusi.co.id', status: 'Aktif', lastSignIn: '2026-12-31T11:25' },
      { name: 'Rina Wijaya', email: 'rina@nusantarasolusi.co.id', status: 'Aktif', lastSignIn: '2026-12-30T14:20' },
      { name: 'Dewi Lestari', email: 'dewi@kap-lestari.co.id', status: 'Aktif', lastSignIn: '2026-12-22T09:00' },
      { name: 'Fajar Nugroho', email: 'fajar@nusantarasolusi.co.id', status: 'Menunggu aktivasi' },
      { name: 'Joko Susilo', email: 'joko@nusantarasolusi.co.id', status: 'Nonaktif', lastSignIn: '2026-12-29T16:45' },
    ],
  },
  {
    id: 'smj', name: 'CV Sinar Mandiri Jaya', npwp: '0987 6543 2109 8765', owner: { name: 'Andi Pratama', email: 'andi@nusantarasolusi.co.id' },
    state: 'past_due', since: '2026-12-01', dueNote: 'Jatuh tempo 28 Des 2026; masa tenggang 7 hari sampai 4 Jan 2027', seats: 1, support: 'none',
    logins: [{ name: 'Andi Pratama', email: 'andi@nusantarasolusi.co.id', status: 'Aktif', lastSignIn: '2026-12-31T13:10', owner: true }],
  },
  {
    id: 'bumi', name: 'PT Bumi Lestari Logistik', npwp: '0456 7890 1234 5678', owner: { name: 'Hendra Gunawan', email: 'hendra@bumilestari.co.id' },
    state: 'suspended', since: '2026-06-01', dueNote: 'Ditangguhkan sejak 15 Des 2026 setelah masa tenggang berakhir', seats: 5, support: 'none',
    logins: [
      { name: 'Hendra Gunawan', email: 'hendra@bumilestari.co.id', status: 'Aktif', lastSignIn: '2026-12-16T08:30', owner: true },
      { name: 'Yuni Astuti', email: 'yuni@bumilestari.co.id', status: 'Aktif', lastSignIn: '2026-12-14T17:00' },
    ],
  },
  {
    id: 'tirta', name: 'CV Tirta Kencana', npwp: '0567 8901 2345 6789', owner: { name: 'Sri Wahyuni', email: 'sri@tirtakencana.id' },
    state: 'ended', since: '2025-12-01', dueNote: 'Berakhir 30 Nov 2026; portal ekspor pemilik tersedia selama masa retensi', seats: 2, support: 'none',
    logins: [{ name: 'Sri Wahyuni', email: 'sri@tirtakencana.id', status: 'Aktif', lastSignIn: '2026-12-02T10:00', owner: true }],
  },
];
export const customerById = (id: string) => customers.find((c) => c.id === id);

/** "Permintaan akun" queue: requests from business owners, verified by the operator. */
export const accountRequests = [
  { id: 'REQ-0007', customer: 'nsp', by: 'Andi Pratama', email: 'lina@nusantarasolusi.co.id', roles: ['reviewer'] as RoleId[], purpose: 'Peninjau kedua selama Budi cuti', at: '2026-12-31T10:30' },
  { id: 'REQ-0006', customer: 'smj', by: 'Andi Pratama', email: 'hendro@sinarmandiri.co.id', roles: ['preparer'] as RoleId[], purpose: 'Staf admin keuangan baru', at: '2026-12-30T16:00' },
];

export type PlatformEvent = { id: number; at: string; operator: string; customer?: string; kind: 'customer' | 'login' | 'subscription' | 'support' | 'request'; summary: string; reason?: string };
export const PLATFORM_KIND_LABEL: Record<PlatformEvent['kind'], string> = { customer: 'Pelanggan', login: 'Akun', subscription: 'Langganan', support: 'Akses dukungan', request: 'Permintaan akun' };

export const platformAudit: PlatformEvent[] = [
  { id: 12, at: '2026-12-31T14:30', operator: 'Rizky Hidayat', customer: 'nsp', kind: 'support', summary: 'Minta akses dukungan: Jurnal, 1 jam', reason: 'Tiket #1042' },
  { id: 11, at: '2026-12-31T00:05', operator: 'Sistem', customer: 'nsp', kind: 'subscription', summary: 'Tagihan Januari 2027 diterbitkan' },
  { id: 10, at: '2026-12-30T11:24', operator: 'Rizky Hidayat', customer: 'nsp', kind: 'support', summary: 'Masuk sesi dukungan; 2 tanda terima tampilan ditulis ke jejak audit pelanggan' },
  { id: 9, at: '2026-12-29T10:00', operator: 'Nadia Putri', customer: 'nsp', kind: 'request', summary: 'REQ-0005 dipenuhi: tautan aktivasi untuk fajar@nusantarasolusi.co.id' },
  { id: 8, at: '2026-12-21T09:00', operator: 'Nadia Putri', customer: 'nsp', kind: 'request', summary: 'REQ-0004 ditolak', reason: 'Gunakan email kerja perusahaan' },
  { id: 7, at: '2026-12-15T00:00', operator: 'Sistem', customer: 'bumi', kind: 'subscription', summary: 'Lewat jatuh tempo → Ditangguhkan (masa tenggang berakhir)' },
  { id: 6, at: '2026-12-08T00:00', operator: 'Sistem', customer: 'bumi', kind: 'subscription', summary: 'Aktif → Lewat jatuh tempo' },
  { id: 5, at: '2026-12-29T00:00', operator: 'Sistem', customer: 'smj', kind: 'subscription', summary: 'Aktif → Lewat jatuh tempo' },
  { id: 4, at: '2026-12-01T09:00', operator: 'Nadia Putri', customer: 'smj', kind: 'customer', summary: 'Pelanggan dibuat; tautan aktivasi pemilik dikirim', reason: 'Pembayaran diterima' },
  { id: 3, at: '2026-11-30T16:05', operator: 'Rizky Hidayat', customer: 'nsp', kind: 'login', summary: 'Akun pemilik bisnis dibuat untuk andi@nusantarasolusi.co.id' },
  { id: 2, at: '2026-11-30T16:00', operator: 'Rizky Hidayat', customer: 'nsp', kind: 'customer', summary: 'Pelanggan dibuat dengan status Aktif', reason: 'Pembayaran kontrak 12 bulan diterima' },
  { id: 1, at: '2026-11-30T23:59', operator: 'Sistem', customer: 'tirta', kind: 'subscription', summary: 'Pembatalan berlaku: Aktif → Berakhir', reason: 'Permintaan pemilik 15 Nov 2026' },
];

/** One committed revision of a record: a full snapshot, so "before" is the previous version. */
export interface Version {
  v: number;
  at: string;
  actor: string;
  action: string;
  reason?: string;
  values: Record<string, string>;
}

const cahaya = (address: string, email: string): Record<string, string> => ({
  Nama: 'PT Cahaya Abadi Teknik', Jenis: 'Pelanggan', NPWP: '0712 3456 7890 1234', PKP: 'Ya', Email: email, Alamat: address,
});

/** Demo history for records with more than the generated create/post versions. */
export const recordHistory: Record<string, Version[]> = {
  'contact:cahaya': [
    { v: 1, at: '2026-12-01T09:05', actor: 'Siti Rahmawati', action: 'Dibuat', values: cahaya('Jl. Industri No. 12, Cikarang, Bekasi', '—') },
    { v: 2, at: '2026-12-05T10:20', actor: 'Siti Rahmawati', action: 'Diubah', values: cahaya('Jl. Industri No. 12, Cikarang, Bekasi', 'keuangan@cahayaabadi.co.id') },
    { v: 3, at: '2026-12-20T09:30', actor: 'Andi Pratama', action: 'Diubah', reason: 'Pindah kantor per 20 Des 2026', values: cahaya('Jl. Industri Raya No. 12, Cikarang, Bekasi', 'keuangan@cahayaabadi.co.id') },
  ],
  'journal:JE-2026-1207-DRF': [
    { v: 1, at: '2026-12-31T10:10', actor: 'Siti Rahmawati', action: 'Draf dibuat', values: { Tanggal: '31 Des 2026', Memo: 'Penjualan barang ke PT Lintas Niaga', Pihak: 'PT Lintas Niaga Sejahtera', Baris: '2 baris', 'Total debit': 'Rp 6.000.000' } },
    { v: 2, at: '2026-12-31T10:24', actor: 'Siti Rahmawati', action: 'Draf disimpan', values: { Tanggal: '31 Des 2026', Memo: 'Penjualan barang ke PT Lintas Niaga Sejahtera', Pihak: 'PT Lintas Niaga Sejahtera', Baris: '3 baris (PPN keluaran ditambahkan)', 'Total debit': 'Rp 6.660.000' } },
    { v: 3, at: '2026-12-31T11:02', actor: 'Siti Rahmawati', action: 'Baris dihentikan', reason: 'Baris diskon dibatalkan pelanggan', values: { Tanggal: '31 Des 2026', Memo: 'Penjualan barang ke PT Lintas Niaga Sejahtera', Pihak: 'PT Lintas Niaga Sejahtera', Baris: '3 baris; baris 4 (diskon) dihentikan', 'Total debit': 'Rp 6.660.000' } },
  ],
};

/**
 * History for records without hand-written demo versions: v1 on creation, then one version per
 * later step, each step's `set` applied on top of the previous snapshot.
 */
export function simpleHistory(
  key: string,
  values: Record<string, string>,
  created: { at: string; by: string; action?: string },
  later: { at: string; by: string; action: string; reason?: string; set?: Record<string, string> }[] = [],
): Version[] {
  if (recordHistory[key]) return recordHistory[key];
  const out: Version[] = [{ v: 1, at: created.at, actor: created.by, action: created.action ?? 'Dibuat', values }];
  for (const s of later) out.push({ v: out.length + 1, at: s.at, actor: s.by, action: s.action, reason: s.reason, values: { ...out[out.length - 1].values, ...s.set } });
  return out;
}
