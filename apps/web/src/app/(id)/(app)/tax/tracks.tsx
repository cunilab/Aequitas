import { Pill } from '@/components/kit';
import type { TaxDocument } from '@/lib/demo-data';
import { period } from '@/lib/format';
import { getLocale, getTranslations } from 'next-intl/server';

export const KIND_LABEL: Record<TaxDocument['kind'], string> = {
  output_tax_invoice: 'Faktur keluaran',
  input_tax_invoice: 'Faktur masukan',
  withholding_slip_issued: 'Bukti potong dibuat',
  withholding_slip_received: 'Bukti potong diterima',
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

export async function ReviewBadge({ doc }: { doc: TaxDocument }) {
  const t = await getTranslations();

  return doc.tracks.review === 'reviewed' ? <Pill tone="accent">{t('taxTracks.ditinjau')}</Pill> : <Pill tone="neutral">{t('taxTracks.disiapkan')}</Pill>;
}

export function DjpBadge({ doc }: { doc: TaxDocument }) {
  const [label, tone] = DJP[doc.tracks.djp];
  return <Pill tone={tone}>{label}</Pill>;
}

export async function CreditBadge({ doc }: { doc: TaxDocument }) {
  const t = await getTranslations();

  if (doc.kind !== 'input_tax_invoice') return <span className="text-xs text-muted-foreground">{t('taxTracks.tidak-berlaku')}</span>;
  const c = doc.tracks.credit;
  if (c === 'creditable') return <Pill tone="accent">{t('taxTracks.dapat-dikreditkan')}</Pill>;
  if (c === 'non_creditable') return <Pill tone="muted">{t('taxTracks.tidak-dapat-dikreditkan')}</Pill>;
  return <Pill tone="warning">{t('taxTracks.menunggu')}</Pill>;
}

export async function ReportBadge({ doc }: { doc: TaxDocument }) {
  const t = await getTranslations();
  const locale = (await getLocale()) === 'en' ? 'en' as const : 'id' as const;

  return doc.tracks.reportedPeriod ? <Pill tone="accent">{t('taxTracks.dilaporkan')} {period(doc.tracks.reportedPeriod, locale).replace(t('taxTracks.desember'), t('taxTracks.des'))}</Pill> : <Pill tone="muted">{t('taxTracks.belum-dilaporkan')}</Pill>;
}
