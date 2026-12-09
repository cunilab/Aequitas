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

type Stage = 'none' | 'edit' | 'test' | 'impact' | 'review' | 'approved' | 'cooling' | 'published';
const STEPS = ['Buat versi', 'Uji contoh', 'Bandingkan dampak', 'Tinjau atau terbitkan'];
const STEP_OF: Record<Stage, number> = { none: -1, edit: 0, test: 1, impact: 2, review: 3, approved: 3, cooling: 3, published: 4 };
const COOLING_MS = 24 * 3600_000;
const TODAY = DEMO_NOW.slice(0, 10);

function Steps({ stage }: { stage: Stage }) {
  const at = STEP_OF[stage];
  return (
    <ol aria-label="Langkah versi baru" className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
  const formProblem = paramProblem(params) ?? (!/^\d{4}-\d{2}-\d{2}$/.test(from) ? 'Isi tanggal Mulai berlaku.' : latest.from && from <= latest.from ? `Mulai berlaku harus setelah ${date(latest.from)} (versi v${latest.v}).` : source.label.trim().length < 5 ? 'Isi instrumen dan pasal sumber.' : !/^https:\/\/\S+$/.test(source.url.trim()) ? 'Isi URL sumber resmi (https).' : note.trim().length < 5 ? 'Tulis catatan perubahan dalam Bahasa Indonesia.' : null);
  const results = f.cases.map((c, i) => {
    const actual = paramProblem(params) ? '—' : c.run(params);
    return { ...c, expected: expected[i], actual, pass: actual === expected[i] };
  });
  const boundaryOk = !formProblem;
  const allPass = results.every((r) => r.pass) && boundaryOk;
  const impact = changed ? f.impact : { companies: 0, drafts: 0, periods: 0, unknown: 0 };
  const remaining = coolStart ? coolStart + COOLING_MS - now : COOLING_MS;
  const coolEndsDemo = plusHours(DEMO_NOW, 24);
  const fastProblem = !/^\d{4}-\d{2}-\d{2}$/.test(fastForm.deadline) ? 'Isi tanggal tenggat dari undang-undang.' : fastForm.deadline >= coolEndsDemo.slice(0, 10) ? `Jalur cepat hanya untuk tenggat sebelum masa tunggu berakhir (${dateTime(coolEndsDemo)}).` : fastForm.reason.trim().length < 5 ? 'Tulis alasan jalur cepat.' : null;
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
    fakeAdminSave(`v${nextV} diterbitkan, mulai berlaku ${date(from)}. Pemberitahuan dikirim di aplikasi.`);
  };

  const history = all.map((v) => ({
    v: v.v,
    at: v.recorded.at,
    actor: v.recorded.by,
    action: v.v === 1 ? 'Dimuat ke pustaka' : 'Versi diterbitkan',
    reason: v.note,
    values: { 'Mulai berlaku': v.from ? date(v.from) : 'Sebelum riwayat', Isi: v.summary, Sumber: v.source.label, ...Object.fromEntries(v.params.map((p) => [p.label, paramText(p)])) },
  }));

  return (
    <>
      <PageHeader
        back={{ href: '/admin/tax-rules', label: 'Pustaka aturan pajak' }}
        title={f.name}
        description={`${f.group}. Kalkulator ${f.calculator}. Dasar tanggal: ${f.dateBasis}.`}
        actions={
          <>
            <HistoryButton record={`Aturan ${f.name}`} versions={history} restore={{ ok: false, reason: 'Versi aturan tidak dipulihkan; buat versi baru dengan Mulai berlaku sendiri.' }} onRestore={fakeAdminSave} />
            {stage === 'none' || stage === 'published' ? <Button className="h-9 px-3.5" onClick={start}>Buat versi</Button> : null}
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <PhaseLabel phase={f.phase} />
        <CapabilityLabel family={f} />
        {!f.auto && <span className="text-xs text-muted-foreground">Versi tetap dicatat, tetapi aplikasi tidak menjalankan kalkulator untuk aturan ini.</span>}
      </div>

      <div className="space-y-6">
        <Panel title="Versi berlaku" description="Nilai yang dipakai perusahaan untuk tanggal kejadian hari ini.">
          <Facts
            className="mb-5"
            items={[
              { label: 'Mulai berlaku', value: <span className="num">{cur.from ? date(cur.from) : 'Sebelum riwayat dimuat'}</span> },
              { label: 'Versi', value: `v${cur.v}, ${cur.summary}` },
              { label: 'Sumber', value: <a href={cur.source.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{cur.source.label}</a> },
              { label: 'Versi berikutnya', value: f.next ? <><span className="num">{date(f.next.from)}</span>: {f.next.summary}</> : published.length ? <><span className="num">{date(latest.from)}</span>: v{latest.v}, terjadwal</> : 'Tidak ada' },
              { label: 'Dicatat', value: <span className="num">{cur.recorded.by}, {dateTime(cur.recorded.at)}</span> },
            ]}
          />
          <ParamList params={cur.params} />
          {cur.note && <p className="mt-3 text-xs text-muted-foreground">{cur.note}</p>}
        </Panel>

        {stage !== 'none' && (
          <Panel title={stage === 'published' ? `v${shownV} diterbitkan` : `Versi baru v${shownV}`} description="Setiap perubahan pada kandidat membuat revisi baru dan membatalkan tinjauan serta masa tunggu.">
            <Steps stage={stage} />

            {stage === 'edit' && (
              <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!formProblem) setStage('test'); }}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Mulai berlaku" htmlFor="from" hint={from < TODAY ? 'Tanggal lampau: dokumen terposting dibandingkan dan dikoreksi lewat penyesuaian, tidak ditimpa.' : 'Tanggal sipil Indonesia, termasuk hari itu.'}>
                    <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="num h-9 w-48 bg-card" />
                  </Field>
                  <Field label="Instrumen dan pasal" htmlFor="source-label"><Input id="source-label" value={source.label} onChange={(e) => setSource({ ...source, label: e.target.value })} placeholder={latest.source.label} className="h-9 bg-card" /></Field>
                  <Field label="URL sumber resmi" htmlFor="source-url"><Input id="source-url" type="url" value={source.url} onChange={(e) => setSource({ ...source, url: e.target.value })} placeholder="https://jdih.kemenkeu.go.id/…" className="h-9 bg-card" /></Field>
                  <Field label="Catatan perubahan" htmlFor="note" hint="Ditampilkan ke perusahaan di pemberitahuan Aturan pajak berubah."><Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="bg-card" /></Field>
                </div>
                <div className="border-t pt-4">
                  <h3 className="mb-3 text-sm font-semibold">Parameter</h3>
                  <ParamEditor params={params} onChange={setParams} />
                  <p className="mt-3 text-xs text-muted-foreground">Hanya isian bertipe untuk kalkulator {f.calculator}. Rumus bebas, skrip dan SQL tidak diterima; metode baru perlu kalkulator baru.</p>
                </div>
                {tried && formProblem && <p role="alert" className="text-sm text-destructive">{formProblem}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" className="h-9">Lanjut ke Uji contoh</Button>
                  <Button type="button" variant="outline" className="h-9" onClick={() => setStage('none')}>Buang kandidat</Button>
                </div>
              </form>
            )}

            {stage === 'test' && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">Contoh baku dengan nilai harapan dari sumber independen, dijalankan pada kandidat. Semua harus lulus sebelum dampak bisa dibandingkan.</p>
                <div className="relative overflow-x-auto rounded-md border">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th scope="col" className="py-2 pl-4 font-medium">Contoh</th>
                        <th scope="col" className="px-3 py-2 font-medium">Harapan</th>
                        <th scope="col" className="px-3 py-2 font-medium">Hasil kandidat</th>
                        <th scope="col" className="py-2 pr-4 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((r, i) => (
                        <tr key={r.input} className="border-b last:border-b-0">
                          <td className="py-2.5 pl-4">{r.input}</td>
                          <td className="px-3"><Input aria-label={`Harapan: ${r.input}`} value={r.expected} onChange={(e) => setExpected(expected.map((x, k) => (k === i ? e.target.value : x)))} className="num h-8 min-w-48 bg-card" /></td>
                          <td className="num px-3">{r.actual}</td>
                          <td className="pr-4">{r.pass ? <Pill tone="accent"><CheckCircle2 className="size-3" aria-hidden />Lulus</Pill> : <Pill tone="danger"><XCircle className="size-3" aria-hidden />Gagal</Pill>}</td>
                        </tr>
                      ))}
                      <tr>
                        <td className="py-2.5 pl-4">Batas tanggal: {date(addDays(from, -1))} dan {date(from)}</td>
                        <td className="px-3">v{latest.v}, lalu v{nextV}</td>
                        <td className="px-3">{boundaryOk ? `v${latest.v}, lalu v${nextV}` : '—'}</td>
                        <td className="pr-4">{boundaryOk ? <Pill tone="accent"><CheckCircle2 className="size-3" aria-hidden />Lulus</Pill> : <Pill tone="danger">Gagal</Pill>}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                {!allPass && <Notice tone="danger">Ada contoh yang gagal. Penerbitan diblokir dan otomasi aturan ini ditahan bila kandidat dipaksakan. Perbaiki parameter, atau ganti nilai harapan hanya bila sumber independennya berubah.</Notice>}
                <div className="flex flex-wrap gap-2">
                  <Button className="h-9" disabled={!allPass} onClick={() => setStage('impact')}>Lanjut ke Bandingkan dampak</Button>
                  <Button variant="outline" className="h-9" onClick={() => setStage('edit')}>Kembali ke Buat versi</Button>
                </div>
              </div>
            )}

            {stage === 'impact' && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">Aturan lama dan kandidat dijalankan pada draf dan cuplikan terposting yang didukung. Hanya angka agregat; operator tidak melihat dokumen perusahaan. Setiap perusahaan melihat selisih per dokumennya sendiri.</p>
                <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
                  {[
                    ['Perusahaan dengan draf terdampak', impact.companies],
                    ['Draf terdampak', impact.drafts],
                    ['Masa terposting untuk dibandingkan', impact.periods],
                    ['Kasus tidak diketahui', impact.unknown],
                  ].map(([l, v]) => (
                    <div key={l} className="bg-card p-4">
                      <dt className="text-xs text-muted-foreground">{l}</dt>
                      <dd className="num mt-1 text-xl font-semibold">{v}</dd>
                    </div>
                  ))}
                </dl>
                {!changed && <p className="text-sm text-muted-foreground">Parameter sama dengan v{latest.v}; hanya tanggal dan sumber yang berubah, jadi tidak ada selisih hasil.</p>}
                <div className="grid gap-4 border-t pt-4 lg:grid-cols-2">
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">Dengan peninjau kedua</h3>
                    <p className="text-sm text-muted-foreground">Nadia Putri meninjau kandidat tersegel, sumber dan contohnya. Setelah disetujui, Anda menerbitkan tanpa masa tunggu.</p>
                    <Button variant="outline" className="h-9" onClick={() => { setStage('review'); fakeAdminSave('Kandidat diajukan ke Nadia Putri.'); }}>Ajukan tinjauan</Button>
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">Terbitkan sendiri</h3>
                    <p className="text-sm text-muted-foreground">Tanpa peninjau: masukkan kata sandi, lalu masa tunggu 24 jam sejak revisi terakhir sebelum bisa diterbitkan.</p>
                    <ConfirmAction
                      allowed={{ ok: true }}
                      label="Mulai masa tunggu"
                      title="Terbitkan tanpa peninjau?"
                      description="Contoh dan dampak di atas dicatat bersama hash kandidat. Masa tunggu 24 jam dimulai sekarang; mengubah kandidat memulai ulang."
                      confirmLabel="Mulai masa tunggu"
                      stepUp
                      onConfirm={() => { setCoolStart(Date.now()); setNow(Date.now()); setStage('cooling'); }}
                    />
                  </div>
                </div>
                <Button variant="ghost" className="h-9" onClick={() => setStage('edit')}>Kembali ke Buat versi</Button>
              </div>
            )}

            {stage === 'review' && (
              <div className="space-y-4">
                <Notice tone="info" icon={Clock}>Menunggu tinjauan Nadia Putri sejak {dateTime(DEMO_NOW)}. Peninjau hanya melihat pustaka dan contoh sintetis, bukan data perusahaan.</Notice>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" className="h-9 border-dashed" onClick={() => setStage('approved')}>Demo: setujui sebagai Nadia Putri</Button>
                  <Button variant="ghost" className="h-9" onClick={() => setStage('edit')}>Ubah kandidat</Button>
                </div>
              </div>
            )}

            {(stage === 'approved' || stage === 'cooling') && (
              <div className="space-y-4">
                {stage === 'approved' ? (
                  <Notice tone="info" icon={CheckCircle2}>Disetujui Nadia Putri untuk revisi ini. Penerbitan tetap meminta kata sandi.</Notice>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-warning">
                    <Clock className="size-5 shrink-0" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">Masa tunggu 24 jam</p>
                      <p className="text-sm">Bisa diterbitkan mulai {dateTime(coolEndsDemo)} WIB. Mengubah kandidat memulai ulang masa tunggu.</p>
                    </div>
                    <p className="num text-2xl font-semibold tracking-tight" role="timer" aria-live="off" aria-label="Sisa masa tunggu">{remaining > 0 ? clock(remaining) : 'Selesai'}</p>
                  </div>
                )}
                <div className="flex flex-wrap items-start gap-2">
                  <ConfirmAction
                    allowed={stage === 'cooling' && remaining > 0 ? { ok: false, reason: `Masa tunggu berakhir ${dateTime(coolEndsDemo)} WIB. Gunakan jalur cepat hanya untuk tenggat undang-undang yang lebih awal.` } : { ok: true }}
                    label="Terbitkan"
                    title={`Terbitkan v${nextV}, mulai berlaku ${date(from)}?`}
                    description="Aturan, jejak audit dan pemberitahuan Aturan pajak berubah diterbitkan bersama. Perusahaan mewarisi versi ini menurut tanggal berlaku."
                    confirmLabel="Terbitkan"
                    stepUp
                    onConfirm={() => publish(stage === 'approved' ? 'Ditinjau Nadia Putri' : 'Diterbitkan sendiri setelah masa tunggu 24 jam')}
                  />
                  {stage === 'cooling' && remaining > 0 && (
                    <>
                      <Button variant="outline" className="h-9" onClick={() => { setFastTried(false); setFastForm({ deadline: '', reason: '' }); setFast(true); }}>Jalur cepat</Button>
                      <Button variant="outline" className="h-9 border-dashed" onClick={() => setCoolStart(Date.now() - COOLING_MS)}>Demo: lewati 24 jam</Button>
                    </>
                  )}
                  <Button variant="ghost" className="h-9" onClick={() => setStage('edit')}>Ubah kandidat</Button>
                </div>
              </div>
            )}

            {stage === 'published' && (
              <div className="space-y-3">
                <Notice tone="info" icon={BellRing}>
                  v{shownV} terjadwal mulai berlaku {date(from)}. {notified ? <>Pemberitahuan <span className="font-medium">Aturan pajak berubah</span> dikirim di aplikasi ke {notified} perusahaan terdampak beserta Admin-nya.</> : 'Hasil perhitungan tidak berubah, jadi tidak ada pemberitahuan yang dikirim.'}
                </Notice>
                {expedited && <Notice>Jalur cepat: tenggat {date(expedited.deadline)}. Alasan: {expedited.reason}. Cek ulang wajib pada hari kerja berikutnya, {date(addDays(TODAY, 1))}.</Notice>}
              </div>
            )}
          </Panel>
        )}

        <Panel title="Riwayat versi" description="Mulai berlaku termasuk hari itu; berakhir sehari sebelum versi berikutnya. Versi yang diterbitkan tidak pernah diubah.">
          <VersionHistory versions={all} next={published.length ? undefined : f.next} current={cur.v} />
        </Panel>
      </div>

      <Dialog open={fast} onOpenChange={setFast}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Terbitkan lewat jalur cepat</DialogTitle>
            <DialogDescription>Hanya bila tenggat undang-undang jatuh sebelum masa tunggu berakhir. Tenggat dan alasan dicatat, dan aturan wajib dicek ulang pada hari kerja berikutnya.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Tenggat menurut peraturan" htmlFor="fast-deadline"><Input id="fast-deadline" type="date" value={fastForm.deadline} onChange={(e) => setFastForm({ ...fastForm, deadline: e.target.value })} className="num h-9 w-48 bg-card" /></Field>
            <Field label="Alasan" htmlFor="fast-reason"><Textarea id="fast-reason" rows={3} value={fastForm.reason} onChange={(e) => setFastForm({ ...fastForm, reason: e.target.value })} className="bg-card" /></Field>
            {fastTried && fastProblem && <p role="alert" className="text-sm text-destructive">{fastProblem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFast(false)}>Batal</Button>
            <Button onClick={() => { setFastTried(true); if (fastProblem) return; setFast(false); setExpedited({ deadline: fastForm.deadline, reason: fastForm.reason.trim() }); publish(`Jalur cepat: tenggat ${date(fastForm.deadline)}, ${fastForm.reason.trim()}`); }}>Terbitkan sekarang</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
