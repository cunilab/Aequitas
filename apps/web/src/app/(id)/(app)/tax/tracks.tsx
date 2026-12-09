import { Pill } from '@/components/kit';
import type { TaxDocument } from '@/lib/demo-data';
import { period } from '@/lib/format';
import { djpLabel } from '@/i18n/labels';
import { getLocale, getTranslations } from 'next-intl/server';
import { useTranslations } from 'next-intl';

const DJP_TONE = {
  not_exported: 'warning',
  exported: 'neutral',
  submitted: 'neutral',
  djp_approved: 'accent',
  djp_rejected: 'danger',
  cancelled: 'muted',
  replaced: 'muted',
} as const;

export async function ReviewBadge({ doc }: { doc: TaxDocument }) {
  const t = await getTranslations();

  return doc.tracks.review === 'reviewed' ? <Pill tone="accent">{t('taxTracks.ditinjau')}</Pill> : <Pill tone="neutral">{t('taxTracks.disiapkan')}</Pill>;
}

export function DjpBadge({ doc }: { doc: TaxDocument }) {
  const t = useTranslations();
  return <Pill tone={DJP_TONE[doc.tracks.djp]}>{djpLabel(t, doc.tracks.djp)}</Pill>;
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
