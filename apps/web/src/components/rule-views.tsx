'use client';

import { useState } from 'react';
import { Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { date } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { LocalRuleState } from '@/lib/demo-store';
import { addDays, currentVersion, interval, localRule, paramText, ruleById, type Param, type Phase, type RuleFamily, type RuleVersion } from '@/lib/tax-rules';
import { capabilityLabel, localStateLabel, phaseLabel, uiText } from '@/i18n/labels';
import { Pill } from './kit';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

export function PhaseLabel({ phase }: { phase: Phase }) {
  const t = useTranslations();
  return <Pill tone={phase === 'Fase 1' || phase === 'Fase 2' ? 'neutral' : 'muted'} className="border-dashed">{phaseLabel(t, phase)}</Pill>;
}

export function CapabilityLabel({ family }: { family: Pick<RuleFamily, 'capability' | 'auto'> }) {
  const t = useTranslations();
  return <Pill tone={family.auto ? 'accent' : 'muted'}>{capabilityLabel(t, family.capability)}</Pill>;
}

/** Read-only label/value list of a version's typed parameters. */
export function ParamList({ params }: { params: Param[] }) {
  const t = useTranslations();
  return (
    <dl className="divide-y text-sm">
      {params.map((p) => (
        <div key={p.key} className="grid gap-1 py-2.5 sm:grid-cols-[16rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-muted-foreground">{uiText(t, p.label)}</dt>
          <dd className="min-w-0">
            {p.kind === 'rates' || p.kind === 'amounts' ? (
              <ul className="space-y-0.5">
                {p.rows.map((r) => (
                  <li key={r.label} className="flex justify-between gap-4">
                    <span>{r.label}</span>
                    <span className="num">{p.kind === 'rates' ? `${String((r as { rate: number }).rate).replace('.', ',')}%` : paramText({ key: '', label: '', kind: 'amount', value: (r as { value: number }).value })}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className={p.kind === 'code' ? '' : 'num font-medium'}>{p.kind === 'code' ? uiText(t, p.value) : paramText(p)}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Typed fields for a draft version: numbers stay numbers, fractions keep a positive denominator. */
export function ParamEditor({ params, onChange, disabled }: { params: Param[]; onChange: (p: Param[]) => void; disabled?: boolean }) {
  const t = useTranslations();
const UNIT: Partial<Record<Param['kind'], string>> = { rate: '%', amount: t('ruleViews.rp') };

  const set = (i: number, next: Param) => onChange(params.map((p, j) => (j === i ? next : p)));
  const n = (v: string) => (v === '' ? NaN : Number(v.replace(',', '.')));
  return (
    <fieldset disabled={disabled} className="space-y-4">
      <legend className="sr-only">{t('ruleViews.parameter')}</legend>
      {params.map((p, i) => {
        const id = `param-${p.key}`;
        return (
          <div key={p.key} className="grid gap-1.5 sm:grid-cols-[16rem_minmax(0,1fr)] sm:items-start sm:gap-4">
            <label htmlFor={id} className="pt-2 text-sm text-muted-foreground">{p.label}</label>
            {p.kind === 'fraction' ? (
              <div className="flex items-center gap-2">
                <Input id={id} aria-label={t('ruleViews.p0-pembilang', { p0: p.label })} inputMode="numeric" value={Number.isNaN(p.num) ? '' : p.num} onChange={(e) => set(i, { ...p, num: n(e.target.value) })} className="num h-9 w-20 bg-card" />
                <span aria-hidden>/</span>
                <Input aria-label={t('ruleViews.p0-penyebut', { p0: p.label })} inputMode="numeric" value={Number.isNaN(p.den) ? '' : p.den} onChange={(e) => set(i, { ...p, den: n(e.target.value) })} aria-invalid={!(p.den > 0) || undefined} className="num h-9 w-20 bg-card" />
                {!(p.den > 0) && <span className="text-xs text-destructive">{t('ruleViews.penyebut-harus-lebih-dari-0')}</span>}
              </div>
            ) : p.kind === 'rates' || p.kind === 'amounts' ? (
              <table id={id} className="w-full text-sm">
                <tbody>
                  {p.rows.map((r, k) => (
                    <tr key={r.label} className="border-b last:border-b-0">
                      <td className="py-1.5 pr-3">{r.label}</td>
                      <td className="w-40 py-1.5">
                        <div className="flex items-center gap-1.5">
                          {p.kind === 'amounts' && <span className="text-xs text-muted-foreground">{t('ruleViews.rp')}</span>}
                          <Input
                            aria-label={`${p.label}: ${r.label}`}
                            inputMode="decimal"
                            value={p.kind === 'rates' ? (r as { rate: number }).rate : (r as { value: number }).value}
                            onChange={(e) => {
                              const v = n(e.target.value);
                              set(i, p.kind === 'rates' ? { ...p, rows: p.rows.map((x, m) => (m === k ? { ...x, rate: v } : x)) } : { ...p, rows: p.rows.map((x, m) => (m === k ? { ...x, value: v } : x)) });
                            }}
                            className="num h-8 bg-card text-right"
                          />
                          {p.kind === 'rates' && <span className="text-xs text-muted-foreground">%</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : p.kind === 'code' ? (
              <Input id={id} value={p.value} onChange={(e) => set(i, { ...p, value: e.target.value })} className="h-9 bg-card" />
            ) : (
              <div className="flex items-center gap-2">
                {p.kind === 'amount' && <span className="text-sm text-muted-foreground">{UNIT.amount}</span>}
                <Input id={id} inputMode="decimal" value={Number.isNaN(p.value) ? '' : p.value} onChange={(e) => set(i, { ...p, value: n(e.target.value) })} aria-invalid={Number.isNaN(p.value) || p.value < 0 || undefined} className="num h-9 w-44 bg-card" />
                <span className="text-sm text-muted-foreground">{p.kind === 'rate' ? UNIT.rate : p.kind === 'count' ? p.unit : ''}</span>
              </div>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

/** Invalid when a number is missing or negative, or a denominator is not positive. */
type RuleCopy = (key: 'ruleViews.p0-isi-pembilang-dan-penyebut-positif' | 'ruleViews.p0-isi-angka-0-atau-lebih' | 'ruleViews.p0-tarif-paling-tinggi-100' | 'ruleViews.p0-setiap-tarif-0-sampai-100', values: { p0: string }) => string;

export function paramProblem(params: Param[], say: RuleCopy) {
  for (const p of params) {
    if (p.kind === 'fraction' && (!(p.den > 0) || !(p.num >= 0))) return say('ruleViews.p0-isi-pembilang-dan-penyebut-positif', { p0: p.label });
    if ((p.kind === 'rate' || p.kind === 'amount' || p.kind === 'count') && !(p.value >= 0)) return say('ruleViews.p0-isi-angka-0-atau-lebih', { p0: p.label });
    if (p.kind === 'rate' && p.value > 100) return say('ruleViews.p0-tarif-paling-tinggi-100', { p0: p.label });
    if (p.kind === 'rates' && p.rows.some((r) => !(r.rate >= 0 && r.rate <= 100))) return say('ruleViews.p0-setiap-tarif-0-sampai-100', { p0: p.label });
    if (p.kind === 'amounts' && p.rows.some((r) => !(r.value >= 0))) return say('ruleViews.p0-isi-angka-0-atau-lebih', { p0: p.label });
  }
  return null;
}

/**
 * "Riwayat versi": effective intervals drawn to scale on one line (oldest first), then the table.
 * A scheduled next version is drawn dashed after the current one.
 */
export function VersionHistory({ versions, next, current }: { versions: RuleVersion[]; next?: { from: string; summary: string; source: string }; current: number }) {
  const t = useTranslations();
  const fmt = useFormat();

  const start = versions.find((v) => v.from)?.from ?? '2020-01-01';
  const left = (v: RuleVersion) => v.from || addDays(start, -3 * 365);
  const ends = '2027-12-31';
  const millis = (iso: string) => new Date(iso).getTime();
  const span = millis(ends) - millis(left(versions[0]));
  const segs = versions.map((v) => ({ v, w: ((millis(v.to ?? (next?.from ?? ends)) - millis(left(v))) / span) * 100 }));
  return (
    <div className="space-y-4">
      <div aria-hidden className="flex h-9 w-full gap-0.5 overflow-hidden rounded-md">
        {segs.map(({ v, w }) => (
          <div
            key={v.v}
            style={{ width: `${Math.max(w, 6)}%` }}
            className={cn('flex min-w-0 items-center px-2 text-xs whitespace-nowrap', v.v === current ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground')}
          >
            <span className="truncate"><span className="font-semibold">{t('ruleViews.v')}{v.v}</span> {v.summary}</span>
          </div>
        ))}
        {next && (
          <div style={{ width: `${Math.max(((millis(ends) - millis(next.from)) / span) * 100, 10)}%` }} className="flex min-w-0 items-center rounded-r-md border border-dashed border-primary/50 px-2 text-xs whitespace-nowrap text-primary">
            <span className="truncate">{t('ruleViews.terjadwal')}</span>
          </div>
        )}
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-3 font-medium">{t('ruleViews.versi')}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t('ruleViews.mulai-berlaku')}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t('ruleViews.berlaku-sampai')}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t('ruleViews.isi')}</th>
              <th scope="col" className="py-2 pl-3 font-medium">{t('ruleViews.sumber')}</th>
            </tr>
          </thead>
          <tbody>
            {next && (
              <tr className="border-b text-primary">
                <td className="py-2.5 pr-3"><Pill tone="muted" className="border-dashed text-primary">{t('ruleViews.terjadwal')}</Pill></td>
                <td className="num px-3">{fmt.date(next.from)}</td>
                <td className="px-3">—</td>
                <td className="px-3">{next.summary}</td>
                <td className="pl-3">{next.source}</td>
              </tr>
            )}
            {[...versions].reverse().map((v) => (
              <tr key={v.v} className={cn('border-b last:border-b-0 align-top', v.v !== current && 'text-muted-foreground')}>
                <td className="py-2.5 pr-3"><Pill tone={v.v === current ? 'accent' : 'neutral'}>{t('ruleViews.v')}{v.v}</Pill>{v.v === current && <span className="ml-1.5 text-xs">{t('ruleViews.berlaku')}</span>}</td>
                <td className="num px-3 whitespace-nowrap">{v.from ? fmt.date(v.from) : t('ruleViews.sebelum-riwayat')}</td>
                <td className="num px-3 whitespace-nowrap">{v.to ? fmt.date(addDays(v.to, -1)) : t('ruleViews.tanpa-akhir')}</td>
                <td className="px-3 text-foreground">{v.summary}</td>
                <td className="pl-3"><a href={v.source.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{v.source.label}</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface BasisItem {
  label: string;
  rule: string;
  version: string;
  dateBasis: string;
  source: { label: string; url: string };
  /** Version interval, e.g. from `interval()`. */
  effective: string;
  local?: string;
}

export function LocalRuleBadge() {
  const t = useTranslations();

  return <Pill tone="warning">{t('ruleViews.menggunakan-aturan-khusus-perusahaan')}</Pill>;
}

/** "Lihat dasar perhitungan": which version, date basis and source produced a result. */
export function CalculationBasis({ title, items }: { title: string; items: BasisItem[] }) {
  const t = useTranslations();

  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="h-9 px-3.5" onClick={() => setOpen(true)}>
        <Scale aria-hidden /> {t('ruleViews.lihat-dasar-perhitungan')} </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-lg">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle>{t('ruleViews.dasar-perhitungan')}</SheetTitle>
            <SheetDescription>{title}{t('ruleViews.versi-aturan-disematkan-saat-dokumen-disim')}</SheetDescription>
          </SheetHeader>
          <ul className="divide-y">
            {items.map((i) => (
              <li key={i.label} className="space-y-2 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold">{i.label}</h3>
                  {i.local && <LocalRuleBadge />}
                </div>
                <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                  <dt className="text-muted-foreground">{t('ruleViews.aturan')}</dt>
                  <dd>{i.rule}</dd>
                  <dt className="text-muted-foreground">{t('ruleViews.versi')}</dt>
                  <dd>{i.version}</dd>
                  <dt className="text-muted-foreground">{t('ruleViews.berlaku-2')}</dt>
                  <dd className="num">{i.effective}</dd>
                  <dt className="text-muted-foreground">{t('ruleViews.dasar-tanggal')}</dt>
                  <dd>{i.dateBasis}</dd>
                  <dt className="text-muted-foreground">{t('ruleViews.sumber')}</dt>
                  <dd><a href={i.source.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{i.source.label}</a></dd>
                </dl>
                {i.local && <p className="rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning">{i.local}</p>}
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Basis item for a library family, with its version at `on`. */
export function basisFor(f: RuleFamily, v: RuleVersion, label: string, dateBasis?: string): BasisItem {
  return { label, rule: f.name, version: `v${v.v}, ${v.summary}`, dateBasis: dateBasis ?? f.dateBasis, source: v.source, effective: interval(v.from, v.to) };
}

/** Basis item for the company emergency rule, kept on original snapshots after supersession. */
export function localBasis(state: LocalRuleState, say: (key: 'ruleViews.revisi-r-p0-p1', values: { p0: number; p1: string }) => string): BasisItem {
  return {
    label: uiText(say as never, 'Hari libur untuk tenggat 15 Jan 2027'),
    rule: `${localRule.id} ${localRule.title}`,
    version: say('ruleViews.revisi-r-p0-p1', { p0: localRule.revision, p1: localStateLabel(say as never, state) }),
    dateBasis: uiText(say as never, 'Tanggal tenggat sebenarnya'),
    source: { label: localRule.instrument, url: localRule.url },
    effective: interval(localRule.from, localRule.to),
    local:
      state === 'superseded'
        ? uiText(say as never, 'Digantikan oleh aturan resmi: kalender pajak 2027 menetapkan tenggat 15 Jan 2027, aturan khusus 18 Jan 2027. Lencana tetap pada cuplikan asli; selisihnya ada di Perlu rekonsiliasi.')
        : uiText(say as never, 'Tenggat setor bergeser ke Senin, 18 Jan 2027, untuk perusahaan ini saja.'),
  };
}

/** Basis for one library family at the demo date. */
export const basisOf = (id: string, label: string, dateBasis?: string) => {
  const f = ruleById(id)!;
  return basisFor(f, currentVersion(f), label, dateBasis);
};
