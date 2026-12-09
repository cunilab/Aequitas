'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertCircle, FileUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { GuardedButton, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { csvPreview } from '@/lib/demo-data';
import { num } from '@/lib/format';
import { bankNav } from '../nav';
import { useTranslations } from 'next-intl';

export default function CsvUploadPage() {
  const t = useTranslations();

  const { can, fakeSave } = useDemo();
  const [file, setFile] = useState<string | null>(null);
  const errors = csvPreview.rows.filter((r) => r.state === 'error');

  return (
    <>
      <PageHeader title={t('bankUpload.bank')} description={t('bankUpload.unggah-mutasi-rekening-dalam-format-csv-ba')} />
      <SubNav items={bankNav} />
      <div className="space-y-6">
        <Panel title={t('bankUpload.1-pilih-file')}>
          <label
            htmlFor="csv"
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-background px-6 py-10 text-center hover:border-primary focus-within:border-primary"
          >
            <FileUp className="size-6 text-muted-foreground" aria-hidden />
            <span className="text-sm font-medium">{file ?? t('bankUpload.pilih-file-csv-mutasi-rekening')}</span>
            <span className="text-xs text-muted-foreground">{t('bankUpload.kolom-tanggal-dd-mm-yyyy-uraian-jumlah-mak')}</span>
            <input id="csv" type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => setFile(e.target.files?.[0]?.name ?? null)} />
          </label>
          {!file && (
            <Button variant="link" className="mt-3 h-auto px-0" onClick={() => setFile(csvPreview.fileName)}>
              {t('bankUpload.gunakan-contoh')} {csvPreview.fileName}
            </Button>
          )}
        </Panel>

        {file && (
          <>
            <Panel title={t('bankUpload.2-tinjau-baris')} description={t('bankUpload.p0-baris-terbaca-dari-p1-pencocokan-hany', { p0: csvPreview.rows.length, p1: file })} flush>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">{t('bankUpload.baris')}</TableHead>
                    <TableHead>{t('bankUpload.tanggal')}</TableHead>
                    <TableHead>{t('bankUpload.uraian')}</TableHead>
                    <TableHead className="text-right">{t('bankUpload.jumlah-rp')}</TableHead>
                    <TableHead className="pr-5">{t('bankUpload.usulan')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {csvPreview.rows.map((r) => (
                    <TableRow key={r.row} className={r.state === 'error' ? 'bg-danger-soft/60' : ''}>
                      <TableCell className="num pl-5 text-muted-foreground">{r.row}</TableCell>
                      <TableCell className="num">{r.date}</TableCell>
                      <TableCell className="max-w-[28ch]">
                        <span className="block truncate">{r.description}</span>
                        {r.state === 'error' && <span className="mt-0.5 block text-xs text-destructive">{r.error}</span>}
                      </TableCell>
                      <TableCell className="num text-right">{num(r.amount)}</TableCell>
                      <TableCell className="pr-5">
                        {r.state === 'matched' && <span className="flex flex-wrap items-center gap-2"><Pill tone="accent">{t('bankUpload.cocok')}</Pill><Link href={`/journal/${r.suggestion}`} className="num text-sm text-primary hover:underline">{r.suggestion}</Link></span>}
                        {r.state === 'draft' && <span className="flex flex-wrap items-center gap-2"><Pill tone="warning">{t('bankUpload.hanya-draf')}</Pill><Link href={`/journal/${r.suggestion}`} className="num text-sm text-primary hover:underline">{r.suggestion}</Link></span>}
                        {r.state === 'error' && <Pill tone="danger">{t('bankUpload.tidak-terbaca')}</Pill>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Panel>

            {errors.length > 0 && (
              <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-danger-soft px-4 py-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {errors.length} {t('bankUpload.baris-tidak-terbaca-dan-akan-dilewati-bari')} </p>
            )}

            <div className="flex flex-wrap items-start gap-3">
              <GuardedButton allowed={can('draft')} onClick={() => fakeSave('/bank', t('bankRecord.baris-akan-masuk-kertas-kerja-rekonsiliasi'))}>
                {t('bankUpload.simpan-ke-kertas-kerja')} </GuardedButton>
              <Button variant="ghost" className="h-9" onClick={() => setFile(null)}>{t('bankUpload.ganti-file')}</Button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
