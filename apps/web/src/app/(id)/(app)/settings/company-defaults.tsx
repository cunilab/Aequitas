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
    ? t('settingsCompanyDefaults.isi-tanggal-mulai-berlaku')
    : form.from < TODAY
      ? t('settingsCompanyDefaults.mulai-berlaku-tidak-boleh-sebelum-hari-ini')
      : versions.some((v) => v.from === form.from)
        ? t('settingsCompanyDefaults.sudah-ada-versi-dengan-tanggal-itu')
        : fields.some((f) => !form.values[f.key]?.trim() || (f.type === 'number' && !/^\d+$/.test(form.values[f.key])))
          ? 'Lengkapi semua isian; angka berupa bilangan bulat.'
          : checked?.problem ?? (form.reason.trim().length < 5 ? t('confirm.tulis-alasan-minimal-5-karakter') : null);

  return (
    <Panel
      title={title}
      description={description}
      action={
        <div className="flex flex-wrap items-start gap-2">
          <HistoryButton
            record={title}
            versions={sorted.map((v, i) => ({ v: i + 1, at: v.at, actor: v.by, action: i === 0 ? 'Dibuat' : 'Versi baru', reason: v.reason, values: { [t('settingsCompanyDefaults.mulai-berlaku')]: fmt.date(v.from), ...Object.fromEntries(fields.map((f) => [f.label, show(f, v.values[f.key])])) } }))}
            restore={{ ok: false, reason: t('settingsCompanyDefaults.nilai-bertanggal-tidak-dipulihkan-buat-ver') }}
            onRestore={(m) => fakeSave(undefined, m)}
          />
          <GuardedButton variant="outline" allowed={can('settings')} onClick={() => { setTried(false); setForm({ from: addDays(TODAY, 1), values: { ...sorted[sorted.length - 1].values }, reason: '' }); setOpen(true); }}>{t('settingsCompanyDefaults.buat-versi')}</GuardedButton>
        </div>
      }
      flush
    >
      <div className="border-b px-5 py-4 text-sm">
        <p><span className="font-medium">{summary(current.values)}</span></p>
        <p className="text-muted-foreground">{t('settingsCompanyDefaults.mulai-berlaku')} <span className="num">{fmt.date(current.from)}</span>. {basis}</p>
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[600px] text-sm" aria-label={t('settingsCompanyDefaults.riwayat-versi-title', { title })}>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pl-5 font-medium">{t('settingsCompanyDefaults.mulai-berlaku')}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t('settingsCompanyDefaults.sampai')}</th>
              <th scope="col" className="px-3 py-2 font-medium">{t('settingsCompanyDefaults.nilai')}</th>
              <th scope="col" className="py-2 pr-5 font-medium">{t('settingsCompanyDefaults.dicatat')}</th>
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
                    {isCurrent && <Pill tone="accent" className="ml-2">{t('settingsCompanyDefaults.berlaku')}</Pill>}
                    {v.from > TODAY && <Pill tone="muted" className="ml-2 border-dashed">{t('settingsCompanyDefaults.terjadwal')}</Pill>}
                  </td>
                  <td className="num px-3 py-2.5 whitespace-nowrap">{next ? fmt.date(addDays(next.from, -1)) : t('settingsCompanyDefaults.tanpa-akhir')}</td>
                  <td className="px-3 py-2.5">{summary(v.values)}{v.reason && <span className="block text-xs text-muted-foreground">{t('settingsCompanyDefaults.alasan')} {v.reason}</span>}</td>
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
            <DialogTitle>{t('settingsCompanyDefaults.buat-versi')} {title.toLowerCase()}</DialogTitle>
            <DialogDescription>{t('settingsCompanyDefaults.versi-baru-berlaku-sejak-tanggalnya-dokume')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label={t('settingsCompanyDefaults.mulai-berlaku')} htmlFor={`${title}-from`}><Input id={`${title}-from`} type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="num h-9 w-48 bg-card" /></Field>
            {fields.map((f) => (
              <Field key={f.key} label={f.unit ? `${f.label} (${f.unit})` : f.label} htmlFor={`${title}-${f.key}`}>
                <Input id={`${title}-${f.key}`} inputMode={f.type === 'number' ? 'numeric' : undefined} value={form.values[f.key] ?? ''} onChange={(e) => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })} className={cn('h-9 bg-card', f.type === 'number' && 'num w-40')} />
              </Field>
            ))}
            {checked?.preview}
            <Field label={t('settingsCompanyDefaults.alasan-dicatat-di-jejak-audit')} htmlFor={`${title}-reason`}><Textarea id={`${title}-reason`} rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="bg-card" /></Field>
            {tried && problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t('settingsCompanyDefaults.batal')}</Button>
            <Button
              onClick={() => {
                setTried(true);
                if (problem) return;
                setVersions([...versions, { from: form.from, values: form.values, by: actorName, at: DEMO_NOW, reason: form.reason.trim() }]);
                setOpen(false);
                fakeSave(undefined, t('settingsCompanyDefaults.versi-baru-p0-terjadwal-mulai-p1', { p0: title.toLowerCase(), p1: fmt.date(form.from) }));
              }}
            >
              {t('settingsCompanyDefaults.simpan-versi')} </Button>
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
    problem: clash.length ? t('settingsCompanyDefaults.bentrok-dengan-nomor', { numbers: clash.join(', ') }) : !['Ya', 'Tidak'].includes(v.year) ? t('settingsCompanyDefaults.sertakan-tahun-isi-ya-atau-tidak') : undefined,
    preview: (
      <div className={cn('rounded-md border p-3 text-sm', clash.length ? 'border-destructive/30 bg-danger-soft' : 'bg-background')}>
        <p className="mb-1 text-xs text-muted-foreground">{t('settingsCompanyDefaults.pratinjau-nomor-berikutnya-mulai')} {from ? date(from) : '—'}</p>
        <p className="num">{nums.join(', ')}</p>
        <p className={cn('mt-1 text-xs', clash.length ? 'text-destructive' : 'text-muted-foreground')}>{clash.length ? t('settingsCompanyDefaults.bentrok-sudah-terbit', { numbers: clash.join(', ') }) : t('settingsCompanyDefaults.tidak-bentrok-dengan-nomor-yang-sudah-t')}</p>
      </div>
    ),
  };
}

