'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, PageHeader, Panel, PhaseBadge } from '@/components/kit';
import { accounts } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

const accountOptions = accounts.map((a) => ({ value: a.code, label: `${a.code} ${a.name}${a.active ? '' : ' (nonaktif)'}`, disabled: !a.active }));

const parse = (s: string) => Number(s.replace(/\D/g, '')) || 0;

interface Line { account: string | null; debit: number; credit: number }

function AmountInput({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <Input
      inputMode="numeric"
      aria-label={label}
      value={value ? num(value) : ''}
      onChange={(e) => onChange(parse(e.target.value))}
      placeholder="0"
      className="num h-9 bg-card text-right"
    />
  );
}

function ManualForm() {
  const t = useTranslations();

  const { can, fakeSave, periodLocked } = useDemo();
  const [lines, setLines] = useState<Line[]>([
    { account: '5-1030', debit: 50_000, credit: 0 },
    { account: '1-1010', debit: 0, credit: 50_000 },
  ]);
  const [tried, setTried] = useState(false);
  const debit = lines.reduce((s, l) => s + l.debit, 0);
  const credit = lines.reduce((s, l) => s + l.credit, 0);
  const problem =
    lines.some((l) => !l.account) ? 'Pilih akun untuk setiap baris.'
    : lines.some((l) => (l.debit > 0) === (l.credit > 0)) ? t('journalNew.setiap-baris-harus-berisi-debit-atau-kredi')
    : debit !== credit ? t('journalNew.debit-dan-kredit-belum-seimbang-selisih', { p0: rp(Math.abs(debit - credit)) })
    : null;
  const set = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setTried(true);
    if (!problem) fakeSave('/journal', t('journalNew.draf-akan-menunggu-posting-oleh-peninjau'));
  };

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <p className="text-sm text-muted-foreground">
        {t('journalNew.penjualan-pembelian-dan-pembayaran-tidak-d')} <Link href="/sales/new" className="text-primary hover:underline">{t('journalNew.penjualan')}</Link>, <Link href="/purchases/new" className="text-primary hover:underline">{t('journalNew.pembelian')}</Link> {t('journalNew.atau')} <Link href="/payments" className="text-primary hover:underline">{t('journalNew.pembayaran')}</Link> {t('journalNew.agar-dokumen-dan-jurnalnya-terhubung')} </p>
      <Panel title={t('journalNew.informasi-entri')}>
        <div className="grid gap-5 sm:grid-cols-[180px_1fr]">
          <Field label={t('journalNew.tanggal')} htmlFor="date" hint={periodLocked ? t('journalNew.periode-terkunci-draf-tetap-bisa-disimpan-') : t('journalNew.periode-desember-2026-terbuka')}>
            <Input id="date" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" />
          </Field>
          <Field label={t('journalNew.keterangan')} htmlFor="memo">
            <Textarea id="memo" defaultValue="Biaya administrasi bank Desember" rows={2} className="bg-card" />
          </Field>
        </div>
      </Panel>

      <Panel title={t('journalNew.baris-jurnal')} description={t('journalNew.minimal-dua-baris-setiap-baris-berisi-debi')} flush>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">{t('journalNew.akun')}</th>
                <th scope="col" className="w-44 px-2 py-2.5 text-right font-medium">{t('journalNew.debit-rp')}</th>
                <th scope="col" className="w-44 px-2 py-2.5 text-right font-medium">{t('journalNew.kredit-rp')}</th>
                <th scope="col" className="w-14 pr-5"><span className="sr-only">{t('journalNew.buang')}</span></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="border-b last:border-b-0">
                  <td className="py-2 pl-5">
                    <Choice aria-label={t('journalNew.akun-baris-p0', { p0: i + 1 })} value={l.account} onChange={(v) => set(i, { account: v })} options={accountOptions} placeholder={t('journalNew.pilih-akun')} />
                  </td>
                  <td className="px-2 py-2"><AmountInput label={t('journalNew.debit-baris-p0', { p0: i + 1 })} value={l.debit} onChange={(n) => set(i, { debit: n })} /></td>
                  <td className="px-2 py-2"><AmountInput label={t('journalNew.kredit-baris-p0', { p0: i + 1 })} value={l.credit} onChange={(n) => set(i, { credit: n })} /></td>
                  <td className="py-2 pr-5 text-right">
                    <Button type="button" variant="ghost" size="icon" disabled={lines.length <= 2} onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label={t('journalNew.buang-baris-p0-belum-disimpan', { p0: i + 1 })}>
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/50">
                <td className="py-3 pl-5">
                  <Button type="button" variant="outline" className="h-8" onClick={() => setLines([...lines, { account: null, debit: 0, credit: 0 }])}>
                    <Plus /> {t('journalNew.tambah-baris')} </Button>
                </td>
                <td className="num px-2 py-3 pr-[18px] text-right font-semibold">{num(debit)}</td>
                <td className="num px-2 py-3 pr-[18px] text-right font-semibold">{num(credit)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <div
          role="status"
          className={cn(
            'flex items-center gap-2 border-t px-5 py-3 text-sm',
            !problem ? 'bg-accent text-accent-foreground' : tried ? 'bg-danger-soft text-destructive' : 'text-muted-foreground',
          )}
        >
          {problem ? <AlertCircle className="size-4" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
          {problem ?? t('journalNew.seimbang-debit-p0-kredit-p1', { p0: rp(debit), p1: rp(credit) })}
        </div>
      </Panel>

      <div className="flex flex-wrap items-start gap-3">
        <GuardedButton type="submit" allowed={can('draft')}>{t('journalNew.simpan-draf')}</GuardedButton>
        <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>{t('journalNew.batal')}</Button>
      </div>
    </form>
  );
}

