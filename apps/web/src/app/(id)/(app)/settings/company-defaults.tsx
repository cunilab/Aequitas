'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { Field, GuardedButton, Panel, Pill } from '@/components/kit';
import { DEMO_NOW, invoices } from '@/lib/demo-data';
import { date, dateTime, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { addDays } from '@/lib/tax-rules';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

type Values = Record<string, string>;
interface Dated { from: string; values: Values; by: string; at: string; reason: string }
interface FieldDef { key: string; label: string; type?: 'number'; unit?: string }

const TODAY = DEMO_NOW.slice(0, 10);
/** One dated company default: current value, scheduled versions, history, and "Buat versi". */
function DatedDefault({ title, description, basis, fields, seed, check }: {
  title: string;
  description: string;
  basis: string;
  fields: FieldDef[];
  seed: Dated[];
  check?: (v: Values, from: string) => { preview: ReactNode; problem?: string };
}) {
  const t = useTranslations();
const show = (f: FieldDef, v: string) => (f.unit === 'Rp' ? rp(Number(v)) : f.unit ? `${v} ${f.unit}` : v);
  const fmt = useFormat();

  const { can, fakeSave, actorName } = useDemo();
  const [versions, setVersions] = useState(seed);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ from: string; values: Values; reason: string }>({ from: '', values: {}, reason: '' });
  const [tried, setTried] = useState(false);
  const sorted = [...versions].sort((a, b) => a.from.localeCompare(b.from));
  const current = [...sorted].reverse().find((v) => v.from <= TODAY)!;
  const summary = (v: Values) => fields.map((f) => `${f.label} ${show(f, v[f.key])}`).join(', ');
  const checked = check?.(form.values, form.from);
  const problem = !/^\d{4}-\d{2}-\d{2}$/.test(form.from)
    ? t('settingsCompanyDefaults.enterTheEffectiveDate')
    : form.from < TODAY
      ? t('settingsCompanyDefaults.theEffectiveDateCannotBefore')
      : versions.some((v) => v.from === form.from)
        ? t('settingsCompanyDefaults.aVersionAlreadyUsesDate')
        : fields.some((f) => !form.values[f.key]?.trim() || (f.type === 'number' && !/^\d+$/.test(form.values[f.key])))
          ? 'Lengkapi semua isian; angka berupa bilangan bulat.'
          : checked?.problem ?? (form.reason.trim().length < 5 ? t('confirm.writeReasonLeast5Characters') : null);

  return (
    <Panel
      title={title}
      description={description}
      action={
        <div className="flex flex-wrap items-start gap-2">
          <HistoryButton
            record={title}
            versions={sorted.map((v, i) => ({ v: i + 1, at: v.at, actor: v.by, action: i === 0 ? 'Dibuat' : 'Versi baru', reason: v.reason, values: { [t('settingsCompanyDefaults.effectiveFrom')]: fmt.date(v.from), ...Object.fromEntries(fields.map((f) => [f.label, show(f, v.values[f.key])])) } }))}
            restore={{ ok: false, reason: t('settingsCompanyDefaults.datedValuesNotRestoredCreate') }}
            onRestore={(m) => fakeSave(undefined, m)}
          />
          <GuardedButton variant="outline" allowed={can('settings')} onClick={() => { setTried(false); setForm({ from: addDays(TODAY, 1), values: { ...sorted[sorted.length - 1].values }, reason: '' }); setOpen(true); }}>{t('settingsCompanyDefaults.newVersion')}</GuardedButton>
        </div>
      }
      flush
    >
      <div className="border-b px-5 py-4 text-sm">
        <p><span className="font-medium">{summary(current.values)}</span></p>
        <p className="text-muted-foreground">{t('settingsCompanyDefaults.effectiveFrom')} <span className="num">{fmt.date(current.from)}</span>. {basis}</p>
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[600px] text-sm" aria-label={t('settingsCompanyDefaults.versionHistoryOfTitle', { title })}>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pl-5 font-medium">{t('settingsCompanyDefaults.effectiveFrom')}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t('settingsCompanyDefaults.until')}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t('settingsCompanyDefaults.value')}</th>
              <th scope="col" className="py-2 pr-5 font-medium">{t('settingsCompanyDefaults.recorded')}</th>
            </tr>
          </thead>
          <tbody>
            {[...sorted].reverse().map((v, i, list) => {
              const next = list[i - 1];
              const isCurrent = v === current;
              return (
                <tr key={v.from} className={cn('border-b align-top last:border-b-0', !isCurrent && v.from <= TODAY && 'text-muted-foreground')}>
                  <td className="num py-2.5 pl-5 whitespace-nowrap">
                    {fmt.date(v.from)}
                    {isCurrent && <Pill tone="accent" className="ml-2">{t('settingsCompanyDefaults.inEffect')}</Pill>}
                    {v.from > TODAY && <Pill tone="muted" className="ml-2 border-dashed">{t('settingsCompanyDefaults.scheduled')}</Pill>}
                  </td>
                  <td className="num px-3 py-2.5 whitespace-nowrap">{next ? fmt.date(addDays(next.from, -1)) : t('settingsCompanyDefaults.noEnd')}</td>
                  <td className="px-3 py-2.5">{summary(v.values)}{v.reason && <span className="block text-xs text-muted-foreground">{t('settingsCompanyDefaults.reason')} {v.reason}</span>}</td>
                  <td className="py-2.5 pr-5 text-xs text-muted-foreground">{v.by}, <span className="num">{fmt.dateTime(v.at)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settingsCompanyDefaults.newVersion')} {title.toLowerCase()}</DialogTitle>
            <DialogDescription>{t('settingsCompanyDefaults.aNewVersionTakesEffect')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label={t('settingsCompanyDefaults.effectiveFrom')} htmlFor={`${title}-from`}><Input id={`${title}-from`} type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="num h-9 w-48 bg-card" /></Field>
            {fields.map((f) => (
              <Field key={f.key} label={f.unit ? `${f.label} (${f.unit})` : f.label} htmlFor={`${title}-${f.key}`}>
                <Input id={`${title}-${f.key}`} inputMode={f.type === 'number' ? 'numeric' : undefined} value={form.values[f.key] ?? ''} onChange={(e) => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })} className={cn('h-9 bg-card', f.type === 'number' && 'num w-40')} />
              </Field>
            ))}
            {checked?.preview}
            <Field label={t('settingsCompanyDefaults.reasonRecordedAuditTrail')} htmlFor={`${title}-reason`}><Textarea id={`${title}-reason`} rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="bg-card" /></Field>
            {tried && problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t('settingsCompanyDefaults.cancel')}</Button>
            <Button
              onClick={() => {
                setTried(true);
                if (problem) return;
                setVersions([...versions, { from: form.from, values: form.values, by: actorName, at: DEMO_NOW, reason: form.reason.trim() }]);
                setOpen(false);
                fakeSave(undefined, t('settingsCompanyDefaults.aNewVersionSettingnameScheduled', { settingName: title.toLowerCase(), effectiveDate: fmt.date(form.from) }));
              }}
            >
              {t('settingsCompanyDefaults.saveVersion')} </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

const ISSUED = new Set(invoices.filter((i) => i.kind === 'sales').map((i) => i.id));

/** First three numbers the new format would allocate from its start date, checked against issued identifiers. */
export function numberingPreview(v: Values, from: string) {
  const t = useTranslations();
  const year = (from || TODAY).slice(0, 4);
  const pad = Number(v.padding) || 0;
  const start = Number(v.start) || 1;
  const nums = [0, 1, 2].map((k) => [v.prefix, v.year === 'Ya' ? year : null, String(start + k).padStart(pad, '0')].filter(Boolean).join('-'));
  const clash = nums.filter((n) => ISSUED.has(n));
  return {
    problem: clash.length ? t('settingsCompanyDefaults.clashesNumberAlreadyIssuedNumbers', { numbers: clash.join(', ') }) : !['Ya', 'Tidak'].includes(v.year) ? t('settingsCompanyDefaults.includeYearEnterYaTidak') : undefined,
    preview: (
      <div className={cn('rounded-md border p-3 text-sm', clash.length ? 'border-destructive/30 bg-danger-soft' : 'bg-background')}>
        <p className="mb-1 text-xs text-muted-foreground">{t('settingsCompanyDefaults.previewNextNumbers')} {from ? date(from) : '—'}</p>
        <p className="num">{nums.join(', ')}</p>
        <p className={cn('mt-1 text-xs', clash.length ? 'text-destructive' : 'text-muted-foreground')}>{clash.length ? t('settingsCompanyDefaults.clashNumbersAlreadyIssued', { numbers: clash.join(', ') }) : t('settingsCompanyDefaults.doesNotClashNumberAlready')}</p>
      </div>
    ),
  };
}

export function CompanyDefaults() {
  const t = useTranslations();
  const SETUP = { by: 'Andi Pratama', at: '2026-11-30T16:30', reason: t('settingsCompanyDefaults.initialCompanySetup') };

  return (
    <div className="space-y-6">
      <DatedDefault
        title={t('settingsCompanyDefaults.bankFee')}
        description={t('settingsCompanyDefaults.aSuggestedFeePerOutgoing')}
        basis={t('settingsCompanyDefaults.appliedByThePaymentDate')}
        fields={[{ key: 'channel', label: t('settingsCompanyDefaults.channel') }, { key: 'fee', label: t('settingsCompanyDefaults.feePerTransaction'), type: 'number', unit: t('login.rpPrefix') }, { key: 'bearer', label: t('settingsCompanyDefaults.borneBy') }]}
        seed={[
          { from: '2026-11-30', values: { channel: 'Transfer online antarbank', fee: '6500', bearer: t('admin.company') }, ...SETUP },
          { from: '2026-12-15', values: { channel: 'BI-FAST', fee: '2500', bearer: t('admin.company') }, by: 'Maya Kusuma', at: '2026-12-14T10:05', reason: t('settingsCompanyDefaults.bankMovedToBiFast') },
        ]}
      />
      <DatedDefault
        title={t('settingsCompanyDefaults.paymentTerms')}
        description={t('settingsCompanyDefaults.theDefaultTermsNewSales')}
        basis={t('settingsCompanyDefaults.appliedInvoiceDateDueDate')}
        fields={[{ key: 'days', label: t('settingsCompanyDefaults.term'), type: 'number', unit: 'hari' }, { key: 'from', label: t('settingsCompanyDefaults.calculatedFrom') }]}
        seed={[
          { from: '2026-11-30', values: { days: '30', from: t('taxInputVat.invoiceDate') }, ...SETUP },
          { from: '2027-02-01', values: { days: '45', from: t('taxInputVat.invoiceDate') }, by: 'Andi Pratama', at: '2026-12-20T09:15', reason: t('settingsCompanyDefaults.newTermsFromFebruary') },
        ]}
      />
      <DatedDefault
        title={t('settingsCompanyDefaults.documentNumbering')}
        description={t('settingsCompanyDefaults.theInternalSalesInvoiceNumber')}
        basis={t('settingsCompanyDefaults.appliedDateNumberAssignedNumber')}
        fields={[{ key: 'prefix', label: t('settingsCompanyDefaults.prefix') }, { key: 'year', label: t('settingsCompanyDefaults.includeTheYearYesNo') }, { key: 'padding', label: t('settingsCompanyDefaults.numberLength'), type: 'number', unit: 'digit' }, { key: 'start', label: t('settingsCompanyDefaults.startFrom'), type: 'number' }]}
        seed={[{ from: '2026-11-30', values: { prefix: 'INV', year: t('settingsCompanyDefaults.yes'), padding: '4', start: '1' }, ...SETUP }]}
        check={numberingPreview}
      />
    </div>
  );
}