const SETUP = { by: 'Andi Pratama', at: '2026-11-30T16:30', reason: 'Pengaturan awal perusahaan' };

export function CompanyDefaults() {
  const t = useTranslations();

  return (
    <div className="space-y-6">
      <DatedDefault
        title={t('settingsCompanyDefaults.biaya-bank')}
        description={t('settingsCompanyDefaults.saran-biaya-per-transfer-keluar-dari-jadwa')}
        basis="Dipakai menurut tanggal pembayaran."
        fields={[{ key: 'channel', label: t('settingsCompanyDefaults.saluran') }, { key: 'fee', label: t('settingsCompanyDefaults.biaya-per-transaksi'), type: 'number', unit: t('login.rp') }, { key: 'bearer', label: t('settingsCompanyDefaults.ditanggung-oleh') }]}
        seed={[
          { from: '2026-11-30', values: { channel: 'Transfer online antarbank', fee: '6500', bearer: t('admin.perusahaan') }, ...SETUP },
          { from: '2026-12-15', values: { channel: 'BI-FAST', fee: '2500', bearer: t('admin.perusahaan') }, by: 'Maya Kusuma', at: '2026-12-14T10:05', reason: 'Bank memindahkan transfer keluar ke BI-FAST' },
        ]}
      />
      <DatedDefault
        title={t('settingsCompanyDefaults.termin-pembayaran')}
        description={t('settingsCompanyDefaults.termin-bawaan-faktur-penjualan-baru-termin')}
        basis="Dipakai menurut tanggal faktur; jatuh tempo disalin ke faktur saat terbit."
        fields={[{ key: 'days', label: t('settingsCompanyDefaults.jangka-waktu'), type: 'number', unit: 'hari' }, { key: 'from', label: t('settingsCompanyDefaults.dihitung-dari') }]}
        seed={[
          { from: '2026-11-30', values: { days: '30', from: t('taxInputVat.tanggal-faktur') }, ...SETUP },
          { from: '2027-02-01', values: { days: '45', from: t('taxInputVat.tanggal-faktur') }, by: 'Andi Pratama', at: '2026-12-20T09:15', reason: 'Termin baru disepakati dengan pelanggan utama mulai Februari' },
        ]}
      />
      <DatedDefault
        title={t('settingsCompanyDefaults.penomoran-dokumen')}
        description={t('settingsCompanyDefaults.format-nomor-faktur-penjualan-internal-nom')}
        basis="Dipakai menurut tanggal alokasi nomor; nomor yang sudah terbit tidak pernah diubah."
        fields={[{ key: 'prefix', label: t('settingsCompanyDefaults.awalan') }, { key: 'year', label: t('settingsCompanyDefaults.sertakan-tahun-ya-tidak') }, { key: 'padding', label: t('settingsCompanyDefaults.panjang-nomor'), type: 'number', unit: 'digit' }, { key: 'start', label: t('settingsCompanyDefaults.mulai-dari'), type: 'number' }]}
        seed={[{ from: '2026-11-30', values: { prefix: 'INV', year: 'Ya', padding: '4', start: '1' }, ...SETUP }]}
        check={numberingPreview}
      />
    </div>
  );
}
