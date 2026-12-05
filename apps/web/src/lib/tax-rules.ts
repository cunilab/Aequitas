// Prototype-only rule library (D-35 to D-40). Values come from the configurable-rules proposal
// inventory (rows marked Confirmed); a version with an empty `from` started before the loaded history.
// DJP code rows, the 2027 releases and the company emergency rule are demo examples, not real records.

import type { LocalRuleState } from './demo-store';
import { date, num, rp } from './format';

export type Phase = 'Fase 1' | 'Fase 2' | 'Fase 3' | 'Di luar Fase 1–3' | 'Belum dijadwalkan' | 'Fase 3 · Menunggu validasi standar';

export type Param =
  | { key: string; label: string; kind: 'rate'; value: number }
  | { key: string; label: string; kind: 'fraction'; num: number; den: number }
  | { key: string; label: string; kind: 'amount'; value: number }
  | { key: string; label: string; kind: 'count'; value: number; unit: string }
  | { key: string; label: string; kind: 'code'; value: string }
  | { key: string; label: string; kind: 'rates'; rows: { label: string; rate: number }[] }
  | { key: string; label: string; kind: 'amounts'; rows: { label: string; value: number }[] };

export interface RuleVersion {
  v: number;
  /** Inclusive civil start; '' when it began before the loaded history. */
  from: string;
  /** Exclusive end; undefined for an open end. */
  to?: string;
  summary: string;
  source: { label: string; url: string };
  params: Param[];
  recorded: { at: string; by: string };
  note?: string;
}

export interface GoldenCase {
  input: string;
  expected: string;
  run: (p: Param[]) => string;
}

export interface RuleFamily {
  id: string;
  name: string;
  group: 'PPN' | 'PPh' | 'Tenggat dan kalender' | 'Referensi DJP' | 'Pembukuan dan pelaporan';
  phase: Phase;
  /** Running a calculator vs recording evidence vs reference data. */
  capability: string;
  auto: boolean;
  dateBasis: string;
  calculator: string;
  versions: RuleVersion[];
  next?: { from: string; summary: string; source: string };
  cases: GoldenCase[];
  /** Aggregate preview when the candidate changes results (demo counts). */
  impact: { companies: number; drafts: number; periods: number; unknown: number };
  /** Shown to companies under Aturan yang berlaku. */
  example?: string;
}

// ---------------------------------------------------------------------------
// Parameter readers for golden cases.

const find = (p: Param[], key: string) => p.find((x) => x.key === key)!;
export const rateOf = (p: Param[], key: string) => (find(p, key) as { value: number }).value;
const fracOf = (p: Param[], key: string) => find(p, key) as { num: number; den: number };
const rowRate = (p: Param[], key: string, i: number) => (find(p, key) as { rows: { rate: number }[] }).rows[i].rate;
const rowAmount = (p: Param[], key: string, i: number) => (find(p, key) as { rows: { value: number }[] }).rows[i].value;

/** Whole-rupiah, half up (positive single line, D-08/P-03). */
export function vatOf(price: number, p: Param[]) {
  const f = fracOf(p, 'dpp');
  const dpp = Math.round((price * f.num) / f.den);
  return { dpp, vat: Math.round((dpp * rateOf(p, 'rate')) / 100) };
}

export const paramText = (x: Param): string => {
  switch (x.kind) {
    case 'rate': return `${String(x.value).replace('.', ',')}%`;
    case 'fraction': return `${x.num}/${x.den}`;
    case 'amount': return rp(x.value);
    case 'count': return `${x.value} ${x.unit}`;
    case 'code': return x.value;
    case 'rates': return x.rows.map((r) => `${r.label} ${String(r.rate).replace('.', ',')}%`).join('; ');
    case 'amounts': return x.rows.map((r) => `${r.label} ${rp(r.value)}`).join('; ');
  }
};

// ---------------------------------------------------------------------------
// 2026 holiday calendar, SKB 1497/2025, 2/2025, 5/2025: 17 national holidays, 8 joint-leave days.

export const HOLIDAYS_2026: { date: string; name: string; kind: 'libur' | 'cuti' }[] = [
  { date: '2026-01-01', name: 'Tahun Baru 2026 Masehi', kind: 'libur' },
  { date: '2026-01-16', name: 'Isra Mikraj Nabi Muhammad SAW', kind: 'libur' },
  { date: '2026-02-16', name: 'Cuti bersama Tahun Baru Imlek', kind: 'cuti' },
  { date: '2026-02-17', name: 'Tahun Baru Imlek 2577 Kongzili', kind: 'libur' },
  { date: '2026-03-18', name: 'Cuti bersama Hari Suci Nyepi', kind: 'cuti' },
  { date: '2026-03-19', name: 'Hari Suci Nyepi Tahun Baru Saka 1948', kind: 'libur' },
  { date: '2026-03-20', name: 'Cuti bersama Idul Fitri', kind: 'cuti' },
  { date: '2026-03-21', name: 'Idul Fitri 1447 H', kind: 'libur' },
  { date: '2026-03-22', name: 'Idul Fitri 1447 H', kind: 'libur' },
  { date: '2026-03-23', name: 'Cuti bersama Idul Fitri', kind: 'cuti' },
  { date: '2026-03-24', name: 'Cuti bersama Idul Fitri', kind: 'cuti' },
  { date: '2026-04-03', name: 'Wafat Yesus Kristus', kind: 'libur' },
  { date: '2026-04-05', name: 'Kebangkitan Yesus Kristus (Paskah)', kind: 'libur' },
  { date: '2026-05-01', name: 'Hari Buruh Internasional', kind: 'libur' },
  { date: '2026-05-14', name: 'Kenaikan Yesus Kristus', kind: 'libur' },
  { date: '2026-05-15', name: 'Cuti bersama Kenaikan Yesus Kristus', kind: 'cuti' },
  { date: '2026-05-27', name: 'Idul Adha 1447 H', kind: 'libur' },
  { date: '2026-05-28', name: 'Cuti bersama Idul Adha', kind: 'cuti' },
  { date: '2026-05-31', name: 'Hari Raya Waisak 2570 BE', kind: 'libur' },
  { date: '2026-06-01', name: 'Hari Lahir Pancasila', kind: 'libur' },
  { date: '2026-06-16', name: 'Tahun Baru Islam 1448 H', kind: 'libur' },
  { date: '2026-08-17', name: 'Hari Kemerdekaan Republik Indonesia', kind: 'libur' },
  { date: '2026-08-25', name: 'Maulid Nabi Muhammad SAW', kind: 'libur' },
  { date: '2026-12-24', name: 'Cuti bersama Hari Natal', kind: 'cuti' },
  { date: '2026-12-25', name: 'Hari Raya Natal', kind: 'libur' },
];

