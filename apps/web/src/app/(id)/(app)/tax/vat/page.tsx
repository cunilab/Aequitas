'use client';

import Link from 'next/link';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { EntryLinesTable } from '@/components/entry-views';
import { NoDataYet, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { entryById, entries, partyById, taxDocuments, type TaxDocument } from '@/lib/demo-data';
import { date, dateTime, num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { basisOf, CalculationBasis } from '@/components/rule-views';
import { taxNav } from '../nav';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const isPosted = (d: TaxDocument) => entryById(d.entryId)?.status === 'posted';
const reversed = (d: TaxDocument) => entries.some((e) => e.reversalOf === d.entryId);
const vatDocs = taxDocuments.filter((d) => d.taxType === 'PPN' && d.invoicePeriod === '2026-12');
const outputDocs = vatDocs.filter((d) => d.kind === 'output_tax_invoice');
const inputDocs = vatDocs.filter((d) => d.kind === 'input_tax_invoice');
const outPosted = outputDocs.filter((d) => isPosted(d) && !reversed(d)).reduce((s, d) => s + d.tax, 0);
const inCredit = inputDocs.filter((d) => isPosted(d) && d.tracks.credit === 'creditable').reduce((s, d) => s + d.tax, 0);
const settlement = entryById('JE-2026-1206')!;

function DocRows({ docs }: { docs: TaxDocument[] }) {
  const t = useTranslations();
  const fmt = useFormat();

  return (
    <>
      {docs.map((d) => {
        const excluded = !isPosted(d) || reversed(d) || (d.kind === 'input_tax_invoice' && d.tracks.credit !== 'creditable');
        return (
          <tr key={d.id} className={cn('border-b last:border-b-0', excluded && 'text-muted-foreground')}>
            <td className="py-2.5 pl-5"><Link href={`/tax/${d.id}`} className="num font-medium text-foreground hover:underline">{d.id}</Link></td>
            <td className="max-w-[24ch] truncate px-3">{partyById(d.partyId)?.name}</td>
            <td className="num px-3">{fmt.date(d.taxPointDate)}</td>
            <td className="num px-3">{d.coretaxNumber ?? '—'}</td>
            <td className="num px-3 text-right">{num(d.dpp)}</td>
            <td className="num px-3 text-right">{num(d.tax)}</td>
            <td className="pr-5">{reversed(d) ? <Pill tone="muted">{t('taxVat.dibatalkan')}</Pill> : !isPosted(d) ? <Pill tone="warning">{t('taxVat.belum-diposting')}</Pill> : excluded ? <Pill tone="warning">{t('taxVat.tertahan')}</Pill> : <Pill tone="accent">{t('taxVat.masuk')}</Pill>}</td>
          </tr>
        );
      })}
    </>
  );
}

export default function VatSummaryPage() {
  const t = useTranslations();
const checks = [
  { label: t('taxVat.faktur-keluaran-belum-terbit'), docs: outputDocs.filter((d) => !d.coretaxNumber), note: 'PPN tetap terutang sejak titik pajak; unggah ke Coretax paling lambat tanggal 20 bulan berikutnya.' },
  { label: t('taxVat.penyerahan-belum-diposting'), docs: outputDocs.filter((d) => !isPosted(d)), note: 'Jurnal masih draf. PPN-nya belum masuk usulan setoran ini.' },
  { label: t('taxVat.tanggal-faktur-lebih-lambat-dari-titik-paj'), docs: vatDocs.filter((d) => d.taxInvoiceDate && d.taxInvoiceDate > d.taxPointDate), note: 'Faktur harus dibuat pada saat penyerahan.' },
  { label: t('taxVat.faktur-ditolak-djp'), docs: vatDocs.filter((d) => d.tracks.djp === 'djp_rejected'), note: '' },
  { label: t('taxVat.ppn-masukan-tertahan'), docs: inputDocs.filter((d) => d.tracks.credit === 'pending'), note: 'Tidak ikut usulan setoran sampai pengkreditan disetujui.' },
];
  const fmt = useFormat();

  const { can, fakeSave } = useDemo();
  return (
    <>
      <PageHeader title={t('taxVat.ringkasan-ppn-masa')} phase={2} description={t('taxVat.bahan-spt-masa-ppn-desember-2026-dari-bari')}
        actions={<CalculationBasis title={t('taxVat.ringkasan-ppn-masa-desember-2026')} items={[basisOf('vat-ordinary', 'DPP dan PPN', 'Titik pajak, masa Desember 2026'), basisOf('vat-rounding', 'Pembulatan'), basisOf('deposit-filing', 'Tenggat setor dan lapor PPN', 'Akhir masa Desember 2026')]} />}
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="space-y-6">
          <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4">
            {[
              [t('taxVat.ppn-keluaran'), rp(outPosted)],
              [t('taxVat.ppn-masukan-dikreditkan'), `−${rp(inCredit)}`],
              [t('taxVat.kurang-bayar'), rp(outPosted - inCredit)],
              [t('taxVat.disetor'), t('taxVat.p0-30-des', { p0: rp(396_000) })],
            ].map(([l, v]) => (
              <div key={l} className="bg-card p-5">
                <dt className="text-sm text-muted-foreground">{l}</dt>
                <dd className="num mt-1 text-lg font-semibold">{v}</dd>
              </div>
            ))}
          </dl>

          <Panel title={t('taxVat.pemeriksaan-sebelum-lapor')} flush>
            <ul className="divide-y">
              {checks.map((c) => (
                <li key={c.label} className="flex gap-3 px-5 py-3.5 text-sm">
                  {c.docs.length ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-medium">{c.label}</span>
                      <span className="num text-muted-foreground">{c.docs.length ? `${c.docs.length} dokumen` : t('taxVat.tidak-ada')}</span>
                    </div>
                    {c.docs.length > 0 && (
                      <p className="text-muted-foreground">
                        {c.docs.map((d, i) => <span key={d.id}>{i > 0 && ', '}<Link href={`/tax/${d.id}`} className="num text-primary hover:underline">{d.id}</Link> ({rp(d.tax)})</span>)}. {c.note}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Panel>

          {([t('taxVat.faktur-keluaran'), t('taxVat.faktur-masukan')] as const).map((title) => (
            <Panel key={title} title={title} flush>
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2.5 pl-5 font-medium">{t('taxVat.dokumen')}</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">{title === t('taxVat.faktur-keluaran') ? t('taxVat.pembeli') : t('taxVat.penjual')}</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">{t('taxVat.titik-pajak')}</th>
                      <th scope="col" className="px-3 py-2.5 font-medium">{t('taxVat.nomor-coretax')}</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('taxVat.dpp-rp')}</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('taxVat.ppn-rp')}</th>
                      <th scope="col" className="py-2.5 pr-5 font-medium">{t('taxVat.dalam-setoran')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <DocRows docs={title === 'Faktur keluaran' ? outputDocs : inputDocs} />
                  </tbody>
                </table>
              </div>
            </Panel>
          ))}

          <Panel
            title={t('taxVat.usulan-setoran-ppn')}
            description={t('taxVat.disusun-dan-diposting-penutup-buku-p0-di', { p0: settlement.id, p1: fmt.dateTime(settlement.postedAt!) })}
            action={
              <ConfirmAction
                allowed={can('lock').ok ? { ok: false, reason: 'Setoran Desember sudah diposting. Penyerahan baru (FK-2026-0002) perlu usulan tambahan setelah jurnalnya diposting.' } : can('lock')}
                label={t('taxVat.posting-usulan-setoran')}
                title={t('taxVat.posting-usulan-setoran-ppn')}
                description={t('taxVat.saldo-ppn-keluaran-dan-ppn-masukan-masa-in')}
                confirmLabel={t('taxVat.posting-setoran')}
                onConfirm={() => fakeSave('/tax/vat', t('taxVat.usulan-setoran-akan-diposting'))}
              />
            }
            flush
          >
            <EntryLinesTable entry={settlement} />
          </Panel>
        </div>
      </NoDataYet>
    </>
  );
}
