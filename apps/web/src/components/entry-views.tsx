'use client';

import Link from 'next/link';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { buttonVariants } from '@/components/ui/button';
import { accountByCode, actorById, entryTotal, partyById, type JournalEntry } from '@/lib/demo-data';
import { date, dateTime, num } from '@/lib/format';
import { EntryStatus, Facts } from './kit';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

export function EntryLinesTable({ entry }: { entry: JournalEntry }) {
  const t = useTranslations();

  const total = entryTotal(entry);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-5">{t('entryViews.akun')}</TableHead>
          <TableHead className="hidden sm:table-cell">{t('entryViews.pihak')}</TableHead>
          <TableHead className="text-right">{t('entryViews.debit-rp')}</TableHead>
          <TableHead className="pr-5 text-right">{t('entryViews.kredit-rp')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entry.lines.map((l, i) => {
          const a = accountByCode(l.account);
          return (
            <TableRow key={i}>
              <TableCell className={l.credit ? 'pl-10' : 'pl-5'}>
                <span className="num mr-2 text-muted-foreground">{a.code}</span>
                {a.name}
              </TableCell>
              <TableCell className="hidden text-muted-foreground sm:table-cell">{partyById(l.partyId)?.name ?? ''}</TableCell>
              <TableCell className="num text-right">{l.debit ? num(l.debit) : ''}</TableCell>
              <TableCell className="num pr-5 text-right">{l.credit ? num(l.credit) : ''}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell className="pl-5 font-medium">{t('entryViews.jumlah')}</TableCell>
          <TableCell className="hidden sm:table-cell" />
          <TableCell className="num text-right font-semibold">{num(total)}</TableCell>
          <TableCell className="num pr-5 text-right font-semibold">{num(total)}</TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}

/** Slide-over inspection drawer, opened from ledger rows and the approval queue. */
export function EntrySheet({ entry, onClose }: { entry: JournalEntry | null; onClose: () => void }) {
  const t = useTranslations();
  const fmt = useFormat();

  const party = partyById(entry?.partyId);
  return (
    <Sheet open={!!entry} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl data-[side=right]:sm:max-w-xl">
        {entry && (
          <>
            <SheetHeader className="border-b px-5 pt-5 pb-4">
              <div className="flex items-center gap-2">
                <SheetTitle className="num text-base">{entry.id}</SheetTitle>
                <EntryStatus status={entry.status} />
              </div>
              <SheetDescription>{entry.memo}</SheetDescription>
            </SheetHeader>
            <div className="space-y-6 px-5 py-5">
              <Facts
                className="lg:grid-cols-2"
                items={[
                  { label: t('bank.tanggal'), value: <span className="num">{fmt.date(entry.date)}</span> },
                  { label: t('entryViews.pihak'), value: party?.name ?? 'Tanpa pihak' },
                  { label: 'NPWP', value: <span className="num">{party?.npwp ?? '—'}</span> },
                  { label: 'NITKU', value: <span className="num">{party?.nitku ?? '—'}</span> },
                  { label: t('entryViews.disusun'), value: <>{actorById(entry.draftedBy).name}<br /><span className="num text-muted-foreground">{fmt.dateTime(entry.draftedAt)}</span></> },
                  {
                    label: t('docViews.diposting'),
                    value: entry.postedBy ? <>{actorById(entry.postedBy).name}<br /><span className="num text-muted-foreground">{fmt.dateTime(entry.postedAt!)}</span></> : t('periodClose.belum'),
                  },
                ]}
              />
            </div>
            <div className="border-y">
              <EntryLinesTable entry={entry} />
            </div>
            <div className="flex gap-2 px-5 py-5">
              <Link href={`/journal/${entry.id}`} className={buttonVariants({ className: 'h-9 px-3.5' })} onClick={onClose}>
                {t('entryViews.buka-detail-entri')} </Link>
              {entry.taxDocId && (
                <Link href={`/tax/${entry.taxDocId}`} className={buttonVariants({ variant: 'outline', className: 'h-9 px-3.5' })} onClick={onClose}>
                  {t('entryViews.dokumen-pajak')} {entry.taxDocId}
                </Link>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
