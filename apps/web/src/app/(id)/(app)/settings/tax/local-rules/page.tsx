'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CalendarClock, CheckCircle2, Info, Replace } from 'lucide-react';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { EmptyState, Facts, GuardedButton, Notice, PageHeader, Panel, Pill, Segmented } from '@/components/kit';
import { ParamList } from '@/components/rule-views';
import { actorById, roleLabel } from '@/lib/demo-data';
import { appendTrail, update, useStore, type LocalRuleState } from '@/lib/demo-store';
import { date } from '@/lib/format';
import { LOCAL_STATE_LABEL, localRule as r, reconciliationItems } from '@/lib/tax-rules';

const TONE: Record<LocalRuleState, 'warning' | 'neutral' | 'accent' | 'muted'> = { draft: 'warning', pending: 'neutral', scheduled: 'neutral', active: 'accent', superseded: 'muted' };

/** Audit timeline up to the demo state; the solo scenario replaces the approval with self-approval. */
function events(state: LocalRuleState, solo: boolean) {
  const author = solo ? 'Andi Pratama' : 'Maya Kusuma';
  const all = [
    { at: '2026-12-28T09:10', who: author, what: 'Draf r1 dibuat', note: 'Alasan, instrumen, cakupan dan contoh batas diisi.' },
    { at: '2026-12-28T09:40', who: author, what: 'Diajukan untuk persetujuan' },
    ...(solo ? [] : [{ at: '2026-12-28T13:05', who: 'Rina Wijaya', what: 'Dikembalikan untuk diperbaiki', note: 'Cakupan belum menyebut tenggat faktur tidak bergeser.' }]),
    ...(solo ? [] : [{ at: '2026-12-28T14:00', who: author, what: 'Draf r2 diajukan ulang', note: 'Tinjauan sebelumnya batal karena isi berubah.' }]),
    { at: '2026-12-29T08:30', who: 'Andi Pratama', what: solo ? 'Disahkan sendiri sebagai pemilik' : 'Versi r2 disetujui', note: solo ? 'Tidak ada pemilik lain atau Penutup Buku aktif. Pemilik diberi tahu di aplikasi.' : 'Dengan MFA ulang.' },
    { at: '2027-01-15T00:00', who: 'Sistem', what: 'Berlaku' },
    { at: '2026-12-30T16:00', who: 'Sistem', what: 'Digantikan oleh aturan resmi', note: 'Kalender pajak 2027 dari pustaka menutup tanggal dan cakupan yang sama.' },
  ];
  const upto = { draft: 1, pending: solo ? 2 : 4, scheduled: solo ? 3 : 5, active: solo ? 4 : 6, superseded: solo ? 5 : 7 }[state];
  return state === 'superseded' ? [...all.slice(0, upto - 2), all[all.length - 1]] : all.slice(0, upto);
}