export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const weekday = (iso: string) => ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][new Date(iso + 'T00:00:00Z').getUTCDay()];

/** Next working day for a payment/filing deadline: skips weekends, national holidays and joint leave. */
export function rollDeadline(iso: string, holidays = HOLIDAYS_2026.map((h) => h.date)) {
  let d = iso;
  while ([0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay()) || holidays.includes(d)) d = addDays(d, 1);
  return d;
}

/** Display of an inclusive start / exclusive end interval. */
export const interval = (from: string, to?: string) =>
  `${from ? date(from) : 'Sebelum riwayat dimuat'} sampai ${to ? date(addDays(to, -1)) : 'sekarang'}`;

// ---------------------------------------------------------------------------

const OP = 'Rizky Hidayat';
const SRC = {
  ppn: { label: 'UU PPN Pasal 7', url: 'https://www.pajak.go.id/sites/default/files/2021-12/SDSN%20UU%20PPN%20Indo-%20dengan%20tanda%20perubahan_UU%20HPP.pdf' },
  pmk131: { label: 'PMK 131/2024 Pasal 2–5', url: 'https://pajak.go.id/id/peraturan/ob1jjz41VB-131-tahun-2024' },
  per11: { label: 'PER-11/PJ/2025 Pasal 129', url: 'https://pajak.go.id/id/peraturan/v10R4cRjbl' },
  pmk11: { label: 'PMK 11/2025 dan lampirannya', url: 'https://jdih.kemenkeu.go.id/dok/pmk-11-tahun-2025/overview' },
  pph23: { label: 'UU PPh Pasal 23', url: 'https://www.pajak.go.id/id/pph-pasal-23' },
  pp34: { label: 'PP 34/2017, PP 34/2016, PP 9/2022', url: 'https://pajak.go.id/id/peraturan/09lJ2gzlqL-34-tahun-2017' },
  ter: { label: 'PP 58/2023 dan PMK 168/2023', url: 'https://stats.pajak.go.id/sites/default/files/lampiran/Lampiran%20PP58TAHUN2023.pdf' },
  pp20: { label: 'PP 55/2022 sebagaimana diubah PP 20/2026', url: 'https://jdih.kemenkeu.go.id/api/download/d057ff82-50e7-4127-b66b-f704a36f071d/2026pp020.pdf' },
  pkp: { label: 'PMK 164/2023 Pasal 17–21', url: 'https://www.peraturan.go.id/files/permenkeu-no-164-tahun-2023.pdf' },
  credit: { label: 'UU PPN Pasal 9 ayat (9)', url: 'https://pajak.go.id/id/siaran-pers/pengkreditan-pajak-masukan-pasca-implementasi-coretax' },
  faktur: { label: 'PER-11/PJ/2025 Pasal 44, 58–60; UU KUP Pasal 14', url: 'https://pajak.go.id/id/peraturan/v10R4cRjbl' },
  kmk57: { label: 'KMK 57/MK/EF.2/2026', url: 'https://pajak.go.id/id/peraturan/o0lEWpO1DZ-57-mk-ef-2-2026' },
  kup: { label: 'UU KUP Pasal 7 dan 28', url: 'https://www.pajak.go.id/sites/default/files/2023-05/SDSN%202023%207.1_0.pdf' },
  pmk81: { label: 'PMK 81/2024 Pasal 94, 100, 171, 173; PMK 1/2026', url: 'https://pajak.go.id/id/peraturan/b3vJPtqPJ3' },
  skb: { label: 'SKB 1497/2025, 2/2025, 5/2025', url: 'https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026' },
  djp: { label: 'Template XML dan konverter Coretax DJP', url: 'https://www.pajak.go.id/id/reformdjp/coretax/template-xml-dan-converter-excel-ke-xml' },
  emkm: { label: 'SAK EMKM (IAI)', url: 'https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page13.html' },
  ep: { label: 'SAK Entitas Privat (IAI)', url: 'https://web.iaiglobal.or.id/SAK-EP-Efektif/SAK%20Entitas%20Privat%20Efektif%20Per%201%20Januari%202025' },
};

const none = { companies: 0, drafts: 0, periods: 0, unknown: 0 };
const one = (v: Omit<RuleVersion, 'v' | 'recorded'> & { recorded?: RuleVersion['recorded'] }): RuleVersion => ({ v: 1, recorded: { at: '2026-11-30T10:00', by: OP }, ...v });

function versions(list: (Omit<RuleVersion, 'v' | 'recorded'> & { recorded?: RuleVersion['recorded'] })[]): RuleVersion[] {
  return list.map((x, i) => ({ v: i + 1, recorded: { at: '2026-11-30T10:00', by: OP }, ...x }));
}

