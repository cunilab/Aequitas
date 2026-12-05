'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { Facts, Field, GuardedButton, PageHeader, Panel } from '@/components/kit';
import { actorById, companies, partyById, simpleHistory, taxDocById } from '@/lib/demo-data';
import { date, dateTime, period, rp } from '@/lib/format';
import { basisOf, CalculationBasis, localBasis, LocalRuleBadge } from '@/components/rule-views';
import { useStore } from '@/lib/demo-store';
import { localRule, localRuleUsed } from '@/lib/tax-rules';
import { CreditBadge, DjpBadge, KIND_LABEL, ReportBadge, ReviewBadge } from '../tracks';

const TRACK_LABEL = { review: 'Tinjauan', djp: 'Coretax', credit: 'Kredit', report: 'Pelaporan' } as const;

const EVENT_OPTIONS = [
  { value: 'submitted', label: 'Coretax: diunggah' },
  { value: 'djp_approved', label: 'Coretax: disetujui DJP' },
  { value: 'djp_rejected', label: 'Coretax: ditolak DJP' },
  { value: 'reported', label: 'Pelaporan: dilaporkan di SPT Masa' },
];

function xmlFor(id: string) {
  const d = taxDocById(id)!;
  const p = partyById(d.partyId)!;
  const seller = companies[0];
  return `<?xml version="1.0" encoding="utf-8"?>
<TaxInvoiceBulk>
  <TIN>${seller.npwp.replace(/\s/g, '')}</TIN>
  <ListOfTaxInvoice>
    <TaxInvoice>
      <TaxInvoiceDate>${d.taxPointDate}</TaxInvoiceDate>
      <TaxInvoiceOpt>Normal</TaxInvoiceOpt>
      <TrxCode>04</TrxCode>
      <BuyerTin>${p.npwp.replace(/\s/g, '')}</BuyerTin>
      <BuyerIdtku>${p.nitku}</BuyerIdtku>
      <BuyerName>${p.name}</BuyerName>
      <ListOfGoodService>
        <GoodService>
          <Opt>A</Opt>
          <TaxBase>${d.sellingPrice}</TaxBase>
          <OtherTaxBase>${d.dpp}</OtherTaxBase>
          <VATRate>12</VATRate>
          <VAT>${d.tax}</VAT>
        </GoodService>
      </ListOfGoodService>
    </TaxInvoice>
  </ListOfTaxInvoice>
</TaxInvoiceBulk>`;
}

