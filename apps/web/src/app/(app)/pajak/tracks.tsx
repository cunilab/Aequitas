import { Pill } from '@/components/kit';
import type { TaxDocument } from '@/lib/demo-data';
import { period } from '@/lib/format';

export const KIND_LABEL: Record<TaxDocument['kind'], string> = {
  faktur_keluaran: 'Faktur keluaran',
  faktur_masukan: 'Faktur masukan',
  bupot_issued: 'Bukti potong dibuat',
  bupot_received: 'Bukti potong diterima',
};

const DJP: Record<TaxDocument['tracks']['djp'], [string, 'accent' | 'warning' | 'danger' | 'neutral' | 'muted']> = {
  not_exported: ['Belum diekspor', 'warning'],
  exported: ['Diekspor', 'neutral'],
  submitted: ['Diunggah, menunggu', 'neutral'],
  djp_approved: ['Disetujui DJP', 'accent'],
  djp_rejected: ['Ditolak DJP', 'danger'],
  cancelled: ['Dibatalkan', 'muted'],
  replaced: ['Diganti', 'muted'],
};

export function ReviewBadge({ doc }: { doc: TaxDocument }) {
  return doc.tracks.review === 'reviewed' ? <Pill tone="accent">Ditinjau</Pill> : <Pill tone="neutral">Disiapkan</Pill>;
}

export function DjpBadge({ doc }: { doc: TaxDocument }) {
  const [label, tone] = DJP[doc.tracks.djp];
  return <Pill tone={tone}>{label}</Pill>;
}

export function CreditBadge({ doc }: { doc: TaxDocument }) {
  if (doc.kind !== 'faktur_masukan') return <span className="text-xs text-muted-foreground">Tidak berlaku</span>;
  const c = doc.tracks.credit;
  if (c === 'creditable') return <Pill tone="accent">Dapat dikreditkan</Pill>;
  if (c === 'non_creditable') return <Pill tone="muted">Tidak dapat dikreditkan</Pill>;
  return <Pill tone="warning">Menunggu</Pill>;
}

export function ReportBadge({ doc }: { doc: TaxDocument }) {
  return doc.tracks.reportedMasa ? <Pill tone="accent">Dilaporkan {period(doc.tracks.reportedMasa).replace('Desember', 'Des')}</Pill> : <Pill tone="muted">Belum dilaporkan</Pill>;
}