const ppnParams = (rate: number, n: number, d: number): Param[] => [
  { key: 'rate', label: 'Tarif PPN', kind: 'rate', value: rate },
  { key: 'dpp', label: 'Pecahan DPP dari harga jual', kind: 'fraction', num: n, den: d },
  { key: 'scope', label: 'Cakupan', kind: 'code', value: 'Penyerahan dalam negeri bukan barang mewah' },
];

const vat = (price: number) => (p: Param[]) => { const r = vatOf(price, p); return `DPP ${num(r.dpp)}, PPN ${num(r.vat)}`; };

export const ruleFamilies: RuleFamily[] = [
  {
    id: 'vat-ordinary', name: 'PPN tarif umum dan DPP', group: 'PPN', phase: 'Fase 2', capability: 'Dihitung otomatis', auto: true,
    dateBasis: 'Titik pajak (termasuk uang muka bila berlaku)', calculator: 'vat.rational-base v1',
    versions: versions([
      { from: '', to: '2022-04-01', summary: '10% × harga jual', source: { ...SRC.ppn, label: 'UU PPN Pasal 7 (sebelum UU HPP)' }, params: ppnParams(10, 1, 1) },
      { from: '2022-04-01', to: '2025-01-01', summary: '11% × harga jual', source: { ...SRC.ppn, label: 'UU PPN Pasal 7 sebagaimana diubah UU HPP' }, params: ppnParams(11, 1, 1) },
      { from: '2025-01-01', summary: '12% × (11/12 × harga jual)', source: SRC.pmk131, params: ppnParams(12, 11, 12), recorded: { at: '2026-11-30T10:20', by: OP }, note: 'Ekspor yang memenuhi syarat memakai rezim 0% tersendiri. Barang mewah dikecualikan sampai didukung.' },
    ]),
    cases: [
      { input: 'Harga jual Rp10.000.000, satu baris (P-03)', expected: 'DPP 9.166.667, PPN 1.100.000', run: vat(10_000_000) },
      { input: 'Harga jual Rp12.000.000, satu baris', expected: 'DPP 11.000.000, PPN 1.320.000', run: vat(12_000_000) },
      { input: 'Harga jual Rp6.000.000, satu baris', expected: 'DPP 5.500.000, PPN 660.000', run: vat(6_000_000) },
    ],
    impact: { companies: 14, drafts: 37, periods: 9, unknown: 2 },
    example: 'Harga jual Rp10.000.000 → DPP 11/12 Rp9.166.667 → PPN 12% Rp1.100.000.',
  },
  {
    id: 'vat-rounding', name: 'Pembulatan DPP dan PPN', group: 'PPN', phase: 'Fase 2', capability: 'Dihitung otomatis, satu baris positif', auto: true,
    dateBasis: 'Tanggal dokumen dan konvensi ekspor', calculator: 'rounding.staged v1',
    versions: [one({ from: '', summary: 'Rupiah penuh, setengah ke atas, bertahap', source: SRC.per11, params: [
      { key: 'unit', label: 'Satuan pembulatan', kind: 'amount', value: 1 },
      { key: 'direction', label: 'Arah', kind: 'code', value: 'Setengah ke atas' },
      { key: 'stage', label: 'Urutan', kind: 'code', value: 'DPP dibulatkan, lalu PPN dihitung dari DPP bulat' },
    ], note: 'Multi-baris, diskon dan koreksi negatif tetap diblokir ekspornya (P-03) sampai ada contoh resmi.' })],
    cases: [
      { input: 'DPP 9.166.666,67', expected: '9.166.667', run: (p) => num(Math.round(9_166_666.67 / rateOf(p, 'unit')) * rateOf(p, 'unit')) },
      { input: 'PPN 1.100.000,04', expected: '1.100.000', run: (p) => num(Math.round(1_100_000.04 / rateOf(p, 'unit')) * rateOf(p, 'unit')) },
    ],
    impact: { companies: 14, drafts: 37, periods: 9, unknown: 5 },
    example: 'DPP Rp9.166.666,67 dibulatkan menjadi Rp9.166.667 sebelum PPN dihitung.',
  },
  {
    id: 'vat-special-base', name: 'DPP nilai lain dan PPN besaran tertentu', group: 'PPN', phase: 'Di luar Fase 1–3', capability: 'Perlu tinjauan manual', auto: false,
    dateBasis: 'Titik pajak dan objek', calculator: 'Belum ada kalkulator',
    versions: [one({ from: '', summary: 'Per objek; contoh barang bebas biaya 11/12 × (harga jual − laba kotor)', source: SRC.pmk11, params: [
      { key: 'dpp', label: 'Pecahan DPP nilai lain (contoh lampiran)', kind: 'fraction', num: 11, den: 12 },
      { key: 'formula', label: 'Dasar contoh', kind: 'code', value: 'Harga jual − laba kotor' },
      { key: 'objects', label: 'Objek lain', kind: 'code', value: 'Nilai pasar wajar, harga lelang, besaran sektor (LPG, emas)' },
    ] })],
    cases: [{ input: 'Barang bebas biaya: harga jual Rp1.200.000, laba kotor Rp200.000', expected: 'DPP 916.667', run: (p) => `DPP ${num(Math.round((1_000_000 * fracOf(p, 'dpp').num) / fracOf(p, 'dpp').den))}` }],
    impact: none,
  },
  {
    id: 'pkp-threshold', name: 'Batas pengusaha kecil dan status PKP', group: 'PPN', phase: 'Fase 2', capability: 'Memicu tinjauan, status tidak diubah otomatis', auto: false,
    dateBasis: 'Tahun buku; masa pertama wajib memungut dicatat terpisah', calculator: 'threshold.review v1',
    versions: versions([
      { from: '', to: '2014-01-01', summary: 'Peredaran bruto lebih dari Rp600.000.000', source: { label: 'PMK 68/2010', url: SRC.pkp.url }, params: [{ key: 'threshold', label: 'Batas peredaran bruto setahun', kind: 'amount', value: 600_000_000 }] },
      { from: '2014-01-01', summary: 'Peredaran bruto lebih dari Rp4.800.000.000', source: { label: 'PMK 197/2013; PMK 164/2023 Pasal 17–21', url: SRC.pkp.url }, params: [{ key: 'threshold', label: 'Batas peredaran bruto setahun', kind: 'amount', value: 4_800_000_000 }], note: 'Pengukuhan sukarela tetap boleh. Status PKP tidak pernah disimpulkan dari omzet saja.' },
    ]),
    cases: [
      { input: 'Peredaran bruto Rp4.800.000.000', expected: 'Tidak memicu tinjauan', run: (p) => (4_800_000_000 > rateOf(p, 'threshold') ? 'Memicu tinjauan' : 'Tidak memicu tinjauan') },
      { input: 'Peredaran bruto Rp4.800.000.001', expected: 'Memicu tinjauan', run: (p) => (4_800_000_001 > rateOf(p, 'threshold') ? 'Memicu tinjauan' : 'Tidak memicu tinjauan') },
    ],
    impact: { companies: 3, drafts: 0, periods: 0, unknown: 1 },
  },
  {
    id: 'input-vat-credit', name: 'Batas pengkreditan PPN masukan', group: 'PPN', phase: 'Fase 2', capability: 'Dihitung otomatis', auto: true,
    dateBasis: 'Masa faktur', calculator: 'calendar.credit-window v1',
    versions: [one({ from: '', summary: 'Masa faktur ditambah 3 masa berikutnya', source: SRC.credit, params: [{ key: 'window', label: 'Masa pengkreditan setelah masa faktur', kind: 'count', value: 3, unit: 'masa' }] })],
    cases: [
      { input: 'Faktur Desember 2026, dikreditkan Maret 2027', expected: 'Boleh dikreditkan', run: (p) => (3 <= rateOf(p, 'window') ? 'Boleh dikreditkan' : 'Lewat batas') },
      { input: 'Faktur Desember 2026, dikreditkan April 2027', expected: 'Lewat batas', run: (p) => (4 <= rateOf(p, 'window') ? 'Boleh dikreditkan' : 'Lewat batas') },
    ],
    impact: { companies: 11, drafts: 6, periods: 0, unknown: 0 },
    example: 'Faktur masukan Desember 2026 boleh dikreditkan sampai masa Maret 2027.',
  },
  {
    id: 'faktur-deadlines', name: 'Batas unggah faktur dan sanksi', group: 'PPN', phase: 'Fase 2', capability: 'Pengingat tenggat; denda dicatat sebagai bukti', auto: false,
    dateBasis: 'Tanggal pembuatan faktur', calculator: 'calendar.deadline v1',
    versions: versions([
      { from: '', to: '2020-11-02', summary: 'Denda faktur terlambat 2% DPP', source: { ...SRC.kup, label: 'UU KUP Pasal 14 (sebelum UU Cipta Kerja)' }, params: [{ key: 'upload', label: 'Batas unggah', kind: 'count', value: 20, unit: 'bulan berikutnya (tanggal)' }, { key: 'fine', label: 'Denda faktur terlambat (dari DPP)', kind: 'rate', value: 2 }] },
      { from: '2020-11-02', summary: 'Unggah paling lambat tanggal 20 bulan berikutnya; denda 1% DPP', source: SRC.faktur, params: [{ key: 'upload', label: 'Batas unggah', kind: 'count', value: 20, unit: 'bulan berikutnya (tanggal)' }, { key: 'deemed', label: 'Dianggap tidak dibuat bila lebih dari', kind: 'count', value: 3, unit: 'bulan setelah seharusnya' }, { key: 'fine', label: 'Denda faktur terlambat (dari DPP)', kind: 'rate', value: 1 }], note: 'Tenggat unggah tidak bergeser karena hari libur. Denda ditetapkan terpisah oleh DJP; Aequitas mencatatnya sebagai bukti.' },
    ]),
    cases: [
      { input: 'Faktur dibuat 31 Des 2026', expected: 'Unggah paling lambat 20 Jan 2027', run: (p) => `Unggah paling lambat ${rateOf(p, 'upload')} Jan 2027` },
      { input: 'Denda atas DPP Rp5.500.000', expected: 'Rp 55.000', run: (p) => rp(Math.round((5_500_000 * rateOf(p, 'fine')) / 100)) },
    ],
    impact: { companies: 12, drafts: 4, periods: 0, unknown: 0 },
    example: 'Faktur Desember 2026 diunggah ke Coretax paling lambat 20 Jan 2027.',
  },
  {
    id: 'pph23', name: 'PPh Pasal 23', group: 'PPh', phase: 'Fase 2', capability: 'Bukti potong dicatat; tarif otomatis belum dijadwalkan', auto: false,
    dateBasis: 'Saat dibayar, disediakan atau jatuh tempo', calculator: 'withholding.rate v1',
    versions: [one({ from: '2009-01-01', summary: '15% dividen, bunga, royalti, hadiah; 2% sewa dan jasa', source: SRC.pph23, params: [
      { key: 'passive', label: 'Dividen, bunga, royalti, hadiah', kind: 'rate', value: 15 },
      { key: 'services', label: 'Sewa harta (selain tanah/bangunan) dan jasa', kind: 'rate', value: 2 },
      { key: 'noNpwp', label: 'Tambahan bila tanpa NPWP', kind: 'rate', value: 100 },
    ], note: 'Identitas wajib pajak (termasuk NIK sebagai NPWP) diperiksa; identitas tidak diketahui masuk tinjauan.' })],
    cases: [
      { input: 'Jasa Rp2.400.000, NPWP valid', expected: 'Rp 48.000', run: (p) => rp(Math.round((2_400_000 * rateOf(p, 'services')) / 100)) },
      { input: 'Jasa Rp2.400.000, tanpa NPWP', expected: 'Rp 96.000', run: (p) => rp(Math.round((2_400_000 * rateOf(p, 'services') * (1 + rateOf(p, 'noNpwp') / 100)) / 100)) },
    ],
    impact: { companies: 9, drafts: 5, periods: 2, unknown: 1 },
    example: 'Jasa Rp2.400.000 kepada penerima ber-NPWP → PPh 23 2% Rp48.000.',
  },
  {
    id: 'pph4-2', name: 'PPh final Pasal 4 ayat (2)', group: 'PPh', phase: 'Fase 2', capability: 'Bukti potong dicatat; tarif otomatis belum dijadwalkan', auto: false,
    dateBasis: 'Pembayaran atau akrual sewa, pembayaran jasa konstruksi, peristiwa pengalihan', calculator: 'withholding.object-table v1',
    versions: [one({ from: '', summary: 'Tarif per objek, dipilih dari jenis jasa dan sertifikat', source: SRC.pp34, params: [{ key: 'rates', label: 'Tarif per objek', kind: 'rates', rows: [
      { label: 'Sewa tanah/bangunan', rate: 10 },
      { label: 'Pengalihan hak tanah/bangunan', rate: 2.5 },
      { label: 'Rumah sederhana', rate: 1 },
      { label: 'Konstruksi, kualifikasi kecil', rate: 1.75 },
      { label: 'Konstruksi, tanpa kualifikasi', rate: 4 },
      { label: 'Konstruksi, kualifikasi lain', rate: 2.65 },
      { label: 'Konsultansi konstruksi bersertifikat', rate: 3.5 },
      { label: 'Konsultansi konstruksi tanpa sertifikat', rate: 6 },
    ] }] })],
    cases: [{ input: 'Sewa kantor Rp10.000.000', expected: 'Rp 1.000.000', run: (p) => rp(Math.round((10_000_000 * rowRate(p, 'rates', 0)) / 100)) }],
    impact: { companies: 4, drafts: 2, periods: 1, unknown: 1 },
  },
  {
    id: 'pph21-ter', name: 'PPh 21 tarif efektif (TER)', group: 'PPh', phase: 'Di luar Fase 1–3', capability: 'Angka dari bukti dicatat; tidak dihitung', auto: false,
    dateBasis: 'Masa penggajian dan masa terakhir', calculator: 'Belum ada kalkulator',
    versions: [one({ from: '2024-01-01', summary: 'TER bulanan A/B/C dan TER harian', source: SRC.ter, params: [{ key: 'terA', label: 'Contoh baris TER', kind: 'rates', rows: [
      { label: 'Bulanan A sampai Rp5.400.000', rate: 0 },
      { label: 'Bulanan A Rp5.400.001–Rp5.650.000', rate: 0.25 },
      { label: 'Harian sampai Rp450.000', rate: 0 },
      { label: 'Harian Rp450.001–Rp2.500.000', rate: 0.5 },
    ] }], note: 'Masa terakhir pegawai tetap memakai perhitungan tahunan Pasal 17 dikurangi pemotongan sebelumnya.' })],
    cases: [{ input: 'Kategori A, bruto bulanan Rp5.500.000', expected: 'Rp 13.750', run: (p) => rp(Math.round((5_500_000 * rowRate(p, 'terA', 1)) / 100)) }],
    impact: none,
  },
  {
    id: 'final-umkm', name: 'PPh final UMKM 0,5%', group: 'PPh', phase: 'Fase 3', capability: 'Catatan kelayakan; tidak dihitung', auto: false,
    dateBasis: 'Peredaran bruto bulanan dan kelayakan per tahun pajak', calculator: 'eligibility.umkm (direncanakan)',
    versions: versions([
      { from: '2013-07-01', to: '2018-07-01', summary: '1% dari peredaran bruto', source: { label: 'PP 46/2013', url: SRC.pp20.url }, params: [{ key: 'rate', label: 'Tarif', kind: 'rate', value: 1 }, { key: 'ceiling', label: 'Batas peredaran bruto setahun', kind: 'amount', value: 4_800_000_000 }] },
      { from: '2018-07-01', to: '2026-04-22', summary: '0,5% dengan jangka waktu tetap per bentuk usaha', source: { label: 'PP 23/2018; PP 55/2022', url: SRC.pp20.url }, params: [{ key: 'rate', label: 'Tarif', kind: 'rate', value: 0.5 }, { key: 'ceiling', label: 'Batas peredaran bruto setahun', kind: 'amount', value: 4_800_000_000 }, { key: 'term', label: 'Jangka waktu', kind: 'code', value: 'Orang pribadi 7, koperasi/CV/firma 4, PT 3 tahun pajak' }] },
      { from: '2026-04-22', summary: '0,5%; orang pribadi dan PT perorangan tanpa batas waktu', source: SRC.pp20, params: [{ key: 'rate', label: 'Tarif', kind: 'rate', value: 0.5 }, { key: 'ceiling', label: 'Batas peredaran bruto setahun', kind: 'amount', value: 4_800_000_000 }, { key: 'relief', label: 'Bagian tidak kena pajak (orang pribadi)', kind: 'amount', value: 500_000_000 }, { key: 'term', label: 'Jangka waktu', kind: 'code', value: 'Orang pribadi dan PT perorangan tanpa batas; koperasi 4 tahun pajak' }], note: 'Pasal II mempertahankan masa lama PT/CV/firma yang belum habis. Setiap kelompok diterapkan sebelum diaktifkan.' },
    ]),
    cases: [{ input: 'CV layak, peredaran bruto Rp100.000.000 sebulan', expected: 'Rp 500.000', run: (p) => rp(Math.round((100_000_000 * rateOf(p, 'rate')) / 100)) }],
    impact: none,
  },
  {
    id: 'kup-interest', name: 'Bunga sanksi KUP bulanan', group: 'PPh', phase: 'Belum dijadwalkan', capability: 'Ketetapan dicatat sebagai bukti', auto: false,
    dateBasis: 'Tanggal mulai bunga menurut pasal', calculator: 'Belum ada kalkulator',
    versions: [one({ from: '2026-12-01', to: '2027-01-01', summary: 'Tarif bunga Desember 2026 per kelompok pasal', source: SRC.kmk57, recorded: { at: '2026-11-30T16:40', by: OP }, params: [{ key: 'rates', label: 'Tarif per bulan', kind: 'rates', rows: [
      { label: 'Pasal 19', rate: 0.64 },
      { label: 'Pasal 8(2)/(2a), 9(2a)/(2b), 14(3)', rate: 1.05 },
      { label: 'Pasal 8(5)', rate: 1.47 },
      { label: 'Pasal 13(2)/(2a)', rate: 1.89 },
      { label: 'Pasal 13(3b)', rate: 2.31 },
      { label: 'Imbalan bunga', rate: 0.64 },
    ] }], note: 'KMK baru terbit setiap bulan. Tarif bulan berikutnya tidak pernah ditambahkan begitu saja.' })],
    next: { from: '2027-01-01', summary: 'KMK Januari 2027 belum terbit', source: 'Dipantau di JDIH Kemenkeu' },
    cases: [{ input: 'Pasal 14(3), pokok Rp1.000.000, satu bulan', expected: 'Rp 10.500', run: (p) => rp(Math.round((1_000_000 * rowRate(p, 'rates', 1)) / 100)) }],
    impact: none,
  },
  {
    id: 'filing-penalties', name: 'Denda telat lapor', group: 'Tenggat dan kalender', phase: 'Belum dijadwalkan', capability: 'Ketetapan dicatat sebagai bukti', auto: false,
    dateBasis: 'Kewajiban lapor yang terlambat', calculator: 'Belum ada kalkulator',
    versions: [one({ from: '', summary: 'Denda standar per jenis SPT', source: SRC.kup, params: [{ key: 'amounts', label: 'Denda per SPT', kind: 'amounts', rows: [
      { label: 'SPT Masa PPN', value: 500_000 },
      { label: 'SPT Masa lainnya', value: 100_000 },
      { label: 'SPT Tahunan badan', value: 1_000_000 },
      { label: 'SPT Tahunan orang pribadi', value: 100_000 },
    ] }] })],
    cases: [{ input: 'SPT Masa PPN terlambat', expected: 'Rp 500.000', run: (p) => rp(rowAmount(p, 'amounts', 0)) }],
    impact: none,
  },
  {
    id: 'deposit-filing', name: 'Tenggat setor dan lapor', group: 'Tenggat dan kalender', phase: 'Fase 2', capability: 'Pengingat tenggat', auto: true,
    dateBasis: 'Akhir masa pajak atau akhir tahun buku', calculator: 'calendar.deadline v1',
    versions: [one({ from: '2025-01-01', summary: 'Setor tanggal 15, lapor tanggal 20; PPN akhir bulan berikutnya', source: SRC.pmk81, params: [
      { key: 'deposit', label: 'Setor PPh 21/23/4(2)', kind: 'count', value: 15, unit: 'bulan berikutnya (tanggal)' },
      { key: 'file', label: 'Lapor SPT Masa PPh', kind: 'count', value: 20, unit: 'bulan berikutnya (tanggal)' },
      { key: 'vat', label: 'Setor dan lapor PPN', kind: 'code', value: 'Akhir bulan berikutnya' },
      { key: 'annualCorp', label: 'SPT Tahunan badan', kind: 'count', value: 4, unit: 'bulan setelah tahun buku' },
      { key: 'annualInd', label: 'SPT Tahunan orang pribadi', kind: 'count', value: 3, unit: 'bulan setelah tahun buku' },
    ], note: 'Bila jatuh pada hari libur, setor dan lapor bergeser ke hari kerja berikutnya (lihat Kalender pajak).' })],
    cases: [
      { input: 'PPh 23 masa Desember 2026', expected: 'Setor paling lambat 15 Jan 2027', run: (p) => `Setor paling lambat ${rateOf(p, 'deposit')} Jan 2027` },
      { input: 'PPh 23 masa Februari 2026, tenggat lapor', expected: '25 Mar 2026', run: (p) => date(rollDeadline(`2026-03-${String(rateOf(p, 'file')).padStart(2, '0')}`)) },
    ],
    impact: { companies: 14, drafts: 0, periods: 3, unknown: 0 },
    example: 'PPh 23 masa Desember 2026 disetor paling lambat 15 Jan 2027 dan dilaporkan paling lambat 20 Jan 2027.',
  },
  {
    id: 'holidays', name: 'Hari libur dan cuti bersama', group: 'Tenggat dan kalender', phase: 'Fase 2', capability: 'Data referensi', auto: true,
    dateBasis: 'Tahun tenggat sebenarnya', calculator: 'calendar.working-day v1',
    versions: [one({ from: '2026-01-01', to: '2027-01-01', summary: 'Kalender 2026: 17 libur nasional, 8 cuti bersama', source: SRC.skb, params: [
      { key: 'national', label: 'Libur nasional', kind: 'count', value: 17, unit: 'hari' },
      { key: 'joint', label: 'Cuti bersama', kind: 'count', value: 8, unit: 'hari' },
      { key: 'roll', label: 'Bila tenggat jatuh pada hari libur', kind: 'code', value: 'Hari kerja berikutnya, hanya untuk setor dan lapor' },
    ] })],
    next: { from: '2027-01-01', summary: 'Kalender 2027, terjadwal (contoh demo)', source: 'SKB kalender 2027' },
    cases: [
      { input: 'Lapor masa Februari 2026, 20 Mar (cuti bersama)', expected: '25 Mar 2026', run: () => date(rollDeadline('2026-03-20')) },
      { input: 'Setor masa Februari 2026, 15 Mar (Minggu)', expected: '16 Mar 2026', run: () => date(rollDeadline('2026-03-15')) },
    ],
    impact: { companies: 14, drafts: 0, periods: 1, unknown: 0 },
    example: 'Lapor masa Februari 2026 jatuh pada 20 Mar (cuti bersama) dan bergeser ke 25 Mar 2026.',
  },
  ...(
    [
      ['djp-transaction-codes', 'Kode Transaksi', 'Perlakuan faktur, misalnya 04 DPP nilai lain, 07 PPN tidak dipungut, 08 dibebaskan', 10],
      ['djp-object-codes', 'Kode Objek Pajak', 'Objek pemotongan PPh pada bukti potong', 412],
      ['djp-facility-codes', 'Kode Cap Fasilitas', 'Keterangan fasilitas, hanya bila ada hak yang sah', 38],
      ['djp-unit-codes', 'Satuan Ukur', 'Satuan baris faktur', 34],
    ] as const
  ).map(([id, name, use, rows]): RuleFamily => ({
    id, name: `${name} DJP`, group: 'Referensi DJP', phase: 'Fase 2', capability: 'Data referensi', auto: true,
    dateBasis: 'Tanggal transaksi untuk kelayakan; tanggal unggah untuk format', calculator: 'reference.table v1',
    versions: [one({ from: '2026-01-01', summary: `${rows} baris, rilis Januari 2026`, source: SRC.djp, params: [
      { key: 'rows', label: 'Baris kode', kind: 'count', value: rows, unit: 'kode' },
      { key: 'use', label: 'Dipakai untuk', kind: 'code', value: use },
      { key: 'file', label: 'Berkas', kind: 'code', value: 'Template Coretax Januari 2026 (nol di depan dipertahankan)' },
    ] })],
    next: id === 'djp-unit-codes' ? { from: '2027-01-01', summary: 'Rilis Januari 2027: 2 ditambah, 1 diubah, 1 ditarik (contoh demo)', source: 'Impor referensi DJP' } : undefined,
    cases: [{ input: 'Kode yang ditarik masih dipakai dokumen lama', expected: 'Tetap ada di rilis lama', run: () => 'Tetap ada di rilis lama' }],
    impact: id === 'djp-unit-codes' ? { companies: 6, drafts: 3, periods: 0, unknown: 0 } : none,
    example: id === 'djp-unit-codes' ? 'Baris faktur memakai kode Satuan Ukur DJP. Mulai 1 Jan 2027 kode UM.0030 (Paket, lama) ditarik; faktur yang diunggah sesudahnya memakai kode pengganti.' : undefined,
  })),
  {
    id: 'books-retention', name: 'Pembukuan dan retensi', group: 'Pembukuan dan pelaporan', phase: 'Fase 1', capability: 'Kebijakan diterapkan', auto: true,
    dateBasis: 'Tahun buku', calculator: 'policy.retention v1',
    versions: [one({ from: '', summary: 'Rupiah dan Bahasa Indonesia; simpan 10 tahun di Indonesia', source: SRC.kup, params: [
      { key: 'retention', label: 'Masa simpan dokumen', kind: 'count', value: 10, unit: 'tahun' },
      { key: 'currency', label: 'Mata uang dan bahasa', kind: 'code', value: 'Rupiah (IDR), Bahasa Indonesia' },
    ] })],
    cases: [{ input: 'Dokumen tahun buku 2026', expected: 'Disimpan sampai akhir 2036', run: (p) => `Disimpan sampai akhir ${2026 + rateOf(p, 'retention')}` }],
    impact: none,
  },
  {
    id: 'reporting-emkm', name: 'Laporan keuangan SAK EMKM', group: 'Pembukuan dan pelaporan', phase: 'Fase 1', capability: 'Dihitung otomatis', auto: true,
    dateBasis: 'Periode pelaporan dan kerangka saat tutup buku', calculator: 'report.emkm v1',
    versions: [one({ from: '2018-01-01', summary: 'Akrual; posisi keuangan, laba rugi, catatan', source: SRC.emkm, params: [
      { key: 'basis', label: 'Dasar', kind: 'code', value: 'Akrual' },
      { key: 'statements', label: 'Laporan', kind: 'count', value: 3, unit: 'laporan (posisi keuangan, laba rugi, catatan)' },
    ] })],
    cases: [{ input: 'Tutup buku Desember 2026', expected: '3 laporan', run: (p) => `${rateOf(p, 'statements')} laporan` }],
    impact: none,
  },
  {
    id: 'reporting-ep', name: 'Laporan keuangan SAK EP', group: 'Pembukuan dan pelaporan', phase: 'Fase 3 · Menunggu validasi standar', capability: 'Belum tersedia', auto: false,
    dateBasis: 'Periode pelaporan dan kerangka saat tutup buku', calculator: 'Belum ada kalkulator',
    versions: [one({ from: '2025-01-01', summary: 'SAK EP menggantikan SAK ETAP', source: SRC.ep, params: [
      { key: 'status', label: 'Status pemetaan', kind: 'code', value: 'Menunggu bab berlisensi final' },
    ] })],
    cases: [{ input: 'Perusahaan memilih SAK EP', expected: 'Ditolak: belum tersedia', run: () => 'Ditolak: belum tersedia' }],
    impact: none,
  },
];

