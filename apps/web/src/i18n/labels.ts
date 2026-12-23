import type { LoginRequestStatus, RoleId, Subscription, TaxDocument } from '@/lib/demo-data';
import type { LocalRuleState } from '@/lib/demo-store';
import type { Phase, RuleFamily } from '@/lib/tax-rules';

type Say<K extends string> = (key: K) => string;

const ROLE = {
  owner: 'labels.roleOwner',
  preparer: 'labels.rolePreparer',
  reviewer: 'labels.roleReviewer',
  closer: 'labels.roleCloser',
  manager: 'labels.roleManager',
  auditor: 'labels.roleAuditor',
} as const;

const ROLE_CAN = {
  preparer: 'labels.rolePreparerCan',
  reviewer: 'labels.roleReviewerCan',
  closer: 'labels.roleCloserCan',
  manager: 'labels.roleManagerCan',
  auditor: 'labels.roleAuditorCan',
} as const;

const SUB = {
  active: 'labels.subActive',
  past_due: 'labels.subPastDue',
  suspended: 'labels.subSuspended',
  ended: 'labels.subEnded',
} as const;

const REQUEST = {
  pending: 'labels.reqPending',
  fulfilled: 'labels.reqFulfilled',
  declined: 'labels.reqDeclined',
  withdrawn: 'labels.reqWithdrawn',
} as const;

const CONTACT = {
  customer: 'labels.kindCustomer',
  supplier: 'labels.kindSupplier',
  both: 'labels.kindBoth',
  other: 'labels.kindOther',
} as const;

const TAX_KIND = {
  output_tax_invoice: 'taxVat.outputFaktur',
  input_tax_invoice: 'taxVat.inputFaktur',
  withholding_slip_issued: 'labels.slipIssued',
  withholding_slip_received: 'labels.slipReceived',
} as const;

const DJP = {
  not_exported: 'labels.djpNotExported',
  exported: 'labels.djpExported',
  submitted: 'labels.djpSubmitted',
  djp_approved: 'labels.djpApproved',
  djp_rejected: 'labels.djpRejected',
  cancelled: 'labels.djpCancelled',
  replaced: 'labels.djpReplaced',
} as const;

const LOCAL = {
  draft: 'labels.localDraft',
  pending: 'labels.localPending',
  scheduled: 'labels.localScheduled',
  active: 'labels.localActive',
  superseded: 'labels.localSuperseded',
} as const;

const AREA = {
  journal: 'labels.areaJournal',
  sales: 'labels.areaSales',
  purchases: 'labels.areaPurchases',
  bank: 'labels.areaBank',
  tax: 'labels.areaTax',
} as const;

const PHASE = {
  'Fase 1': 'labels.phase1',
  'Fase 2': 'labels.phase2',
  'Fase 3': 'labels.phase3',
  'Di luar Fase 1–3': 'labels.phaseOutside',
  'Belum dijadwalkan': 'labels.phaseUnscheduled',
  'Fase 3 · Menunggu validasi standar': 'labels.phaseWaitingStandard',
} as const satisfies Record<Phase, string>;

const GROUP = {
  PPN: 'labels.groupPpn',
  PPh: 'labels.groupPph',
  'Tenggat dan kalender': 'labels.groupCalendar',
  'Referensi DJP': 'labels.groupDjp',
  'Pembukuan dan pelaporan': 'labels.groupBooks',
} as const satisfies Record<RuleFamily['group'], string>;

type CapKey =
  | 'labels.capAuto'
  | 'labels.capAutoPositive'
  | 'labels.capManual'
  | 'labels.capReviewTrigger'
  | 'labels.capDeadlinePenalty'
  | 'labels.capSlipNoRate'
  | 'labels.capRecordedNotCalculated'
  | 'labels.capEligibility'
  | 'labels.capAssessment'
  | 'labels.capDeadline'
  | 'labels.capReference'
  | 'labels.capPolicy'
  | 'labels.capUnavailable';