function PayrollForm() {
  const t = useTranslations();

  const { can, fakeSave } = useDemo();
  const [gross, setGross] = useState(5_000_000);
  const [pph, setPph] = useState(200_000);
  const [withholdingSlip, setWithholdingSlip] = useState('');
  const [tried, setTried] = useState(false);
  const problem = !/^\w{8,}$/.test(withholdingSlip) ? t('journalNew.isi-nomor-e-bupot-21-dari-coretax') : pph > gross ? t('journalNew.pph-21-tidak-boleh-melebihi-gaji-bruto') : null;

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!problem) fakeSave('/journal', t('journalNew.draf-jurnal-gaji-akan-menunggu-posting'));
      }}
    >
      <Panel title={t('journalNew.gaji-dan-pph-21')} description={t('journalNew.pph-21-diambil-dari-e-bupot-yang-sudah-dib')}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('journalNew.tanggal-pembayaran-gaji')} htmlFor="payroll-date"><Input id="payroll-date" type="date" defaultValue="2026-12-25" className="num h-9 bg-card" /></Field>
          <Field label={t('journalNew.nomor-e-bupot-21')} htmlFor="withholding-slip-pph21">
            <Input id="withholding-slip-pph21" value={withholdingSlip} onChange={(e) => setWithholdingSlip(e.target.value)} placeholder="2612A0000031" aria-invalid={tried && problem?.includes('e-Bupot') ? true : undefined} className="num h-9 bg-card" />
          </Field>
          <Field label={t('journalNew.gaji-bruto-rp')} htmlFor="gross"><AmountInput label={t('journalNew.gaji-bruto')} value={gross} onChange={setGross} /></Field>
          <Field label={t('journalNew.pph-21-sesuai-e-bupot-rp')} htmlFor="pph21"><AmountInput label={t('journalNew.pph-21')} value={pph} onChange={setPph} /></Field>
        </div>
        {tried && problem && <p className="mt-4 flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{problem}</p>}
      </Panel>
      <Panel title={t('journalNew.jurnal-yang-akan-dibuat')} flush>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2.5 pl-5 font-medium">{t('journalNew.akun')}</th>
              <th scope="col" className="w-44 px-3 py-2.5 text-right font-medium">{t('journalNew.debit-rp')}</th>
              <th scope="col" className="w-44 py-2.5 pr-5 text-right font-medium">{t('journalNew.kredit-rp')}</th>
            </tr>
          </thead>
          <tbody className="[&_td]:py-2.5">
            <tr className="border-b"><td className="pl-5"><span className="num mr-2 text-muted-foreground">5-1020</span>{t('journalNew.beban-gaji')}</td><td className="num px-3 text-right">{num(gross)}</td><td className="pr-5" /></tr>
            <tr className="border-b"><td className="pl-10"><span className="num mr-2 text-muted-foreground">2-1030</span>{t('journalNew.utang-pph-21')}</td><td /><td className="num pr-5 text-right">{num(pph)}</td></tr>
            <tr><td className="pl-10"><span className="num mr-2 text-muted-foreground">1-1010</span>{t('journalNew.kas-gaji-bersih')}</td><td /><td className="num pr-5 text-right">{num(Math.max(gross - pph, 0))}</td></tr>
          </tbody>
        </table>
        <p className="border-t px-5 py-3 text-xs text-muted-foreground">{t('journalNew.gaji-bersih')} {rp(Math.max(gross - pph, 0))} {t('journalNew.pph-21-2')} {rp(pph)} {t('journalNew.gaji-bruto-2')} {rp(gross)}.</p>
      </Panel>
      <div className="flex flex-wrap items-start gap-3">
        <GuardedButton type="submit" allowed={can('draft')}>{t('journalNew.simpan-draf')}</GuardedButton>
        <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>{t('journalNew.batal')}</Button>
      </div>
    </form>
  );
}

export default function NewEntryPage() {
  const t = useTranslations();

  return (
    <>
      <PageHeader title={t('journalNew.buat-jurnal')} description={t('journalNew.draf-baru-tersimpan-tanpa-memengaruhi-buku')} back={{ href: '/journal', label: t('appShell.navJournal') }} />
      <Tabs defaultValue="manual" className="gap-5">
        <TabsList className="h-9">
          <TabsTrigger value="manual" className="px-3">{t('journalNew.jurnal-umum')}</TabsTrigger>
          <TabsTrigger value="gaji" className="px-3">{t('journalNew.gaji-pph-21')} <PhaseBadge phase={2} /></TabsTrigger>
        </TabsList>
        <TabsContent value="manual" className="min-w-0"><ManualForm /></TabsContent>
        <TabsContent value="gaji" className="min-w-0"><PayrollForm /></TabsContent>
      </Tabs>
    </>
  );
}
