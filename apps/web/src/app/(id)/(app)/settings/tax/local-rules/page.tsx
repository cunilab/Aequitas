'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CalendarClock, CheckCircle2, Info, Replace } from 'lucide-react';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { EmptyState, Facts, GuardedButton, Notice, PageHeader, Panel, Pill, Segmented } from '@/components/kit';
import { ParamList } from '@/components/rule-views';
import { actorById } from '@/lib/demo-data';
import { localStateLabel, roleLabel, uiText } from '@/i18n/labels';
import { appendTrail, update, useStore, type LocalRuleState } from '@/lib/demo-store';
import { date } from '@/lib/format';
import { LOCAL_STATES, localRule as r, reconciliationItems } from '@/lib/tax-rules';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const TONE: Record<LocalRuleState, 'warning' | 'neutral' | 'accent' | 'muted'> = { draft: 'warning', pending: 'neutral', scheduled: 'neutral', active: 'accent', superseded: 'muted' };

/** Audit timeline up to the demo state; the solo scenario replaces the approval with self-approval. */
function events(state: LocalRuleState, solo: boolean, say: (key: 'settingsTaxLocalRules.evt-draft') => string) {
  const t = say as unknown as (key: string) => string;
  const author = solo ? 'Andi Pratama' : 'Maya Kusuma';
  const all = [
    { at: '2026-12-28T09:10', who: author, what: t('settingsTaxLocalRules.evt-draft'), note: t('settingsTaxLocalRules.evt-draft-note') },
    { at: '2026-12-28T09:40', who: author, what: t('settingsTaxLocalRules.evt-submit') },
    ...(solo ? [] : [{ at: '2026-12-28T13:05', who: 'Rina Wijaya', what: t('settingsTaxLocalRules.evt-return'), note: t('settingsTaxLocalRules.evt-return-note') }]),
    ...(solo ? [] : [{ at: '2026-12-28T14:00', who: author, what: t('settingsTaxLocalRules.evt-resubmit'), note: t('settingsTaxLocalRules.evt-resubmit-note') }]),
    { at: '2026-12-29T08:30', who: 'Andi Pratama', what: solo ? t('settingsTaxLocalRules.evt-self') : t('settingsTaxLocalRules.evt-approved'), note: solo ? t('settingsTaxLocalRules.evt-self-note') : t('settingsTaxLocalRules.evt-approved-note') },
    { at: '2027-01-15T00:00', who: 'Sistem', what: t('settingsTaxLocalRules.evt-active') },
    { at: '2026-12-30T16:00', who: 'Sistem', what: t('settingsTaxLocalRules.evt-superseded'), note: t('settingsTaxLocalRules.evt-superseded-note') },
  ];
  const upto = { draft: 1, pending: solo ? 2 : 4, scheduled: solo ? 3 : 5, active: solo ? 4 : 6, superseded: solo ? 5 : 7 }[state];
  return state === 'superseded' ? [...all.slice(0, upto - 2), all[all.length - 1]] : all.slice(0, upto);
}