const CAPABILITY: Record<string, CapKey> = {
  'Dihitung otomatis': 'labels.capAuto',
  'Dihitung otomatis, satu baris positif': 'labels.capAutoPositive',
  'Perlu tinjauan manual': 'labels.capManual',
  'Memicu tinjauan, status tidak diubah otomatis': 'labels.capReviewTrigger',
  'Pengingat tenggat; denda dicatat sebagai bukti': 'labels.capDeadlinePenalty',
  'Bukti potong dicatat; tarif otomatis belum dijadwalkan': 'labels.capSlipNoRate',
  'Angka dari bukti dicatat; tidak dihitung': 'labels.capRecordedNotCalculated',
  'Catatan kelayakan; tidak dihitung': 'labels.capEligibility',
  'Ketetapan dicatat sebagai bukti': 'labels.capAssessment',
  'Pengingat tenggat': 'labels.capDeadline',
  'Data referensi': 'labels.capReference',
  'Kebijakan diterapkan': 'labels.capPolicy',
  'Belum tersedia': 'labels.capUnavailable',
};

/** Indonesian source sentences that are chrome, keyed to the catalog. Unknown text is returned as-is (sample data). */
const COPY = {
  'Aturan pajak berubah': 'labels.noticeRuleTitle',
  'Mulai 1 Jan 2027, kode Satuan Ukur DJP UM.0030 (Paket, lama) ditarik. 1 draf faktur, FK-2026-0002, memakai kode ini dan perlu ditinjau sebelum diunggah ke Coretax.': 'labels.noticeRuleBody',
  'Lihat perubahan': 'labels.noticeSeeChange',
  'Tinjau draf': 'labels.noticeReviewDraft',
  'Draf pembayaran menunggu posting': 'labels.noticePayTitle',
  'Siti menyusun PAY-2026-0002 dari PT Cahaya Abadi Teknik senilai Rp 13.320.000.': 'labels.noticePayBody',
  'Faktur FK-2026-0002 belum terbit': 'labels.noticeFakturTitle',
  'PPN Rp 660.000 tetap terutang untuk masa Desember. Unggah ke Coretax paling lambat 20 Jan 2027.': 'labels.noticeFakturBody',
  'Setoran PPN Desember diposting': 'labels.noticeVatTitle',
  'Rina memposting setoran PPN Rp 396.000. Lapor SPT Masa PPN paling lambat 31 Jan 2027.': 'labels.noticeVatBody',
  'Permintaan akses dukungan': 'labels.noticeSupportTitle',
  'Rizky Hidayat (tim Aequitas) meminta akses baca ke Jurnal selama 1 jam untuk tiket #1042. Setujui, persempit atau tolak di halaman perusahaan; tanpa jawaban, permintaan berakhir dalam 48 jam.': 'labels.noticeSupportBody',
  'Tagihan langganan jatuh tempo 1 Jan 2027': 'labels.noticeBillTitle',
  'Bila belum dibayar, status menjadi Lewat jatuh tempo dengan masa tenggang 7 hari sampai 8 Jan 2027. Setelah itu perusahaan ditangguhkan dan buku hanya bisa dibaca.': 'labels.noticeBillBody',
  'Permintaan akun dipenuhi': 'labels.noticeFulfilledTitle',
  'Tim Aequitas mengirim tautan aktivasi ke fajar@nusantarasolusi.co.id (Penyusun). Akun aktif setelah tautan dipakai.': 'labels.noticeFulfilledBody',
  'Permintaan akun ditolak': 'labels.noticeDeclinedTitle',
  'Tim Aequitas menolak akun untuk tono.keuangan@example.com: gunakan email kerja perusahaan.': 'labels.noticeDeclinedBody',
  'Bukti potong PPh 23 diunggah': 'labels.noticeSlipTitle',
  'BP-2026-0001 menunggu persetujuan di Coretax. Setor Rp 48.000 paling lambat 15 Jan 2027.': 'labels.noticeSlipBody',
  'Masuk dari perangkat baru': 'labels.noticeDeviceTitle',
  'Akun Anda masuk dari Chrome di macOS, sekitar Jakarta, 31 Des 2026 pukul 08.02. Sesi di Safari di iPhone diakhiri. Bukan Anda? Ganti kata sandi lalu beri tahu pemilik bisnis.': 'labels.noticeDeviceBody',
  'Faktur belum terbit. PPN Rp 660.000 tetap terutang sejak titik pajak 31 Des 2026.': 'labels.flagFaktur',
  'Bukti potong menunggu tanda tangan di Coretax. Setor paling lambat 15 Jan 2027.': 'labels.flagSlip',
  'KMK Januari 2027 belum terbit': 'labels.kmkNotIssued',
  'Hari libur untuk tenggat 15 Jan 2027': 'labels.localBasisLabel',
  'Tanggal tenggat sebenarnya': 'labels.localBasisDate',
  'Digantikan oleh aturan resmi: kalender pajak 2027 menetapkan tenggat 15 Jan 2027, aturan khusus 18 Jan 2027. Lencana tetap pada cuplikan asli; selisihnya ada di Perlu rekonsiliasi.': 'labels.localBasisSuperseded',
  'Tenggat setor bergeser ke Senin, 18 Jan 2027, untuk perusahaan ini saja.': 'labels.localBasisShift',
  'Peninjau kedua selama Budi cuti': 'labels.purposeSecondReviewer',
  'Staf keuangan baru mulai Januari': 'labels.purposeNewStaff',
  'Bantuan input akhir tahun': 'labels.purposeYearEnd',
  'Akses baca untuk magang': 'labels.purposeIntern',
  'Staf admin keuangan baru': 'labels.purposeAdmin',
  'Tautan aktivasi dikirim 29 Des 2026; belum diterima': 'labels.noteLinkSent',
  'Gunakan email kerja perusahaan': 'labels.noteWorkEmail',
  '2 ditambah, 1 diubah, 1 ditarik': 'labels.importDiff',
  'Terjadwal 1 Jan 2027': 'labels.importScheduled',
  '412 kode': 'labels.import412',
  '10 kode': 'labels.import10',
  '38 kode': 'labels.import38',
  '34 kode': 'labels.import34',
  'Berlaku': 'labels.importInForce',
  'Berlaku sampai 31 Des 2026': 'labels.importInForceUntil',
  "Draf dibuat senilai Rp 6.660.000": 'labels.auditDraft6660',
  "Draf dibuat senilai Rp 50.000": 'labels.auditDraft50',
  "Draf penerimaan pembayaran dibuat senilai Rp 13.320.000": 'labels.auditReceipt',
  "Draf → diposting senilai Rp 20.000.000": 'labels.auditPost20',
  "Draf → diposting senilai Rp 13.320.000": 'labels.auditPost13',
  "Draf → diposting senilai Rp 6.660.000": 'labels.auditPost6',
  "Draf → diposting senilai Rp 2.664.000": 'labels.auditPost2',
  "Draf → diposting senilai Rp 3.330.000": 'labels.auditPost3',
  "Draf → diposting senilai Rp 5.000.000": 'labels.auditPost5',
  "Akses dicabut oleh pemilik; sesi dukungan ditutup": 'labels.auditRevoked',
  "Rizky Hidayat melihat JE-2026-1205 v2; NPWP dan nomor rekening disamarkan": 'labels.auditViewed',
  "Minta akun baru: Penyusun": 'labels.auditAskPreparer',
  "Akun diaktifkan dan MFA dipasang": 'labels.auditMfa',
  "Akun pemilik bisnis dibuat; tautan aktivasi dikirim": 'labels.auditOwner',
  "Setoran PPN dari baris PPN yang sudah diposting": 'labels.auditPpnReason',
  "Masalah sudah dijelaskan": 'labels.auditExplained',
  "Pengumuman pemerintah menambah cuti bersama pada 15 Jan 2027; kalender 2027 di pustaka belum memuat tanggal ini, padahal tenggat setor masa Desember jatuh hari itu.": 'labels.lrReason',
  "Perusahaan ini saja; tenggat setor dan lapor yang jatuh 15 Jan 2027": 'labels.lrScope',
  "Berlaku untuk": 'labels.lrApplies',
  "Setor dan lapor; tenggat faktur tidak bergeser": 'labels.lrRoll',
  "Unggah faktur Desember 2026, tenggat 20 Jan 2027": 'labels.lrUpload',
  "Tidak bergeser": 'labels.lrNoMove',
  "Setor PPh 23 masa November 2026, tenggat 15 Des 2026": 'labels.lrNov',
  "Tidak berubah": 'labels.lrSame',
  "Kalender pajak 2027 dari pustaka, mulai 1 Jan 2027: 15 Jan 2027 hari kerja biasa. Cuti bersama tambahan itu hanya untuk ASN dan tidak menggeser tenggat pajak.": 'labels.lrOfficial',
  "Belum disetor. Cuplikan asli tetap berlencana aturan khusus.": 'labels.reconNote',
  "Belum disetor.": 'labels.reconUnpaid',
  'Akhir masa pajak atau akhir tahun buku': 'labels.basisPeriodOrYearEnd',
  'Kewajiban lapor yang terlambat': 'labels.basisLateReporting',
  'Masa faktur': 'labels.basisInvoicePeriod',
  'Masa penggajian dan masa terakhir': 'labels.basisPayroll',
  'Pembayaran atau akrual sewa, pembayaran jasa konstruksi, peristiwa pengalihan': 'labels.basisRentConstruction',
  'Peredaran bruto bulanan dan kelayakan per tahun pajak': 'labels.basisTurnover',
  'Periode pelaporan dan kerangka saat tutup buku': 'labels.basisReporting',
  'Saat dibayar, disediakan atau jatuh tempo': 'labels.basisPaidOrDue',
  'Tahun buku': 'labels.basisFiscalYear',
  'Tahun buku; masa pertama wajib memungut dicatat terpisah': 'labels.basisCollector',
  'Tahun tenggat sebenarnya': 'labels.basisDeadlineYear',
  'Tanggal dokumen dan konvensi ekspor': 'labels.basisDocumentDate',
  'Tanggal mulai bunga menurut pasal': 'labels.basisInterestStart',
  'Tanggal pembuatan faktur': 'labels.basisInvoiceCreated',
  'Tanggal transaksi untuk kelayakan; tanggal unggah untuk format': 'labels.basisTransactionUpload',
  'Titik pajak (termasuk uang muka bila berlaku)': 'labels.basisTaxPointAdvance',
  'Titik pajak dan objek': 'labels.basisTaxPointObject',
  'Belum ada kalkulator': 'labels.calculatorNone',
  'eligibility.umkm (direncanakan)': 'labels.calculatorPlanned',
} as const;

