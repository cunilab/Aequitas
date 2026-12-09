'use client';

import { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { fakeAdminSave } from '@/components/admin-shell';
import { ConfirmAction } from '@/components/confirm';
import { HistoryButton } from '@/components/history';
import { Facts, Field, Notice, PageHeader, Panel, Pill } from '@/components/kit';
import { CapabilityLabel, ParamEditor, ParamList, paramProblem, PhaseLabel, VersionHistory } from '@/components/rule-views';
import { DEMO_NOW } from '@/lib/demo-data';
import { plusHours } from '@/lib/demo-store';
import { date, dateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { addDays, currentVersion, paramText, ruleById, type Param, type RuleVersion } from '@/lib/tax-rules';
import { useFormat } from '@/i18n/format-hook';
import { groupLabel, uiText } from '@/i18n/labels';
import { useTranslations } from 'next-intl';

type Stage = 'none' | 'edit' | 'test' | 'impact' | 'review' | 'approved' | 'cooling' | 'published';
const STEP_OF: Record<Stage, number> = { none: -1, edit: 0, test: 1, impact: 2, review: 3, approved: 3, cooling: 3, published: 4 };
const COOLING_MS = 24 * 3600_000;
const TODAY = DEMO_NOW.slice(0, 10);

function Steps({ stage }: { stage: Stage }) {
  const t = useTranslations();
const STEPS = [t('adminTaxRulesIdRuleDetail.buat-versi'), t('adminTaxRulesIdRuleDetail.uji-contoh'), t('adminTaxRulesIdRuleDetail.bandingkan-dampak'), t('adminTaxRulesIdRuleDetail.tinjau-atau-terbitkan')];

  const at = STEP_OF[stage];
  return (
    <ol aria-label={t('adminTaxRulesIdRuleDetail.langkah-versi-baru')} className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {STEPS.map((s, i) => (
        <li key={s} aria-current={i === at ? 'step' : undefined} className={cn('flex items-center gap-2 rounded-md border px-3 py-2 text-sm', i === at ? 'border-primary bg-accent font-medium' : i < at ? 'text-foreground' : 'text-muted-foreground')}>
          <span className={cn('num flex size-5 shrink-0 items-center justify-center rounded-full border text-xs', i < at && 'border-primary bg-primary text-primary-foreground')}>{i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  );
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 3600)} j ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} m ${String(s % 60).padStart(2, '0')} d`;
};

export function RuleDetail({ id }: { id: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  const f = ruleById(id)!;
  const [published, setPublished] = useState<RuleVersion[]>([]);
  // A newly published version closes the one before it (end is exclusive).
  const all = [...f.versions, ...published].map((v, i, a) => (v.to || !a[i + 1] ? v : { ...v, to: a[i + 1].from }));
  const cur = currentVersion(f);
  const latest = all[all.length - 1];
  const [stage, setStage] = useState<Stage>('none');
  const [params, setParams] = useState<Param[]>(latest.params);
  const [from, setFrom] = useState('2027-01-01');
  const [source, setSource] = useState({ label: '', url: '' });
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [expected, setExpected] = useState(f.cases.map((c) => c.expected));
  const [coolStart, setCoolStart] = useState(0);
  const [now, setNow] = useState(0);
  const [fast, setFast] = useState(false);
  const [fastForm, setFastForm] = useState({ deadline: '', reason: '' });
  const [fastTried, setFastTried] = useState(false);
  const [expedited, setExpedited] = useState<{ deadline: string; reason: string } | null>(null);
  const [notified, setNotified] = useState(0);

  useEffect(() => {
    if (stage !== 'cooling') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [stage]);

  const changed = JSON.stringify(params) !== JSON.stringify(latest.params);
  const formProblem = paramProblem(params, t) ?? (!/^\d{4}-\d{2}-\d{2}$/.test(from) ? t('settingsCompanyDefaults.isi-tanggal-mulai-berlaku') : latest.from && from <= latest.from ? t('adminTaxRulesIdRuleDetail.mulai-berlaku-harus-setelah-p0-versi-v-p', { p0: fmt.date(latest.from), p1: latest.v }) : source.label.trim().length < 5 ? t('adminTaxRulesIdRuleDetail.isi-instrumen') : !/^https:\/\/\S+$/.test(source.url.trim()) ? t('adminTaxRulesIdRuleDetail.isi-url') : note.trim().length < 5 ? t('adminTaxRulesIdRuleDetail.tulis-catatan') : null);
  const results = f.cases.map((c, i) => {
    const actual = paramProblem(params, t) ? '—' : c.run(params);
    return { ...c, expected: expected[i], actual, pass: actual === expected[i] };
  });
  const boundaryOk = !formProblem;
  const allPass = results.every((r) => r.pass) && boundaryOk;
  const impact = changed ? f.impact : { companies: 0, drafts: 0, periods: 0, unknown: 0 };
  const remaining = coolStart ? coolStart + COOLING_MS - now : COOLING_MS;
  const coolEndsDemo = plusHours(DEMO_NOW, 24);
  const fastProblem = !/^\d{4}-\d{2}-\d{2}$/.test(fastForm.deadline) ? 'Isi tanggal tenggat dari undang-undang.' : fastForm.deadline >= coolEndsDemo.slice(0, 10) ? t('adminTaxRulesIdRuleDetail.jalur-cepat-hanya-untuk-tenggat-sebelum', { p0: fmt.dateTime(coolEndsDemo) }) : fastForm.reason.trim().length < 5 ? 'Tulis alasan jalur cepat.' : null;
  const nextV = latest.v + 1;
  const shownV = stage === 'published' ? latest.v : nextV;

  const start = () => {
    setParams(latest.params);
    setSource({ label: '', url: '' });
    setNote('');
    setTried(false);
    setExpected(f.cases.map((c) => c.expected));
    setExpedited(null);
    setStage('edit');
  };

  const publish = (how: string) => {
    setPublished([...published, { v: nextV, from, summary: note.trim(), source: { label: source.label.trim(), url: source.url.trim() }, params, recorded: { at: DEMO_NOW, by: 'Rizky Hidayat' }, note: how }]);
    setNotified(impact.companies);
    setStage('published');
    fakeAdminSave(t('adminTaxRulesIdRuleDetail.v-p0-diterbitkan-mulai-berlaku-p1-pember', { p0: nextV, p1: fmt.date(from) }));
  };

  const history = all.map((v) => ({
    v: v.v,
    at: v.recorded.at,
    actor: v.recorded.by,
    action: v.v === 1 ? t('adminTaxRulesIdRuleDetail.dimuat-ke-pustaka') : t('adminTaxRulesIdRuleDetail.versi-diterbitkan'),
    reason: v.note,
    values: { [t('adminTaxRulesIdRuleDetail.mulai-berlaku')]: v.from ? fmt.date(v.from) : t('adminTaxRules.sebelum-riwayat'), Isi: v.summary, Sumber: v.source.label, ...Object.fromEntries(v.params.map((p) => [p.label, paramText(p)])) },
  }));

  return (
    <>
      <PageHeader
        back={{ href: '/admin/tax-rules', label: t('adminTaxRules.pustaka-aturan-pajak') }}
        title={f.name}
        description={t('adminTaxRulesIdRuleDetail.p0-kalkulator-p1-dasar-tanggal-p2', { p0: groupLabel(t, f.group), p1: f.calculator, p2: f.dateBasis })}
        actions={
          <>
            <HistoryButton record={`Aturan ${f.name}`} versions={history} restore={{ ok: false, reason: t('adminTaxRulesIdRuleDetail.versi-aturan-tidak-dipulihkan-buat-versi-b') }} onRestore={fakeAdminSave} />
            {stage === 'none' || stage === 'published' ? <Button className="h-9 px-3.5" onClick={start}>{t('adminTaxRulesIdRuleDetail.buat-versi')}</Button> : null}
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <PhaseLabel phase={f.phase} />
        <CapabilityLabel family={f} />
        {!f.auto && <span className="text-xs text-muted-foreground">{t('adminTaxRulesIdRuleDetail.versi-tetap-dicatat-tetapi-aplikasi-tidak-')}</span>}
      </div>

      <div className="space-y-6">
        <Panel title={t('adminTaxRulesIdRuleDetail.versi-berlaku')} description={t('adminTaxRulesIdRuleDetail.nilai-yang-dipakai-perusahaan-untuk-tangga')}>
          <Facts
            className="mb-5"
            items={[
              { label: t('adminTaxRulesIdRuleDetail.mulai-berlaku'), value: <span className="num">{cur.from ? fmt.date(cur.from) : t('adminTaxRulesIdRuleDetail.sebelum-riwayat-dimuat')}</span> },
              { label: t('history.versi'), value: `v${cur.v}, ${cur.summary}` },
              { label: t('adminTaxRules.sumber'), value: <a href={cur.source.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{cur.source.label}</a> },
              { label: t('adminTaxRules.versi-berikutnya'), value: f.next ? <><span className="num">{fmt.date(f.next.from)}</span>: {uiText(t, f.next.summary)}</> : published.length ? <><span className="num">{fmt.date(latest.from)}</span>{t('adminTaxRulesIdRuleDetail.v')}{latest.v}{t('adminTaxRulesIdRuleDetail.terjadwal')}</> : t('adminTaxRules.tidak-ada') },
              { label: t('settingsCompanyDefaults.dicatat'), value: <span className="num">{cur.recorded.by}, {fmt.dateTime(cur.recorded.at)}</span> },
            ]}
          />
          <ParamList params={cur.params} />
          {cur.note && <p className="mt-3 text-xs text-muted-foreground">{cur.note}</p>}
        </Panel>

        {stage !== 'none' && (
          <Panel title={stage === 'published' ? t('adminTaxRulesIdRuleDetail.v-shownv-diterbitkan', { shownV }) : t('adminTaxRulesIdRuleDetail.versi-baru-v-shownv', { shownV })} description={t('adminTaxRulesIdRuleDetail.setiap-perubahan-pada-kandidat-membuat-rev')}>
            <Steps stage={stage} />

            {stage === 'edit' && (
              <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!formProblem) setStage('test'); }}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t('adminTaxRulesIdRuleDetail.mulai-berlaku')} htmlFor="from" hint={from < TODAY ? t('adminTaxRulesIdRuleDetail.tanggal-lampau-dokumen-terposting-dibandin') : t('adminTaxRulesIdRuleDetail.tanggal-sipil-indonesia-termasuk-hari-itu')}>
                    <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="num h-9 w-48 bg-card" />
                  </Field>
                  <Field label={t('adminTaxRulesIdRuleDetail.instrumen-dan-pasal')} htmlFor="source-label"><Input id="source-label" value={source.label} onChange={(e) => setSource({ ...source, label: e.target.value })} placeholder={latest.source.label} className="h-9 bg-card" /></Field>
                  <Field label={t('adminTaxRulesIdRuleDetail.url-sumber-resmi')} htmlFor="source-url"><Input id="source-url" type="url" value={source.url} onChange={(e) => setSource({ ...source, url: e.target.value })} placeholder="https://jdih.kemenkeu.go.id/…" className="h-9 bg-card" /></Field>
                  <Field label={t('adminTaxRulesIdRuleDetail.catatan-perubahan')} htmlFor="note" hint={t('adminTaxRulesIdRuleDetail.ditampilkan-ke-perusahaan-di-pemberitahuan')}><Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="bg-card" /></Field>
                </div>
                <div className="border-t pt-4">
                  <h3 className="mb-3 text-sm font-semibold">{t('adminTaxRulesIdRuleDetail.parameter')}</h3>
                  <ParamEditor params={params} onChange={setParams} />
                  <p className="mt-3 text-xs text-muted-foreground">{t('adminTaxRulesIdRuleDetail.hanya-isian-bertipe-untuk-kalkulator')} {f.calculator}{t('adminTaxRulesIdRuleDetail.rumus-bebas-skrip-dan-sql-tidak-diterima-m')}</p>
                </div>
                {tried && formProblem && <p role="alert" className="text-sm text-destructive">{formProblem}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" className="h-9">{t('adminTaxRulesIdRuleDetail.lanjut-ke-uji-contoh')}</Button>
                  <Button type="button" variant="outline" className="h-9" onClick={() => setStage('none')}>{t('adminTaxRulesIdRuleDetail.buang-kandidat')}</Button>
                </div>
              </form>
            )}

            {stage === 'test' && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">{t('adminTaxRulesIdRuleDetail.contoh-baku-dengan-nilai-harapan-dari-sumb')}</p>
                <div className="relative overflow-x-auto rounded-md border">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th scope="col" className="py-2 pl-4 font-medium">{t('adminTaxRulesIdRuleDetail.contoh')}</th>
                        <th scope="col" className="px-3 py-2 font-medium">{t('adminTaxRulesIdRuleDetail.harapan')}</th>
                        <th scope="col" className="px-3 py-2 font-medium">{t('adminTaxRulesIdRuleDetail.hasil-kandidat')}</th>
                        <th scope="col" className="py-2 pr-4 font-medium">{t('adminTaxRulesIdRuleDetail.status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((r, i) => (
                        <tr key={r.input} className="border-b last:border-b-0">
                          <td className="py-2.5 pl-4">{r.input}</td>
                          <td className="px-3"><Input aria-label={`Harapan: ${r.input}`} value={r.expected} onChange={(e) => setExpected(expected.map((x, k) => (k === i ? e.target.value : x)))} className="num h-8 min-w-48 bg-card" /></td>
                          <td className="num px-3">{r.actual}</td>
                          <td className="pr-4">{r.pass ? <Pill tone="accent"><CheckCircle2 className="size-3" aria-hidden />{t('adminTaxRulesIdRuleDetail.lulus')}</Pill> : <Pill tone="danger"><XCircle className="size-3" aria-hidden />{t('adminTaxRulesIdRuleDetail.gagal')}</Pill>}</td>
                        </tr>
                      ))}
                      <tr>
                        <td className="py-2.5 pl-4">{t('adminTaxRulesIdRuleDetail.batas-tanggal')} {fmt.date(addDays(from, -1))} {t('adminTaxRulesIdRuleDetail.dan')} {fmt.date(from)}</td>
                        <td className="px-3">{t('adminTaxRulesIdRuleDetail.v-2')}{latest.v}{t('adminTaxRulesIdRuleDetail.lalu-v')}{nextV}</td>
                        <td className="px-3">{boundaryOk ? t('adminTaxRulesIdRuleDetail.v-p0-lalu-v-p1', { p0: latest.v, p1: nextV }) : '—'}</td>
                        <td className="pr-4">{boundaryOk ? <Pill tone="accent"><CheckCircle2 className="size-3" aria-hidden />{t('adminTaxRulesIdRuleDetail.lulus')}</Pill> : <Pill tone="danger">{t('adminTaxRulesIdRuleDetail.gagal')}</Pill>}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {!allPass && <Notice tone="danger">{t('adminTaxRulesIdRuleDetail.ada-contoh-yang-gagal-penerbitan-diblokir-')}</Notice>}
                <div className="flex flex-wrap gap-2">
                  <Button className="h-9" disabled={!allPass} onClick={() => setStage('impact')}>{t('adminTaxRulesIdRuleDetail.lanjut-ke-bandingkan-dampak')}</Button>
                  <Button variant="outline" className="h-9" onClick={() => setStage('edit')}>{t('adminTaxRulesIdRuleDetail.kembali-ke-buat-versi')}</Button>
                </div>
              </div>
            )}

            {stage === 'impact' && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">{t('adminTaxRulesIdRuleDetail.aturan-lama-dan-kandidat-dijalankan-pada-d')}</p>
                <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
                  {[
                    [t('adminTaxRulesIdRuleDetail.perusahaan-dengan-draf-terdampak'), impact.companies],
                    [t('adminTaxRulesIdRuleDetail.draf-terdampak'), impact.drafts],
                    [t('adminTaxRulesIdRuleDetail.masa-terposting-untuk-dibandingkan'), impact.periods],
                    [t('adminTaxRulesIdRuleDetail.kasus-tidak-diketahui'), impact.unknown],
                  ].map(([l, v]) => (
                    <div key={l} className="bg-card p-4">
                      <dt className="text-xs text-muted-foreground">{l}</dt>
                      <dd className="num mt-1 text-xl font-semibold">{v}</dd>
                    </div>
                  ))}
                </dl>
                {!changed && <p className="text-sm text-muted-foreground">{t('adminTaxRulesIdRuleDetail.parameter-sama-dengan-v')}{latest.v}{t('adminTaxRulesIdRuleDetail.hanya-tanggal-dan-sumber-yang-berubah-jadi')}</p>}
                <div className="grid gap-4 border-t pt-4 lg:grid-cols-2">
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">{t('adminTaxRulesIdRuleDetail.dengan-peninjau-kedua')}</h3>
                    <p className="text-sm text-muted-foreground">{t('adminTaxRulesIdRuleDetail.nadia-putri-meninjau-kandidat-tersegel-sum')}</p>
                    <Button variant="outline" className="h-9" onClick={() => { setStage('review'); fakeAdminSave(t('adminTaxRulesIdRuleDetail.kandidat-diajukan-ke-nadia-putri')); }}>{t('adminTaxRulesIdRuleDetail.ajukan-tinjauan')}</Button>
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">{t('adminTaxRulesIdRuleDetail.terbitkan-sendiri')}</h3>
                    <p className="text-sm text-muted-foreground">{t('adminTaxRulesIdRuleDetail.tanpa-peninjau-masukkan-kata-sandi-lalu-ma')}</p>
                    <ConfirmAction
                      allowed={{ ok: true }}
                      label={t('adminTaxRulesIdRuleDetail.mulai-masa-tunggu')}
                      title={t('adminTaxRulesIdRuleDetail.terbitkan-tanpa-peninjau')}
                      description={t('adminTaxRulesIdRuleDetail.contoh-dan-dampak-di-atas-dicatat-bersama-')}
                      confirmLabel={t('adminTaxRulesIdRuleDetail.mulai-masa-tunggu')}
                      stepUp
                      onConfirm={() => { setCoolStart(Date.now()); setNow(Date.now()); setStage('cooling'); }}
                    />
                  </div>
                </div>
                <Button variant="ghost" className="h-9" onClick={() => setStage('edit')}>{t('adminTaxRulesIdRuleDetail.kembali-ke-buat-versi')}</Button>
              </div>
            )}

            {stage === 'review' && (
              <div className="space-y-4">
                <Notice tone="info" icon={Clock}>{t('adminTaxRulesIdRuleDetail.menunggu-tinjauan-nadia-putri-sejak')} {fmt.dateTime(DEMO_NOW)}{t('adminTaxRulesIdRuleDetail.peninjau-hanya-melihat-pustaka-dan-contoh-')}</Notice>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" className="h-9 border-dashed" onClick={() => setStage('approved')}>{t('adminTaxRulesIdRuleDetail.demo-setujui-sebagai-nadia-putri')}</Button>
                  <Button variant="ghost" className="h-9" onClick={() => setStage('edit')}>{t('adminTaxRulesIdRuleDetail.ubah-kandidat')}</Button>
                </div>
              </div>
            )}

            {(stage === 'approved' || stage === 'cooling') && (
              <div className="space-y-4">
                {stage === 'approved' ? (
                  <Notice tone="info" icon={CheckCircle2}>{t('adminTaxRulesIdRuleDetail.disetujui-nadia-putri-untuk-revisi-ini-pen')}</Notice>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-warning">
                    <Clock className="size-5 shrink-0" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{t('adminTaxRulesIdRuleDetail.masa-tunggu-24-jam')}</p>
                      <p className="text-sm">{t('adminTaxRulesIdRuleDetail.bisa-diterbitkan-mulai')} {fmt.dateTime(coolEndsDemo)} {t('adminTaxRulesIdRuleDetail.wib-mengubah-kandidat-memulai-ulang-masa-t')}</p>
                    </div>
                    <p className="num text-2xl font-semibold tracking-tight" role="timer" aria-live="off" aria-label={t('adminTaxRulesIdRuleDetail.sisa-masa-tunggu')}>{remaining > 0 ? clock(remaining) : t('adminTaxRulesIdRuleDetail.selesai')}</p>
                  </div>
                )}
                <div className="flex flex-wrap items-start gap-2">
                  <ConfirmAction
                    allowed={stage === 'cooling' && remaining > 0 ? { ok: false, reason: t('adminTaxRulesIdRuleDetail.masa-tunggu-berakhir-p0-wib-gunakan-jalu', { p0: fmt.dateTime(coolEndsDemo) }) } : { ok: true }}
                    label={t('adminTaxRulesIdRuleDetail.terbitkan')}
                    title={t('adminTaxRulesIdRuleDetail.terbitkan-v-p0-mulai-berlaku-p1', { p0: nextV, p1: fmt.date(from) })}
                    description={t('adminTaxRulesIdRuleDetail.aturan-jejak-audit-dan-pemberitahuan-atura')}
                    confirmLabel={t('adminTaxRulesIdRuleDetail.terbitkan')}
                    stepUp
                    onConfirm={() => publish(stage === 'approved' ? 'Ditinjau Nadia Putri' : 'Diterbitkan sendiri setelah masa tunggu 24 jam')}
                  />
                  {stage === 'cooling' && remaining > 0 && (
                    <>
                      <Button variant="outline" className="h-9" onClick={() => { setFastTried(false); setFastForm({ deadline: '', reason: '' }); setFast(true); }}>{t('adminTaxRulesIdRuleDetail.jalur-cepat')}</Button>
                      <Button variant="outline" className="h-9 border-dashed" onClick={() => setCoolStart(Date.now() - COOLING_MS)}>{t('adminTaxRulesIdRuleDetail.demo-lewati-24-jam')}</Button>
                    </>
                  )}
                  <Button variant="ghost" className="h-9" onClick={() => setStage('edit')}>{t('adminTaxRulesIdRuleDetail.ubah-kandidat')}</Button>
                </div>
              </div>
            )}

            {stage === 'published' && (
              <div className="space-y-3">
                <Notice tone="info" icon={BellRing}>
                  {t('adminTaxRulesIdRuleDetail.v-2')}{shownV} {t('adminTaxRulesIdRuleDetail.terjadwal-mulai-berlaku')} {fmt.date(from)}. {notified ? <>{t('adminTaxRulesIdRuleDetail.pemberitahuan')} <span className="font-medium">{t('adminTaxRulesIdRuleDetail.aturan-pajak-berubah')}</span> {t('adminTaxRulesIdRuleDetail.dikirim-di-aplikasi-ke')} {notified} {t('adminTaxRulesIdRuleDetail.perusahaan-terdampak-beserta-admin-nya')}</> : t('adminTaxRulesIdRuleDetail.hasil-perhitungan-tidak-berubah-jadi-tidak')}
                </Notice>
                {expedited && <Notice>{t('adminTaxRulesIdRuleDetail.jalur-cepat-tenggat')} {fmt.date(expedited.deadline)}{t('adminTaxRulesIdRuleDetail.alasan')} {expedited.reason}{t('adminTaxRulesIdRuleDetail.cek-ulang-wajib-pada-hari-kerja-berikutnya')} {fmt.date(addDays(TODAY, 1))}.</Notice>}
              </div>
            )}
          </Panel>
        )}

        <Panel title={t('adminTaxRulesIdRuleDetail.riwayat-versi')} description={t('adminTaxRulesIdRuleDetail.mulai-berlaku-termasuk-hari-itu-berakhir-s')}>
          <VersionHistory versions={all} next={published.length ? undefined : f.next} current={cur.v} />
        </Panel>
      </div>

      <Dialog open={fast} onOpenChange={setFast}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('adminTaxRulesIdRuleDetail.terbitkan-lewat-jalur-cepat')}</DialogTitle>
            <DialogDescription>{t('adminTaxRulesIdRuleDetail.hanya-bila-tenggat-undang-undang-jatuh-seb')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label={t('adminTaxRulesIdRuleDetail.tenggat-menurut-peraturan')} htmlFor="fast-deadline"><Input id="fast-deadline" type="date" value={fastForm.deadline} onChange={(e) => setFastForm({ ...fastForm, deadline: e.target.value })} className="num h-9 w-48 bg-card" /></Field>
            <Field label={t('adminTaxRulesIdRuleDetail.alasan-2')} htmlFor="fast-reason"><Textarea id="fast-reason" rows={3} value={fastForm.reason} onChange={(e) => setFastForm({ ...fastForm, reason: e.target.value })} className="bg-card" /></Field>
            {fastTried && fastProblem && <p role="alert" className="text-sm text-destructive">{fastProblem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFast(false)}>{t('adminTaxRulesIdRuleDetail.batal')}</Button>
            <Button onClick={() => { setFastTried(true); if (fastProblem) return; setFast(false); setExpedited({ deadline: fastForm.deadline, reason: fastForm.reason.trim() }); publish(t('adminTaxRulesIdRuleDetail.jalur-cepat-tenggat-p0-p1', { p0: fmt.date(fastForm.deadline), p1: fastForm.reason.trim() })); }}>{t('adminTaxRulesIdRuleDetail.terbitkan-sekarang')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
