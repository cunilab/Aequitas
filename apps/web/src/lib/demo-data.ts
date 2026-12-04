// Prototype-only demo data. Numbers follow the PRD worked example (section 12):
// six posted December 2026 entries, gross debits = credits = 48,964,000,
// profit 4,600,000, total assets 31,508,000. Nothing here is persisted.

export type RoleId = 'penyusun' | 'peninjau' | 'penutup' | 'admin' | 'auditor';
export type AccountKind = 'aset' | 'liabilitas' | 'ekuitas' | 'pendapatan' | 'beban';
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
  npwp: string;
  nitku: string;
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
  source: 'manual' | 'faktur_penjualan' | 'tagihan_pembelian' | 'pembayaran' | 'setoran_ppn';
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
  kind: 'faktur_keluaran' | 'faktur_masukan' | 'bupot_issued' | 'bupot_received';
  taxType: 'PPN' | 'PPh 21' | 'PPh 23';
  partyId: string;
  entryId: string;
  taxPointDate: string;
  fakturDate?: string;
  coretaxNumber?: string;
  invoiceMasa: string;
  hargaJual: number;
  dpp: number;
  tax: number;
  tracks: {
    review: ReviewTrack;
    djp: DjpTrack;
    credit?: CreditTrack;
    reportedMasa?: string;
  };
  flag?: string;
  events: TaxEvent[];
}

export interface AuditEvent {
  seq: number;
  at: string;
  actor: string;
  role: RoleId;
  action: 'POSTING' | 'PEMBALIKAN' | 'KUNCI' | 'BUKA' | 'PENGATURAN' | 'DRAF';
  target: string;
  summary: string;
  reason?: string;
  selfPosted?: boolean;
}

export interface BankLine {
  id: string;
  date: string;
  description: string;
  amount: number; // + masuk, - keluar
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
  { id: 'penyusun', label: 'Penyusun', can: 'Menyusun draf jurnal dan dokumen pajak' },
  { id: 'peninjau', label: 'Peninjau', can: 'Memposting draf yang disusun orang lain' },
  { id: 'penutup', label: 'Penutup Buku', can: 'Mengunci dan membuka periode, menyetor PPN' },
  { id: 'admin', label: 'Admin', can: 'Mengelola akun, anggota dan pengaturan' },
  { id: 'auditor', label: 'Auditor', can: 'Hanya membaca' },
];

export const actors: Actor[] = [
  { id: 'siti', name: 'Siti Rahmawati', role: 'penyusun' },
  { id: 'budi', name: 'Budi Santoso', role: 'peninjau' },
  { id: 'rina', name: 'Rina Wijaya', role: 'penutup' },
  { id: 'andi', name: 'Andi Pratama', role: 'admin' },
  { id: 'dewi', name: 'Dewi Lestari', role: 'auditor' },
];

export const accounts: Account[] = [
  { code: '1-1010', name: 'Kas', kind: 'aset', group: 'Aset lancar', active: true },
  { code: '1-1020', name: 'Piutang usaha', kind: 'aset', group: 'Aset lancar', active: true },
  { code: '1-1030', name: 'Persediaan', kind: 'aset', group: 'Aset lancar', active: true },
  { code: '1-1040', name: 'PPN masukan', kind: 'aset', group: 'Aset lancar', active: true },
  { code: '1-1050', name: 'PPN masukan ditangguhkan', kind: 'aset', group: 'Aset lancar', active: true },
  { code: '2-1010', name: 'Utang usaha', kind: 'liabilitas', group: 'Liabilitas jangka pendek', active: true },
  { code: '2-1020', name: 'Utang PPN keluaran', kind: 'liabilitas', group: 'Liabilitas jangka pendek', active: true },
  { code: '2-1030', name: 'Utang PPh 21', kind: 'liabilitas', group: 'Liabilitas jangka pendek', active: true },
  { code: '2-1040', name: 'Utang PPh 23', kind: 'liabilitas', group: 'Liabilitas jangka pendek', active: true },
  { code: '3-1010', name: 'Modal disetor', kind: 'ekuitas', group: 'Ekuitas', active: true },
  { code: '4-1010', name: 'Pendapatan', kind: 'pendapatan', group: 'Pendapatan usaha', active: true },
  { code: '5-1010', name: 'Beban jasa', kind: 'beban', group: 'Beban usaha', active: true },
  { code: '5-1020', name: 'Beban gaji', kind: 'beban', group: 'Beban usaha', active: true },
  { code: '5-1030', name: 'Beban administrasi bank', kind: 'beban', group: 'Beban usaha', active: true },
  { code: '5-1090', name: 'Beban lain-lain', kind: 'beban', group: 'Beban usaha', active: false },
];

