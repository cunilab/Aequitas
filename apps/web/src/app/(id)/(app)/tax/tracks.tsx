import { Pill } from '@/components/kit';
import type { TaxDocument } from '@/lib/demo-data';
import { useFormat } from '@/i18n/format-hook';
import { djpLabel } from '@/i18n/labels';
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

export function ReviewBadge({ doc }: { doc: TaxDocument }) {
  const t = useTranslations();

  return doc.tracks.review === 'reviewed' ? <Pill tone="accent">{t('taxTracks.reviewed')}</Pill> : <Pill tone="neutral">{t('taxTracks.prepared')}</Pill>;
}

export function DjpBadge({ doc }: { doc: TaxDocument }) {
  const t = useTranslations();
  return <Pill tone={DJP_TONE[doc.tracks.djp]}>{djpLabel(t, doc.tracks.djp)}</Pill>;
}

export function CreditBadge({ doc }: { doc: TaxDocument }) {
  const t = useTranslations();

  if (doc.kind !== 'input_tax_invoice') return <span className="text-xs text-muted-foreground">{t('taxTracks.notApplicable')}</span>;
  const c = doc.tracks.credit;
  if (c === 'creditable') return <Pill tone="accent">{t('taxTracks.creditable')}</Pill>;
  if (c === 'non_creditable') return <Pill tone="muted">{t('taxTracks.notCreditable')}</Pill>;
  return <Pill tone="warning">{t('taxTracks.waiting')}</Pill>;
}

export function ReportBadge({ doc }: { doc: TaxDocument }) {
  const t = useTranslations();
  const fmt = useFormat();

  return doc.tracks.reportedPeriod ? <Pill tone="accent">{t('taxTracks.reported')} {fmt.period(doc.tracks.reportedPeriod).replace(t('taxTracks.december'), t('taxTracks.dec'))}</Pill> : <Pill tone="muted">{t('taxTracks.notReportedYet')}</Pill>;
}
