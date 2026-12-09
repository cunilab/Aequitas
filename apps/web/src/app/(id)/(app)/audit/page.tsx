'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { NoDataYet, PageHeader, Pill, Segmented } from '@/components/kit';
import { actorById, auditEvents, type AuditEvent } from '@/lib/demo-data';
import { roleLabel, uiText } from '@/i18n/labels';
import { useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const FILTERS = ['ALL', 'POSTING', 'DRAFT', 'SETTINGS', 'LOCK', 'ACCESS', 'MEMBERSHIP', 'SUBSCRIPTION', 'HISTORY', 'EXPORT'] as const;
export default function AuditPage() {
  const t = useTranslations();
const actorName = (e: AuditEvent) => (e.actor === 'operator' ? t('audit.tim-aequitas') : e.actor === 'system' ? t('audit.sistem') : actorById(e.actor).name);
const ACTION_LABEL: Record<AuditEvent['action'], string> = {
  POSTING: t('dashboard.posting'),
  REVERSAL: t('audit.pembalikan'),
  LOCK: t('audit.kunci-periode'),
  UNLOCK: t('audit.buka-periode'),
  SETTINGS: t('appShell.navSettings'),
  DRAFT: t('audit.draf-dibuat'),
  ACCESS: t('companiesIdCompanyDetail.akses-dukungan'),
  MEMBERSHIP: t('profile.keanggotaan'),
  SUBSCRIPTION: t('companies.langganan'),
  HISTORY: t('history.riwayat'),
  EXPORT: t('audit.ekspor'),
};
  const fmt = useFormat();

  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [source, setSource] = useState<'all' | 'company' | 'platform' | 'receipt'>('all');
  const { company } = useDemo();
  const trail = useStore().trail[company.id] ?? [];
  const rows = [...auditEvents, ...trail]
    .reverse()
    .filter((e) => filter === 'ALL' || e.action === filter || (filter === 'LOCK' && e.action === 'UNLOCK'))
    .filter((e) => source === 'all' || (source === 'company' ? !e.platform : source === 'platform' ? e.platform : e.receipt));
  return (
    <>
      <PageHeader title={t('audit.jejak-audit')} description={t('audit.catatan-berurutan-yang-hanya-bisa-ditambah')} />
      <NoDataYet>
        <div className="mb-3">
          <Segmented
            label={t('audit.saring-sumber')}
            value={source}
            onChange={setSource}
            options={[
              { id: 'all', label: t('audit.semua-sumber') },
              { id: 'company', label: t('audit.anggota-perusahaan') },
              { id: 'platform', label: t('audit.dari-platform') },
              { id: 'receipt', label: t('audit.tanda-terima-tampilan') },
            ]}
          />
        </div>
        <div role="group" aria-label={t('audit.saring-tindakan')} className="mb-4 inline-flex flex-wrap rounded-md border bg-card p-0.5">
          {FILTERS.map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn('rounded-[5px] px-3 py-1.5 text-sm text-muted-foreground', filter === f && 'bg-secondary font-medium text-foreground')}>
              {f === 'ALL' ? t('audit.semua') : f === 'LOCK' ? t('audit.kunci-dan-buka') : ACTION_LABEL[f]}
            </button>
          ))}
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">{filter === 'LOCK' ? t('audit.belum-ada-periode-yang-dikunci-atau-dibuka') : t('audit.tidak-ada-catatan-untuk-saringan-ini')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14 pl-5 text-right">{t('audit.no')}</TableHead>
                  <TableHead>{t('audit.waktu')}</TableHead>
                  <TableHead>{t('audit.pelaku')}</TableHead>
                  <TableHead>{t('audit.tindakan')}</TableHead>
                  <TableHead className="pr-5">{t('audit.ringkasan')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((e) => (
                  <TableRow key={e.seq} className="align-top">
                    <TableCell className="num pl-5 text-right text-muted-foreground">{e.seq}</TableCell>
                    <TableCell className="num whitespace-nowrap text-muted-foreground">{fmt.dateTime(e.at)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {actorName(e)}
                      <span className="block text-xs text-muted-foreground">{e.role ? roleLabel(t, e.role) : t('audit.platform')}</span>
                    </TableCell>
                    <TableCell>
                      <Pill tone={e.action === 'POSTING' ? 'accent' : e.action === 'DRAFT' ? 'neutral' : 'muted'}>{ACTION_LABEL[e.action]}</Pill>
                      {e.selfPosted && <Pill tone="warning" className="ml-1.5">{t('audit.disetujui-sendiri')}</Pill>}
                      {e.receipt && <Pill tone="warning" className="mt-1.5 block w-fit">{t('audit.tanda-terima-tampilan')}</Pill>}
                      {e.platform && !e.receipt && <Pill tone="muted" className="mt-1.5 block w-fit">{t('audit.dari-platform')}</Pill>}
                    </TableCell>
                    <TableCell className="pr-5 whitespace-normal">
                      {e.target.startsWith('JE-') ? <Link href={`/journal/${e.target}`} className="num font-medium hover:underline">{e.target}</Link> : <span className="font-medium">{e.target}</span>}
                      <span className="block text-muted-foreground">{uiText(t, e.summary)}</span>
                      {e.reason && <span className="block text-xs text-muted-foreground">{t('audit.alasan')} {uiText(t, e.reason)}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </NoDataYet>
    </>
  );
}