export default function LocalRulesPage() {
  const { company, role, actorId, isOwner, fakeSave } = useDemo();
  const state = useStore().localRule;
  const [solo, setSolo] = useState(false);
  const set = (s: LocalRuleState, msg: string, reason?: string) => {
    update(() => ({ localRule: s }));
    appendTrail(company.id, { actor: actorId, role, action: 'SETTINGS', target: r.id, summary: msg, reason });
    fakeSave(undefined, msg);
  };
  const authorId = solo ? 'andi' : 'maya';
  const author = actorById(authorId);
  const isAuthor = actorId === authorId && role === 'manager';
  const authorOnly = isAuthor ? { ok: true } : { ok: false, reason: `Hanya penyusunnya (${author.name}, Admin) yang dapat melakukan ini.` };
  const approve = solo
    ? { ok: false, reason: 'Tidak ada pemberi persetujuan lain yang aktif. Pemilik memakai Sahkan sendiri sebagai pemilik.' }
    : isAuthor
      ? { ok: false, reason: 'Penyusun tidak dapat menyetujui versinya sendiri, meski memegang peran lain.' }
      : isOwner || role === 'closer'
        ? { ok: true }
        : { ok: false, reason: `Hanya pemilik bisnis atau Penutup Buku yang dapat menyetujui. Anda ${roleLabel(role)}${role === 'manager' ? ' (bukan pemilik)' : ''}.` };
  const selfApprove = !solo
    ? { ok: false, reason: 'Ada pemberi persetujuan lain yang aktif; versi harus disetujui orang lain.' }
    : isOwner && isAuthor
      ? { ok: true }
      : { ok: false, reason: 'Hanya pemilik bisnis yang menyusun versi ini yang dapat mengesahkannya sendiri.' };

  const history = events(state, solo).map((e, i) => ({
    v: i + 1,
    at: e.at,
    actor: e.who,
    action: e.what,
    reason: e.note,
    values: { Status: e.what, Revisi: i >= 3 && !solo ? 'r2' : 'r1', 'Mulai berlaku': date(r.from), Cakupan: r.scope },
  }));

  return (
    <>
      <PageHeader
        back={{ href: '/settings/tax', label: 'Pajak & PKP' }}
        title="Aturan khusus perusahaan"
        description="Hanya untuk celah: peraturan baru mengubah nilai yang didukung, tetapi pustaka resmi belum menutup tanggal dan cakupannya. Sengketa atas versi resmi diajukan ke tim Aequitas. Aturan resmi yang menutup celah otomatis menggantikannya."
        actions={company.hasData ? <HistoryButton key={`${state}-${solo}`} record={`${r.id} ${r.title}`} versions={history} restore={{ ok: false, reason: 'Aturan khusus tidak dipulihkan; buat draf baru bila celah masih ada.' }} onRestore={(m) => fakeSave(undefined, m)} /> : undefined}
      />

      {!company.hasData ? (
        <div className="rounded-lg border bg-card">
          <EmptyState title="Belum ada aturan khusus">{company.name} memakai pustaka resmi untuk semua aturan. Aturan khusus hanya dibuat bila ada celah yang dibuktikan dengan peraturan baru.</EmptyState>
        </div>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed border-warning/50 bg-warning-soft/40 px-4 py-3">
            <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">Demo</span>
            <Segmented label="Kontrol demo: keadaan aturan khusus" value={state} onChange={(s) => update(() => ({ localRule: s }))} options={(Object.keys(LOCAL_STATE_LABEL) as LocalRuleState[]).map((s) => ({ id: s, label: LOCAL_STATE_LABEL[s] }))} />
            <Segmented label="Kontrol demo: pemberi persetujuan" value={solo ? 'solo' : 'other'} onChange={(v) => setSolo(v === 'solo')} options={[{ id: 'other', label: 'Ada pemberi persetujuan lain' }, { id: 'solo', label: 'Pemilik bekerja sendiri' }]} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-6">
              <Panel
                title={`${r.id} ${r.title}`}
                description={`Revisi r${solo ? 1 : r.revision}, disusun ${author.name}. Mengubah isi membuat revisi baru dan membatalkan persetujuan.`}
                action={<Pill tone={TONE[state]}>{LOCAL_STATE_LABEL[state]}</Pill>}
              >
                <Facts
                  className="mb-5"
                  items={[
                    { label: 'Alasan', value: r.reason },
                    { label: 'Instrumen dan pasal', value: r.instrument },
                    { label: 'Sumber', value: <a href={r.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">Salinan arsip dan tautan resmi</a> },
                    { label: 'Cakupan', value: r.scope },
                    { label: 'Mulai berlaku', value: <span className="num">{date(r.from)}</span> },
                    { label: 'Aturan pustaka', value: <Link href="/settings/tax" className="text-primary hover:underline">Hari libur dan cuti bersama</Link> },
                  ]}
                />
                <ParamList params={r.params} />
              </Panel>

              <Panel title="Contoh batas" description="Nilai harapan ditulis penyusun dari sumbernya; semua harus lulus sebelum diajukan." flush>
                <table className="w-full text-sm">
                  <tbody>
                    {r.cases.map((c) => (
                      <tr key={c.input} className="border-b last:border-b-0">
                        <td className="py-2.5 pl-5">{c.input}</td>
                        <td className="num px-3">{c.actual}</td>
                        <td className="pr-5 text-right"><Pill tone="accent"><CheckCircle2 className="size-3" aria-hidden />Lulus</Pill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>

              <Panel title="Pratinjau dampak" description="Tidak ada draf terdampak. Satu masa terposting (Desember 2026) punya tenggat yang berubah." flush>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pl-5 font-medium">Kewajiban</th>
                      <th scope="col" className="px-3 py-2 font-medium">Aturan resmi saat ini</th>
                      <th scope="col" className="py-2 pr-5 font-medium">Dengan aturan khusus</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.preview.map((p) => (
                      <tr key={p.what} className="border-b last:border-b-0">
                        <td className="py-2.5 pl-5">{p.what}</td>
                        <td className="num px-3 text-muted-foreground">{p.before}</td>
                        <td className="num pr-5 font-medium">{p.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            </div>

            <aside className="space-y-6">
              <Panel title="Langkah berikutnya">
                <div className="space-y-4">
                  {state === 'draft' && (
                    <>
                      <p className="text-sm text-muted-foreground">Draf belum dipakai di dokumen mana pun.</p>
                      <ConfirmAction allowed={authorOnly} label="Ajukan persetujuan" title="Ajukan untuk persetujuan?" description={solo ? 'Tidak ada pemberi persetujuan lain; sebagai pemilik Anda dapat mengesahkannya sendiri setelah diajukan.' : 'Pemilik bisnis atau Penutup Buku selain penyusun menyetujui revisi persis ini.'} confirmLabel="Ajukan" onConfirm={() => set('pending', `${r.id} diajukan untuk persetujuan.`)} />
                    </>
                  )}
                  {state === 'pending' && (
                    <>
                      <p className="text-sm text-muted-foreground">{solo ? 'Tidak ada pemilik lain atau Penutup Buku yang aktif.' : 'Menunggu pemilik bisnis (Andi Pratama) atau Penutup Buku (Rina Wijaya).'}</p>
                      <ConfirmAction allowed={approve} label="Setujui versi" title={`Setujui ${r.id} revisi r${r.revision}?`} description="Persetujuan menandatangani revisi persis ini. Versi menjadi Terjadwal dan berlaku pada tanggalnya." confirmLabel="Setujui versi" stepUp onConfirm={() => set('scheduled', `${r.id} disetujui; terjadwal ${date(r.from)}.`)} />
                      <ConfirmAction variant="outline" allowed={approve} label="Kembalikan untuk diperbaiki" title="Kembalikan ke penyusun?" description="Versi kembali menjadi draf. Tulis apa yang perlu diperbaiki." confirmLabel="Kembalikan" needReason onConfirm={(reason) => set('draft', `${r.id} dikembalikan untuk diperbaiki.`, reason)} />
                      <ConfirmAction variant="outline" allowed={authorOnly} label="Tarik pengajuan" title="Tarik pengajuan?" description="Versi kembali menjadi draf dan tidak menunggu persetujuan lagi." confirmLabel="Tarik pengajuan" onConfirm={() => set('draft', `Pengajuan ${r.id} ditarik.`)} />
                      {solo && (
                        <ConfirmAction
                          allowed={selfApprove}
                          label="Sahkan sendiri sebagai pemilik"
                          title="Sahkan sendiri sebagai pemilik?"
                          description="Hanya karena tidak ada pemberi persetujuan lain. Contoh dan pratinjau sudah lulus. Pengesahan sendiri dicatat tersendiri di jejak audit dan tidak memberi wewenang menyetujui dokumen."
                          confirmLabel="Sahkan sendiri"
                          needReason
                          stepUp
                          onConfirm={(reason) => set('scheduled', `${r.id} disahkan sendiri oleh pemilik; terjadwal ${date(r.from)}.`, reason)}
                        />
                      )}
                    </>
                  )}
                  {state === 'scheduled' && <Notice tone="info" icon={CalendarClock}>Berlaku {date(r.from)} untuk perusahaan ini saja. Dokumen yang memakainya menampilkan lencana Menggunakan aturan khusus perusahaan.</Notice>}
                  {state === 'active' && <Notice tone="info" icon={Info}>Berlaku sejak {date(r.from)}. Diperiksa ulang saat aktivasi dan setiap posting; begitu pustaka resmi menutup celah ini, aturan ini digantikan.</Notice>}
                  {state === 'superseded' && (
                    <>
                      <Notice icon={Replace}>{r.official}</Notice>
                      <p className="text-sm">Lencana tetap ada di cuplikan dokumen asli. Selisihnya masuk antrean Penutup Buku.</p>
                      <Link href="/settings/tax/reconciliation" className="inline-flex text-sm font-medium text-primary hover:underline">Perlu rekonsiliasi ({reconciliationItems.length})</Link>
                    </>
                  )}
                  {state !== 'superseded' && state !== 'draft' && state !== 'pending' && <GuardedButton variant="outline" allowed={{ ok: false, reason: 'Versi yang sudah disetujui tidak diubah. Buat draf baru bila celah masih ada.' }}>Ubah</GuardedButton>}
                </div>
              </Panel>

              <Panel title="Riwayat status" flush>
                <ol className="space-y-4 px-5 py-4">
                  {events(state, solo).map((e) => (
                    <li key={e.what + e.at} className="border-l pl-3">
                      <p className="text-sm font-medium">{e.what}</p>
                      <p className="num text-xs text-muted-foreground">{e.who}, {date(e.at)}</p>
                      {e.note && <p className="mt-0.5 text-xs text-muted-foreground">{e.note}</p>}
                    </li>
                  ))}
                </ol>
              </Panel>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