export function TaxDetail({ id }: { id: string }) {
  const { can, fakeSave } = useDemo();
  const doc = taxDocById(id)!;
  const party = partyById(doc.partyId)!;
  const [event, setEvent] = useState<string | null>('djp_approved');
  const isOutputTaxInvoice = doc.kind === 'output_tax_invoice';
  const localState = useStore().localRule;
  // Demo: only BP-2026-0001's deposit deadline falls on the date the company emergency rule covers.
  const usesLocal = doc.id === 'BP-2026-0001' && localRuleUsed(localState);
  const basis =
    doc.taxType === 'PPN'
      ? [basisOf('vat-ordinary', 'DPP dan PPN', `Titik pajak ${date(doc.taxPointDate)}`), basisOf('vat-rounding', 'Pembulatan'), ...(doc.kind === 'input_tax_invoice' ? [basisOf('input-vat-credit', 'Batas pengkreditan', `Masa faktur ${period(doc.invoicePeriod)}`)] : [basisOf('faktur-deadlines', 'Batas unggah faktur', 'Tanggal pembuatan faktur')])]
      : [basisOf(doc.taxType === 'PPh 23' ? 'pph23' : 'pph21-ter', doc.taxType, `Saat terutang ${date(doc.taxPointDate)}`), basisOf('deposit-filing', 'Tenggat setor dan lapor', `Masa ${period(doc.invoicePeriod)}`), ...(usesLocal ? [localBasis(localState)] : [])];

  return (
    <>
      <PageHeader
        back={{ href: '/tax', label: 'Pajak' }}
        title={doc.id}
        description={`${KIND_LABEL[doc.kind]} ${doc.taxType}, ${party.name}`}
        actions={
          <>
          <CalculationBasis title={`${doc.id}, ${KIND_LABEL[doc.kind]} ${doc.taxType}`} items={basis} />
          <HistoryButton
            record={`Dokumen pajak ${doc.id}`}
            versions={simpleHistory(
              `tax:${doc.id}`,
              { 'Status terakhir': doc.events[0].label, Catatan: doc.events[0].note ?? '—', DPP: rp(doc.dpp), Pajak: rp(doc.tax) },
              { at: doc.events[0].at, by: actorById(doc.events[0].by).name, action: doc.events[0].label },
              doc.events.slice(1).map((e) => ({ at: e.at, by: actorById(e.by).name, action: e.label, set: { 'Status terakhir': e.label, Catatan: e.note ?? '—' } })),
            )}
            restore={{ ok: false, reason: 'Peristiwa dokumen pajak hanya bisa ditambah; gunakan pembalikan atau penggantian.' }}
            onRestore={(m) => fakeSave(undefined, m)}
          />
          </>
        }
      />

      {usesLocal && (
        <p className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <LocalRuleBadge /> Tenggat setornya dihitung dengan <Link href="/settings/tax/local-rules" className="text-primary hover:underline">{localRule.id}</Link>.
        </p>
      )}

      {doc.flag && (
        <p className="mb-6 flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{doc.flag} Ini catatan kelengkapan dokumen; jurnal tidak ditahan.</span>
        </p>
      )}

      <section aria-label="Status per jalur" className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
        {[
          ['Tinjauan internal', <ReviewBadge key="r" doc={doc} />, 'Data kita sudah diperiksa. Bukan persetujuan DJP.'],
          ['Coretax (DJP)', <DjpBadge key="d" doc={doc} />, doc.coretaxNumber ? `Nomor ${doc.coretaxNumber}` : 'Nomor faktur belum ada'],
          ['Pengkreditan', <CreditBadge key="c" doc={doc} />, doc.kind === 'input_tax_invoice' ? `Batas kredit ${period('2027-03')}` : 'Hanya untuk faktur masukan'],
          ['Pelaporan', <ReportBadge key="p" doc={doc} />, doc.tracks.reportedPeriod ? 'SPT Masa sudah dilaporkan' : 'Belum masuk SPT Masa'],
        ].map(([label, badge, note], i) => (
          <div key={i} className="bg-card p-5">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="mt-2">{badge}</div>
            <div className="mt-2 text-xs text-muted-foreground">{note}</div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <Panel title="Data dokumen">
            <Facts
              items={[
                { label: 'Pihak', value: party.name },
                { label: 'NPWP', value: <span className="num">{party.npwp}</span> },
                { label: 'NITKU', value: <span className="num">{party.nitku}</span> },
                { label: 'Titik pajak', value: <span className="num">{date(doc.taxPointDate)}</span> },
                { label: 'Tanggal faktur', value: doc.taxInvoiceDate ? <span className="num">{date(doc.taxInvoiceDate)}</span> : 'Belum ada' },
                { label: 'Masa faktur', value: period(doc.invoicePeriod) },
                { label: doc.taxType === 'PPN' ? 'Harga jual' : 'Penghasilan bruto', value: <span className="num">{rp(doc.sellingPrice)}</span> },
                { label: doc.taxType === 'PPN' ? 'DPP (11/12)' : 'Dasar pemotongan', value: <span className="num">{rp(doc.dpp)}</span> },
                { label: doc.taxType, value: <span className="num font-semibold">{rp(doc.tax)}</span> },
                { label: 'Jurnal terkait', value: <Link href={`/journal/${doc.entryId}`} className="num text-primary hover:underline">{doc.entryId}</Link> },
              ]}
            />
          </Panel>

          {isOutputTaxInvoice && (
            <Panel
              title="Pratinjau XML Coretax"
              description="Untuk diunggah manual ke Coretax. Ekspor tidak sama dengan pengunggahan atau persetujuan."
              action={
                <Button variant="outline" className="h-8" onClick={() => { void navigator.clipboard?.writeText(xmlFor(doc.id)); fakeSave(undefined, 'XML disalin ke papan klip.'); }}>
                  <Copy /> Salin XML
                </Button>
              }
              flush
            >
              <pre className="overflow-x-auto bg-muted/50 px-5 py-4 font-mono text-xs leading-relaxed" tabIndex={0} aria-label="Isi XML">{xmlFor(doc.id)}</pre>
            </Panel>
          )}

          <Panel title="Riwayat status" description="Setiap langkah ditambahkan sebagai catatan baru; data dokumen tidak pernah diubah.">
            <ol className="relative space-y-5 border-l pl-5">
              {doc.events.map((e, i) => (
                <li key={i} className="relative">
                  <span className="absolute top-1.5 -left-[24.5px] size-2 rounded-full bg-primary ring-4 ring-card" aria-hidden />
                  <div className="text-sm">
                    <span className="font-medium">{e.label}</span>
                    <span className="text-muted-foreground"> di jalur {TRACK_LABEL[e.track]}, oleh {actorById(e.by).name}</span>
                  </div>
                  <div className="num text-xs text-muted-foreground">{dateTime(e.at)}</div>
                  {e.note && <p className="mt-1 text-sm text-muted-foreground">{e.note}</p>}
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <aside>
          <Panel title="Catat status dari Coretax">
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                fakeSave(`/tax/${doc.id}`, 'Status akan ditambahkan ke riwayat dokumen.');
              }}
            >
              <Field label="Status baru" htmlFor="status">
                <Choice id="status" value={event} onChange={setEvent} options={EVENT_OPTIONS} />
              </Field>
              <Field label="Nomor faktur dari Coretax" htmlFor="number" hint="Salin dari Coretax. Aequitas tidak membuat nomor faktur.">
                <Input id="number" placeholder="04002600000000" className="num h-9 bg-card" />
              </Field>
              <Field label="Tanggal di Coretax" htmlFor="djp-date">
                <Input id="djp-date" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" />
              </Field>
              <GuardedButton type="submit" allowed={can('tax')}>Catat status</GuardedButton>
            </form>
          </Panel>
        </aside>
      </div>
    </>
  );
}