export const ruleById = (id: string) => ruleFamilies.find((f) => f.id === id);
export const currentVersion = (f: RuleFamily, on = '2026-12-31') =>
  [...f.versions].reverse().find((v) => (!v.from || v.from <= on) && (!v.to || on < v.to)) ?? f.versions[f.versions.length - 1];

// ---------------------------------------------------------------------------
// Operator import of a DJP reference file (demo diff).

export const djpImport = {
  table: 'Satuan Ukur',
  file: 'satuan-ukur-coretax-2027-01.xlsx',
  retrieved: '2026-12-29T09:12',
  sha256: '4f1c9e0b7a2d…c83e51',
  previous: 'Rilis Januari 2026 (34 kode)',
  from: '2027-01-01',
  added: [
    { code: 'UM.0035', label: 'Kilowatt jam (kWh)' },
    { code: 'UM.0036', label: 'Meter kubik (m³)' },
  ],
  changed: [{ code: 'UM.0021', from: 'Lusin', to: 'Lusin (12 unit)' }],
  withdrawn: [{ code: 'UM.0030', label: 'Paket (lama)', usedBy: 3 }],
};

export const importHistory = [
  { at: '2026-12-29T09:20', table: 'Satuan Ukur', file: 'satuan-ukur-coretax-2027-01.xlsx', result: '2 ditambah, 1 diubah, 1 ditarik', state: 'Terjadwal 1 Jan 2027' },
  { at: '2026-01-05T10:00', table: 'Kode Objek Pajak', file: 'kode-objek-pajak-2026-01.xlsx', result: '412 kode', state: 'Berlaku' },
  { at: '2026-01-05T09:40', table: 'Kode Transaksi', file: 'kode-transaksi-2026-01.xlsx', result: '10 kode', state: 'Berlaku' },
  { at: '2026-01-05T09:30', table: 'Kode Cap Fasilitas', file: 'kode-cap-fasilitas-2026-01.xlsx', result: '38 kode', state: 'Berlaku' },
  { at: '2026-01-05T09:10', table: 'Satuan Ukur', file: 'satuan-ukur-coretax-2026-01.xlsx', result: '34 kode', state: 'Berlaku sampai 31 Des 2026' },
];