export default function LocalRulesPage() {
  const t = useTranslations();
  const fmt = useFormat();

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
  const authorOnly = isAuthor ? { ok: true } : { ok: false, reason: t('settingsTaxLocalRules.hanya-penyusunnya-p0-admin-yang-dapat-me', { p0: author.name }) };
  const approve = solo
    ? { ok: false, reason: t('settingsTaxLocalRules.tidak-ada-pemberi-persetujuan-lain-yang-ak') }
    : isAuthor
      ? { ok: false, reason: t('settingsTaxLocalRules.penyusun-tidak-dapat-menyetujui-versinya-s') }
      : isOwner || role === 'closer'
        ? { ok: true }
        : { ok: false, reason: t('settingsTaxLocalRules.hanya-pemilik-bisnis-atau-penutup-buku-y', { p0: roleLabel(t, role), p1: role === 'manager' ? t('settingsTaxLocalRules.bukan-pemilik') : '' }) };
  const selfApprove = !solo
    ? { ok: false, reason: t('settingsTaxLocalRules.ada-pemberi-persetujuan-lain-yang-aktif-ve') }
    : isOwner && isAuthor
      ? { ok: true }
      : { ok: false, reason: 'Hanya pemilik bisnis yang menyusun versi ini yang dapat mengesahkannya sendiri.' };

  const history = events(state, solo, t).map((e, i) => ({
    v: i + 1,
    at: e.at,
    actor: e.who,
    action: e.what,
    reason: e.note,
    values: { Status: e.what, Revisi: i >= 3 && !solo ? 'r2' : 'r1', [t('adminTaxRules.mulai-berlaku')]: fmt.date(r.from), Cakupan: r.scope },
  }));

  return (
    <>
      <PageHeader
        back={{ href: '/settings/tax', label: t('taxWithholdingSlips.pajak-pkp') }}
        title={t('settingsTaxLocalRules.aturan-khusus-perusahaan')}
        description={t('settingsTaxLocalRules.hanya-untuk-celah-peraturan-baru-mengubah-')}
        actions={company.hasData ? <HistoryButton key={`${state}-${solo}`} record={`${r.id} ${r.title}`} versions={history} restore={{ ok: false, reason: t('settingsTaxLocalRules.aturan-khusus-tidak-dipulihkan-buat-draf-b') }} onRestore={(m) => fakeSave(undefined, m)} /> : undefined}
      />

      {!company.hasData ? (
        <div className="rounded-lg border bg-card">
          <EmptyState title={t('settingsTaxLocalRules.belum-ada-aturan-khusus')}>{company.name} {t('settingsTaxLocalRules.memakai-pustaka-resmi-untuk-semua-aturan-a')}</EmptyState>
        </div>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed border-warning/50 bg-warning-soft/40 px-4 py-3">
            <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">{t('settingsTaxLocalRules.demo')}</span>
            <Segmented label={t('settingsTaxLocalRules.kontrol-demo-keadaan-aturan-khusus')} value={state} onChange={(s) => update(() => ({ localRule: s }))} options={LOCAL_STATES.map((s) => ({ id: s, label: localStateLabel(t, s) }))} />
            <Segmented label={t('settingsTaxLocalRules.kontrol-demo-pemberi-persetujuan')} value={solo ? 'solo' : 'other'} onChange={(v) => setSolo(v === 'solo')} options={[{ id: 'other', label: t('settingsTaxLocalRules.ada-pemberi-persetujuan-lain') }, { id: 'solo', label: t('settingsTaxLocalRules.pemilik-bekerja-sendiri') }]} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-6">
              <Panel
                title={`${r.id} ${r.title}`}
                description={t('settingsTaxLocalRules.revisi-r-p0-disusun-p1-mengubah-isi-memb', { p0: solo ? 1 : r.revision, p1: author.name })}
                action={<Pill tone={TONE[state]}>{localStateLabel(t, state)}</Pill>}
              >
                <Facts
                  className="mb-5"
                  items={[
                    { label: t('adminTaxRulesCalendar.alasan'), value: uiText(t, r.reason) },
                    { label: t('adminTaxRulesIdRuleDetail.instrumen-dan-pasal'), value: r.instrument },
                    { label: t('adminTaxRules.sumber'), value: <a href={r.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{t('settingsTaxLocalRules.salinan-arsip-dan-tautan-resmi')}</a> },
                    { label: t('settingsTaxLocalRules.cakupan'), value: uiText(t, r.scope) },
                    { label: t('adminTaxRules.mulai-berlaku'), value: <span className="num">{fmt.date(r.from)}</span> },
                    { label: t('settingsTaxLocalRules.aturan-pustaka'), value: <Link href="/settings/tax" className="text-primary hover:underline">{t('settingsTaxLocalRules.hari-libur-dan-cuti-bersama')}</Link> },
                  ]}
                />
                <ParamList params={r.params} />
              </Panel>

              <Panel title={t('settingsTaxLocalRules.contoh-batas')} description={t('settingsTaxLocalRules.nilai-harapan-ditulis-penyusun-dari-sumber')} flush>
                <table className="w-full text-sm">
                  <tbody>
                    {r.cases.map((c) => (
                      <tr key={c.input} className="border-b last:border-b-0">
                        <td className="py-2.5 pl-5">{uiText(t, c.input)}</td>
                        <td className="num px-3">{uiText(t, c.actual)}</td>
                        <td className="pr-5 text-right"><Pill tone="accent"><CheckCircle2 className="size-3" aria-hidden />{t('settingsTaxLocalRules.lulus')}</Pill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>

              <Panel title={t('settingsTaxLocalRules.pratinjau-dampak')} description={t('settingsTaxLocalRules.tidak-ada-draf-terdampak-satu-masa-terpost')} flush>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pl-5 font-medium">{t('settingsTaxLocalRules.kewajiban')}</th>
                      <th scope="col" className="px-3 py-2 font-medium">{t('settingsTaxLocalRules.aturan-resmi-saat-ini')}</th>
                      <th scope="col" className="py-2 pr-5 font-medium">{t('settingsTaxLocalRules.dengan-aturan-khusus')}</th>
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
              <Panel title={t('settingsTaxLocalRules.langkah-berikutnya')}>
                <div className="space-y-4">
                  {state === 'draft' && (
                    <>
                      <p className="text-sm text-muted-foreground">{t('settingsTaxLocalRules.draf-belum-dipakai-di-dokumen-mana-pun')}</p>
                      <ConfirmAction allowed={authorOnly} label={t('settingsTaxLocalRules.ajukan-persetujuan')} title={t('settingsTaxLocalRules.ajukan-untuk-persetujuan')} description={solo ? t('settingsTaxLocalRules.tidak-ada-pemberi-persetujuan-lain-sebagai') : t('settingsTaxLocalRules.pemilik-bisnis-atau-penutup-buku-selain-pe')} confirmLabel={t('settingsTaxLocalRules.ajukan')} onConfirm={() => set('pending', t('settingsTaxLocalRules.p0-diajukan-untuk-persetujuan', { p0: r.id }))} />
                    </>
                  )}
                  {state === 'pending' && (
                    <>
                      <p className="text-sm text-muted-foreground">{solo ? t('settingsTaxLocalRules.tidak-ada-pemilik-lain-atau-penutup-buku-y') : t('settingsTaxLocalRules.menunggu-pemilik-bisnis-andi-pratama-atau-')}</p>
                      <ConfirmAction allowed={approve} label={t('settingsTaxLocalRules.setujui-versi')} title={t('settingsTaxLocalRules.setujui-p0-revisi-r-p1', { p0: r.id, p1: r.revision })} description={t('settingsTaxLocalRules.persetujuan-menandatangani-revisi-persis-i')} confirmLabel={t('settingsTaxLocalRules.setujui-versi')} stepUp onConfirm={() => set('scheduled', t('settingsTaxLocalRules.p0-disetujui-terjadwal-p1', { p0: r.id, p1: fmt.date(r.from) }))} />
                      <ConfirmAction variant="outline" allowed={approve} label={t('settingsTaxLocalRules.kembalikan-untuk-diperbaiki')} title={t('settingsTaxLocalRules.kembalikan-ke-penyusun')} description={t('settingsTaxLocalRules.versi-kembali-menjadi-draf-tulis-apa-yang-')} confirmLabel={t('settingsTaxLocalRules.kembalikan')} needReason onConfirm={(reason) => set('draft', t('settingsTaxLocalRules.p0-dikembalikan-untuk-diperbaiki', { p0: r.id }), reason)} />
                      <ConfirmAction variant="outline" allowed={authorOnly} label={t('settingsTaxLocalRules.tarik-pengajuan')} title={t('settingsTaxLocalRules.tarik-pengajuan-2')} description={t('settingsTaxLocalRules.versi-kembali-menjadi-draf-dan-tidak-menun')} confirmLabel={t('settingsTaxLocalRules.tarik-pengajuan')} onConfirm={() => set('draft', t('settingsTaxLocalRules.pengajuan-p0-ditarik', { p0: r.id }))} />
                      {solo && (
                        <ConfirmAction
                          allowed={selfApprove}
                          label={t('settingsTaxLocalRules.sahkan-sendiri-sebagai-pemilik')}
                          title={t('settingsTaxLocalRules.sahkan-sendiri-sebagai-pemilik-2')}
                          description={t('settingsTaxLocalRules.hanya-karena-tidak-ada-pemberi-persetujuan')}
                          confirmLabel={t('settingsTaxLocalRules.sahkan-sendiri')}
                          needReason
                          stepUp
                          onConfirm={(reason) => set('scheduled', t('settingsTaxLocalRules.p0-disahkan-sendiri-oleh-pemilik-terjadw', { p0: r.id, p1: fmt.date(r.from) }), reason)}
                        />
                      )}
                    </>
                  )}
                  {state === 'scheduled' && <Notice tone="info" icon={CalendarClock}>{t('settingsTaxLocalRules.berlaku')} {fmt.date(r.from)} {t('settingsTaxLocalRules.untuk-perusahaan-ini-saja-dokumen-yang-mem')}</Notice>}
                  {state === 'active' && <Notice tone="info" icon={Info}>{t('settingsTaxLocalRules.berlaku-sejak')} {fmt.date(r.from)}{t('settingsTaxLocalRules.diperiksa-ulang-saat-aktivasi-dan-setiap-p')}</Notice>}
                  {state === 'superseded' && (
                    <>
                      <Notice icon={Replace}>{uiText(t, r.official)}</Notice>
                      <p className="text-sm">{t('settingsTaxLocalRules.lencana-tetap-ada-di-cuplikan-dokumen-asli')}</p>
                      <Link href="/settings/tax/reconciliation" className="inline-flex text-sm font-medium text-primary hover:underline">{t('settingsTaxLocalRules.perlu-rekonsiliasi')}{reconciliationItems.length})</Link>
                    </>
                  )}
                  {state !== 'superseded' && state !== 'draft' && state !== 'pending' && <GuardedButton variant="outline" allowed={{ ok: false, reason: t('settingsTaxLocalRules.versi-yang-sudah-disetujui-tidak-diubah-bu') }}>{t('settingsTaxLocalRules.ubah')}</GuardedButton>}
                </div>
              </Panel>

              <Panel title={t('settingsTaxLocalRules.riwayat-status')} flush>
                <ol className="space-y-4 px-5 py-4">
                  {events(state, solo, t).map((e) => (
                    <li key={e.what + e.at} className="border-l pl-3">
                      <p className="text-sm font-medium">{e.what}</p>
                      <p className="num text-xs text-muted-foreground">{e.who}, {fmt.date(e.at)}</p>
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