type CopyKey = (typeof COPY)[keyof typeof COPY];

export function roleLabel(t: Say<(typeof ROLE)[RoleId]>, id: RoleId) {
  return t(ROLE[id]);
}

export function roleCan(t: Say<(typeof ROLE_CAN)[keyof typeof ROLE_CAN]>, id: keyof typeof ROLE_CAN) {
  return t(ROLE_CAN[id]);
}

export function subscriptionLabel(t: Say<(typeof SUB)[Subscription]>, id: Subscription) {
  return t(SUB[id]);
}

export function loginRequestLabel(t: Say<(typeof REQUEST)[LoginRequestStatus]>, id: LoginRequestStatus) {
  return t(REQUEST[id]);
}

export function contactKindLabel(t: Say<(typeof CONTACT)[keyof typeof CONTACT]>, id: keyof typeof CONTACT) {
  return t(CONTACT[id]);
}

export function taxKindLabel(t: Say<(typeof TAX_KIND)[TaxDocument['kind']]>, id: TaxDocument['kind']) {
  return t(TAX_KIND[id]);
}

export function djpLabel(t: Say<(typeof DJP)[TaxDocument['tracks']['djp']]>, id: TaxDocument['tracks']['djp']) {
  return t(DJP[id]);
}

export function localStateLabel(t: Say<(typeof LOCAL)[LocalRuleState]>, id: LocalRuleState) {
  return t(LOCAL[id]);
}

export function supportAreaLabel(t: Say<(typeof AREA)[keyof typeof AREA]>, id: string) {
  return id in AREA ? t(AREA[id as keyof typeof AREA]) : id;
}

export function phaseLabel(t: Say<(typeof PHASE)[Phase]>, phase: Phase) {
  return t(PHASE[phase]);
}

export function groupLabel(t: Say<(typeof GROUP)[RuleFamily['group']]>, group: RuleFamily['group']) {
  return t(GROUP[group]);
}

export function capabilityLabel(t: Say<CapKey>, capability: string) {
  const key = CAPABILITY[capability];
  return key ? t(key) : capability;
}

export function uiText(t: Say<CopyKey>, raw: string) {
  const key = COPY[raw as keyof typeof COPY];
  return key ? t(key) : raw;
}