// ---------------------------------------------------------------------------
// Company emergency rule (Aturan khusus perusahaan) and its reconciliation, first demo company only.

export const LOCAL_STATE_LABEL: Record<LocalRuleState, string> = {
  draft: 'Draf',
  pending: 'Menunggu persetujuan',
  scheduled: 'Terjadwal',
  active: 'Berlaku',
  superseded: 'Digantikan oleh aturan resmi',
};

/** States in which documents carry the "Menggunakan aturan khusus perusahaan" badge (kept on snapshots after supersession). */
export const localRuleUsed = (s: LocalRuleState) => s === 'scheduled' || s === 'active' || s === 'superseded';

export const localRule = {
  id: 'LR-2026-001',
  title: 'Cuti bersama tambahan 15 Jan 2027',
  family: 'holidays',
  revision: 2,
  reason: 'Pengumuman pemerintah menambah cuti bersama pada 15 Jan 2027; kalender 2027 di pustaka belum memuat tanggal ini, padahal tenggat setor masa Desember jatuh hari itu.',
  instrument: 'SKB perubahan kalender 2027, Diktum Kesatu (contoh demo)',
  url: 'https://www.setneg.go.id/',
  scope: 'Perusahaan ini saja; tenggat setor dan lapor yang jatuh 15 Jan 2027',
  from: '2027-01-15',
  to: '2027-01-16',
  params: [
    { key: 'extra', label: 'Cuti bersama tambahan', kind: 'code', value: 'Jumat, 15 Jan 2027' },
    { key: 'roll', label: 'Berlaku untuk', kind: 'code', value: 'Setor dan lapor; tenggat faktur tidak bergeser' },
  ] as Param[],
  cases: [
    { input: 'Setor PPh 23 masa Desember 2026, tenggat 15 Jan 2027', expected: 'Senin, 18 Jan 2027', actual: 'Senin, 18 Jan 2027' },
    { input: 'Unggah faktur Desember 2026, tenggat 20 Jan 2027', expected: 'Tidak bergeser', actual: 'Tidak bergeser' },
    { input: 'Setor PPh 23 masa November 2026, tenggat 15 Des 2026', expected: 'Tidak berubah', actual: 'Tidak berubah' },
  ],
  preview: [
    { what: 'Tenggat setor PPh 23 masa Desember 2026', before: 'Jumat, 15 Jan 2027', after: 'Senin, 18 Jan 2027' },
    { what: 'Tenggat setor PPh 21 masa Desember 2026', before: 'Jumat, 15 Jan 2027', after: 'Senin, 18 Jan 2027' },
  ],
  official: 'Kalender pajak 2027 dari pustaka, mulai 1 Jan 2027: 15 Jan 2027 hari kerja biasa. Cuti bersama tambahan itu hanya untuk ASN dan tidak menggeser tenggat pajak.',
};

export const reconciliationItems = [
  { id: 'RC-2027-001', doc: 'BP-2026-0001', href: '/tax/BP-2026-0001', what: 'Tenggat setor PPh 23 masa Desember 2026', local: 'Senin, 18 Jan 2027', official: 'Jumat, 15 Jan 2027', note: 'Belum disetor. Cuplikan asli tetap berlencana aturan khusus.' },
  { id: 'RC-2027-002', doc: 'PPh 21 Desember 2026', href: '/tax/pay-and-file', what: 'Tenggat setor PPh 21 masa Desember 2026', local: 'Senin, 18 Jan 2027', official: 'Jumat, 15 Jan 2027', note: 'Belum disetor.' },
];