export const parties: Party[] = [
  { id: 'cahaya', name: 'PT Cahaya Abadi Teknik', npwp: '0712 3456 7890 1234', nitku: '0712345678901234000000' },
  { id: 'sumber', name: 'CV Sumber Makmur', npwp: '0823 4567 8901 2345', nitku: '0823456789012345000000' },
  { id: 'arunika', name: 'PT Arunika Konsultan', npwp: '0934 5678 9012 3456', nitku: '0934567890123456000000' },
  { id: 'lintas', name: 'PT Lintas Niaga Sejahtera', npwp: '0645 6789 0123 4567', nitku: '0645678901234567000000' },
  { id: 'karyawan', name: 'Karyawan (gaji Desember)', npwp: '—', nitku: '—' },
  { id: 'bank', name: 'Bank Central Asia', npwp: '—', nitku: '—' },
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
    source: 'faktur_penjualan',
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
    source: 'tagihan_pembelian',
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
    source: 'pembayaran',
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
    source: 'setoran_ppn',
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
    source: 'faktur_penjualan',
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
];

export const taxDocuments: TaxDocument[] = [
  {
    id: 'FK-2026-0001',
    kind: 'faktur_keluaran',
    taxType: 'PPN',
    partyId: 'cahaya',
    entryId: 'JE-2026-1202',
    taxPointDate: '2026-12-06',
    fakturDate: '2026-12-06',
    coretaxNumber: '04002600000123',
    invoiceMasa: '2026-12',
    hargaJual: 12_000_000,
    dpp: 11_000_000,
    tax: 1_320_000,
    tracks: { review: 'reviewed', djp: 'djp_approved', reportedMasa: '2026-12' },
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
    kind: 'faktur_keluaran',
    taxType: 'PPN',
    partyId: 'lintas',
    entryId: 'JE-2026-1207-DRF',
    taxPointDate: '2026-12-31',
    invoiceMasa: '2026-12',
    hargaJual: 6_000_000,
    dpp: 5_500_000,
    tax: 660_000,
    tracks: { review: 'prepared', djp: 'not_exported' },
    flag: 'Faktur belum terbit. PPN Rp 660.000 tetap terutang sejak titik pajak 31 Des 2026.',
    events: [{ at: '2026-12-31T10:12', track: 'review', label: 'Disiapkan', by: 'siti' }],
  },
  {
    id: 'FM-2026-0001',
    kind: 'faktur_masukan',
    taxType: 'PPN',
    partyId: 'sumber',
    entryId: 'JE-2026-1203',
    taxPointDate: '2026-12-10',
    fakturDate: '2026-12-10',
    coretaxNumber: '04002600004417',
    invoiceMasa: '2026-12',
    hargaJual: 6_000_000,
    dpp: 5_500_000,
    tax: 660_000,
    tracks: { review: 'reviewed', djp: 'djp_approved', credit: 'creditable', reportedMasa: '2026-12' },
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
    kind: 'faktur_masukan',
    taxType: 'PPN',
    partyId: 'arunika',
    entryId: 'JE-2026-1204',
    taxPointDate: '2026-12-15',
    fakturDate: '2026-12-15',
    coretaxNumber: '04002600005102',
    invoiceMasa: '2026-12',
    hargaJual: 2_400_000,
    dpp: 2_200_000,
    tax: 264_000,
    tracks: { review: 'reviewed', djp: 'djp_approved', credit: 'creditable', reportedMasa: '2026-12' },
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
    kind: 'bupot_issued',
    taxType: 'PPh 23',
    partyId: 'arunika',
    entryId: 'JE-2026-1204',
    taxPointDate: '2026-12-15',
    invoiceMasa: '2026-12',
    hargaJual: 2_400_000,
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
    kind: 'bupot_issued',
    taxType: 'PPh 21',
    partyId: 'karyawan',
    entryId: 'JE-2026-1205',
    taxPointDate: '2026-12-25',
    coretaxNumber: '2612A0000031',
    invoiceMasa: '2026-12',
    hargaJual: 5_000_000,
    dpp: 5_000_000,
    tax: 200_000,
    tracks: { review: 'reviewed', djp: 'djp_approved' },
    events: [
      { at: '2026-12-24T16:35', track: 'review', label: 'Disiapkan', by: 'siti' },
      { at: '2026-12-25T08:10', track: 'review', label: 'Ditinjau', by: 'budi' },
      { at: '2026-12-26T11:00', track: 'djp', label: 'Disetujui DJP', by: 'siti', note: 'e-Bupot 21 terbit' },
    ],
  },
];

export const auditEvents: AuditEvent[] = [
  { seq: 1, at: '2026-12-01T08:30', actor: 'andi', role: 'admin', action: 'PENGATURAN', target: 'Perusahaan', summary: 'Kerangka pelaporan ditetapkan: SAK EMKM, berlaku 1 Des 2026', reason: 'Pengaturan awal perusahaan' },
  { seq: 2, at: '2026-12-01T08:34', actor: 'andi', role: 'admin', action: 'PENGATURAN', target: 'Perusahaan', summary: 'Status PKP dicatat sejak masa Desember 2026', reason: 'Sesuai SPPKP S-1207/PKP/WPJ.04/KP.0303/2026' },
  { seq: 3, at: '2026-12-01T10:05', actor: 'budi', role: 'peninjau', action: 'POSTING', target: 'JE-2026-1201', summary: 'Draf → diposting senilai Rp 20.000.000' },
  { seq: 4, at: '2026-12-06T15:02', actor: 'budi', role: 'peninjau', action: 'POSTING', target: 'JE-2026-1202', summary: 'Draf → diposting senilai Rp 13.320.000' },
  { seq: 5, at: '2026-12-10T11:47', actor: 'budi', role: 'peninjau', action: 'POSTING', target: 'JE-2026-1203', summary: 'Draf → diposting senilai Rp 6.660.000' },
  { seq: 6, at: '2026-12-15T09:58', actor: 'budi', role: 'peninjau', action: 'POSTING', target: 'JE-2026-1204', summary: 'Draf → diposting senilai Rp 2.664.000' },
  { seq: 7, at: '2026-12-25T08:15', actor: 'budi', role: 'peninjau', action: 'POSTING', target: 'JE-2026-1205', summary: 'Draf → diposting senilai Rp 5.000.000' },
  { seq: 8, at: '2026-12-30T14:20', actor: 'rina', role: 'penutup', action: 'POSTING', target: 'JE-2026-1206', summary: 'Usulan setoran PPN → diposting senilai Rp 1.320.000', reason: 'Setoran PPN dari baris PPN yang sudah diposting' },
  { seq: 9, at: '2026-12-31T10:10', actor: 'siti', role: 'penyusun', action: 'DRAF', target: 'JE-2026-1207-DRF', summary: 'Draf dibuat senilai Rp 6.660.000' },
  { seq: 10, at: '2026-12-31T11:25', actor: 'budi', role: 'peninjau', action: 'DRAF', target: 'JE-2026-1208-DRF', summary: 'Draf dibuat senilai Rp 50.000' },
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
    { row: 2, date: '01/12/2026', description: 'SETORAN MODAL PT NUSANTARA SOLUSI', amount: 20_000_000, suggestion: 'JE-2026-1201', state: 'cocok' as const },
    { row: 3, date: '15/12/2026', description: 'TRF KE PT ARUNIKA KONSULTAN', amount: -2_616_000, suggestion: 'JE-2026-1204', state: 'cocok' as const },
    { row: 4, date: '25/12/2026', description: 'PAYROLL DES 2026', amount: -4_800_000, suggestion: 'JE-2026-1205', state: 'cocok' as const },
    { row: 5, date: '31/12/2026', description: 'BIAYA ADM', amount: -50_000, suggestion: 'JE-2026-1208-DRF', state: 'draf' as const },
    { row: 6, date: '32/12/2026', description: 'BUNGA JASA GIRO', amount: 12_500, state: 'galat' as const, error: 'Tanggal tidak valid (32/12/2026). Perbaiki di file lalu unggah ulang.' },
  ],
};

export const members = [
  { actor: 'siti', email: 'siti@nusantarasolusi.co.id', roles: ['penyusun'] as RoleId[] },
  { actor: 'budi', email: 'budi@nusantarasolusi.co.id', roles: ['peninjau', 'penyusun'] as RoleId[] },
  { actor: 'rina', email: 'rina@nusantarasolusi.co.id', roles: ['penutup'] as RoleId[] },
  { actor: 'andi', email: 'andi@nusantarasolusi.co.id', roles: ['admin'] as RoleId[] },
  { actor: 'dewi', email: 'dewi@kap-lestari.co.id', roles: ['auditor'] as RoleId[] },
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

const debitNormal = (kind: AccountKind) => kind === 'aset' || kind === 'beban';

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
  const income = sumKind('pendapatan');
  const expense = sumKind('beban');
  const profit = income - expense;
  const assets = sumKind('aset');
  const liabilities = sumKind('liabilitas');
  const paidIn = sumKind('ekuitas');
  const retained = 0; // first fiscal year: no prior Saldo laba
  return { income, expense, profit, assets, liabilities, paidIn, retained, equity: paidIn + retained + profit };
}

export const grossPosted = () => posted.reduce((s, e) => s + entryTotal(e), 0);
