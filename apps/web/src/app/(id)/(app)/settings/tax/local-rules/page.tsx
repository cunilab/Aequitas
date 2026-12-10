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
function events(state: LocalRuleState, solo: boolean, say: (key: 'settingsTaxLocalRules.draftR1Created') => string) {
  const t = say as unknown as (key: string) => string;
  const author = solo ? 'Andi Pratama' : 'Maya Kusuma';
  const all = [
    { at: '2026-12-28T09:10', who: author, what: t('settingsTaxLocalRules.draftR1Created'), note: t('settingsTaxLocalRules.theReasonInstrumentScopeBoundary') },
    { at: '2026-12-28T09:40', who: author, what: t('settingsTaxLocalRules.submittedForApproval') },
    ...(solo ? [] : [{ at: '2026-12-28T13:05', who: 'Rina Wijaya', what: t('settingsTaxLocalRules.returnedForRevision'), note: t('settingsTaxLocalRules.theScopeDoesNotYet') }]),
    ...(solo ? [] : [{ at: '2026-12-28T14:00', who: author, what: t('settingsTaxLocalRules.draftR2SubmittedAgain'), note: t('settingsTaxLocalRules.thePreviousReviewVoidBecause') }]),
    { at: '2026-12-29T08:30', who: 'Andi Pratama', what: solo ? t('settingsTaxLocalRules.approvedByTheOwnerAlone') : t('settingsTaxLocalRules.versionR2Approved'), note: solo ? t('settingsTaxLocalRules.thereNoOtherOwnerActive') : t('settingsTaxLocalRules.withMfaAgain') },
    { at: '2027-01-15T00:00', who: 'Sistem', what: t('settingsTaxLocalRules.inForce') },
    { at: '2026-12-30T16:00', who: 'Sistem', what: t('settingsTaxLocalRules.replacedByTheOfficialRule'), note: t('settingsTaxLocalRules.the2027TaxCalendarLibrary') },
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
  const authorOnly = isAuthor ? { ok: true } : { ok: false, reason: t('settingsTaxLocalRules.onlyPreparerAuthornameAdminCan', { authorName: author.name }) };
  const approve = solo
    ? { ok: false, reason: t('settingsTaxLocalRules.noOtherApproverActiveOwner') }
    : isAuthor
      ? { ok: false, reason: t('settingsTaxLocalRules.thePreparerCannotApproveTheir') }
      : isOwner || role === 'closer'
        ? { ok: true }
        : { ok: false, reason: t('settingsTaxLocalRules.onlyBusinessOwnerCloserCan', { roleName: roleLabel(t, role), notOwnerSuffix: role === 'manager' ? t('settingsTaxLocalRules.notOwnerSuffix') : '' }) };
  const selfApprove = !solo
    ? { ok: false, reason: t('settingsTaxLocalRules.anotherApproverActiveSomeoneElse') }
    : isOwner && isAuthor
      ? { ok: true }
      : { ok: false, reason: 'Hanya pemilik bisnis yang menyusun versi ini yang dapat mengesahkannya sendiri.' };

  const history = events(state, solo, t).map((e, i) => ({
    v: i + 1,
    at: e.at,
    actor: e.who,
    action: e.what,
    reason: e.note,
    values: { Status: e.what, Revisi: i >= 3 && !solo ? 'r2' : 'r1', [t('adminTaxRules.effectiveFrom')]: fmt.date(r.from), Cakupan: r.scope },
  }));

  return (
    <>
      <PageHeader
        back={{ href: '/settings/tax', label: t('taxWithholdingSlips.taxPkp') }}
        title={t('settingsTaxLocalRules.companyEmergencyRule')}
        description={t('settingsTaxLocalRules.onlyGapNewRegulationChanges')}
        actions={company.hasData ? <HistoryButton key={`${state}-${solo}`} record={`${r.id} ${r.title}`} versions={history} restore={{ ok: false, reason: t('settingsTaxLocalRules.aLocalRuleNotRestored') }} onRestore={(m) => fakeSave(undefined, m)} /> : undefined}
      />

      {!company.hasData ? (
        <div className="rounded-lg border bg-card">
          <EmptyState title={t('settingsTaxLocalRules.thereNoEmergencyRuleYet')}>{company.name} {t('settingsTaxLocalRules.usesOfficialLibraryEveryRule')}</EmptyState>
        </div>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed border-warning/50 bg-warning-soft/40 px-4 py-3">
            <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">{t('settingsTaxLocalRules.demo')}</span>
            <Segmented label={t('settingsTaxLocalRules.demoControlEmergencyRuleState')} value={state} onChange={(s) => update(() => ({ localRule: s }))} options={LOCAL_STATES.map((s) => ({ id: s, label: localStateLabel(t, s) }))} />
            <Segmented label={t('settingsTaxLocalRules.demoControlApprover')} value={solo ? 'solo' : 'other'} onChange={(v) => setSolo(v === 'solo')} options={[{ id: 'other', label: t('settingsTaxLocalRules.anotherApproverExists') }, { id: 'solo', label: t('settingsTaxLocalRules.ownerWorksAlone') }]} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-6">
              <Panel
                title={`${r.id} ${r.title}`}
                description={t('settingsTaxLocalRules.revisionRRevisionDraftedAuthorname', { revision: solo ? 1 : r.revision, authorName: author.name })}
                action={<Pill tone={TONE[state]}>{localStateLabel(t, state)}</Pill>}
              >
                <Facts
                  className="mb-5"
                  items={[
                    { label: t('adminTaxRulesCalendar.reason'), value: uiText(t, r.reason) },
                    { label: t('adminTaxRulesIdRuleDetail.instrumentAndArticle'), value: r.instrument },
                    { label: t('adminTaxRules.source'), value: <a href={r.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{t('settingsTaxLocalRules.archiveCopyOfficialLink')}</a> },
                    { label: t('settingsTaxLocalRules.scope'), value: uiText(t, r.scope) },
                    { label: t('adminTaxRules.effectiveFrom'), value: <span className="num">{fmt.date(r.from)}</span> },
                    { label: t('settingsTaxLocalRules.libraryRule'), value: <Link href="/settings/tax" className="text-primary hover:underline">{t('settingsTaxLocalRules.publicHolidaysAndCollectiveLeave')}</Link> },
                  ]}
                />
                <ParamList params={r.params} />
              </Panel>

              <Panel title={t('settingsTaxLocalRules.limitExample')} description={t('settingsTaxLocalRules.thePreparerWritesExpectedValues')} flush>
                <table className="w-full text-sm">
                  <tbody>
                    {r.cases.map((c) => (
                      <tr key={c.input} className="border-b last:border-b-0">
                        <td className="py-2.5 pl-5">{uiText(t, c.input)}</td>
                        <td className="num px-3">{uiText(t, c.actual)}</td>
                        <td className="pr-5 text-right"><Pill tone="accent"><CheckCircle2 className="size-3" aria-hidden />{t('settingsTaxLocalRules.passed')}</Pill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>

              <Panel title={t('settingsTaxLocalRules.impactPreview')} description={t('settingsTaxLocalRules.thereNoAffectedDraftsOne')} flush>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pl-5 font-medium">{t('settingsTaxLocalRules.obligation')}</th>
                      <th scope="col" className="px-3 py-2 font-medium">{t('settingsTaxLocalRules.currentOfficialRule')}</th>
                      <th scope="col" className="py-2 pr-5 font-medium">{t('settingsTaxLocalRules.withTheEmergencyRule')}</th>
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
              <Panel title={t('settingsTaxLocalRules.nextStep')}>
                <div className="space-y-4">
                  {state === 'draft' && (
                    <>
                      <p className="text-sm text-muted-foreground">{t('settingsTaxLocalRules.theDraftNotUsedAny')}</p>
                      <ConfirmAction allowed={authorOnly} label={t('settingsTaxLocalRules.submitForApproval')} title={t('settingsTaxLocalRules.confirmSubmitForApproval')} description={solo ? t('settingsTaxLocalRules.thereNoOtherApproverOwner') : t('settingsTaxLocalRules.theBusinessOwnerCloserOther')} confirmLabel={t('settingsTaxLocalRules.submit')} onConfirm={() => set('pending', t('settingsTaxLocalRules.ruleidWasSubmittedForApproval', { ruleId: r.id }))} />
                    </>
                  )}
                  {state === 'pending' && (
                    <>
                      <p className="text-sm text-muted-foreground">{solo ? t('settingsTaxLocalRules.thereNoOtherActiveOwner') : t('settingsTaxLocalRules.waitingBusinessOwnerAndiPratama')}</p>
                      <ConfirmAction allowed={approve} label={t('settingsTaxLocalRules.approveTheVersion')} title={t('settingsTaxLocalRules.confirmApproveRuleidRevisionRRevision', { ruleId: r.id, revision: r.revision })} description={t('settingsTaxLocalRules.approvalSignsExactRevisionVersion')} confirmLabel={t('settingsTaxLocalRules.approveTheVersion')} stepUp onConfirm={() => set('scheduled', t('settingsTaxLocalRules.ruleidWasApprovedScheduledEffectivedate', { ruleId: r.id, effectiveDate: fmt.date(r.from) }))} />
                      <ConfirmAction variant="outline" allowed={approve} label={t('settingsTaxLocalRules.sendBackToBeFixed')} title={t('settingsTaxLocalRules.confirmSendBackToThePreparer')} description={t('settingsTaxLocalRules.theVersionReturnsDraftWrite')} confirmLabel={t('settingsTaxLocalRules.restore')} needReason onConfirm={(reason) => set('draft', t('settingsTaxLocalRules.ruleidSentBackFixed', { ruleId: r.id }), reason)} />
                      <ConfirmAction variant="outline" allowed={authorOnly} label={t('settingsTaxLocalRules.withdrawTheSubmission')} title={t('settingsTaxLocalRules.confirmWithdrawTheSubmission')} description={t('settingsTaxLocalRules.theVersionReturnsDraftNo')} confirmLabel={t('settingsTaxLocalRules.withdrawTheSubmission')} onConfirm={() => set('draft', t('settingsTaxLocalRules.submissionRuleidWasWithdrawn', { ruleId: r.id }))} />
                      {solo && (
                        <ConfirmAction
                          allowed={selfApprove}
                          label={t('settingsTaxLocalRules.approveYourselfAsOwner')}
                          title={t('settingsTaxLocalRules.confirmApproveYourselfAsOwner')}
                          description={t('settingsTaxLocalRules.onlyBecauseThereNoOther')}
                          confirmLabel={t('settingsTaxLocalRules.selfApprove')}
                          needReason
                          stepUp
                          onConfirm={(reason) => set('scheduled', t('settingsTaxLocalRules.ruleidSelfApprovedOwnerScheduled', { ruleId: r.id, effectiveDate: fmt.date(r.from) }), reason)}
                        />
                      )}
                    </>
                  )}
                  {state === 'scheduled' && <Notice tone="info" icon={CalendarClock}>{t('settingsTaxLocalRules.inEffect')} {fmt.date(r.from)} {t('settingsTaxLocalRules.forCompanyOnlyDocumentUses')}</Notice>}
                  {state === 'active' && <Notice tone="info" icon={Info}>{t('settingsTaxLocalRules.effectiveFrom')} {fmt.date(r.from)}{t('settingsTaxLocalRules.recheckedOnActivationSuffix')}</Notice>}
                  {state === 'superseded' && (
                    <>
                      <Notice icon={Replace}>{uiText(t, r.official)}</Notice>
                      <p className="text-sm">{t('settingsTaxLocalRules.theBadgeStaysOriginalDocument')}</p>
                      <Link href="/settings/tax/reconciliation" className="inline-flex text-sm font-medium text-primary hover:underline">{t('settingsTaxLocalRules.needsReconciliation')}{reconciliationItems.length})</Link>
                    </>
                  )}
                  {state !== 'superseded' && state !== 'draft' && state !== 'pending' && <GuardedButton variant="outline" allowed={{ ok: false, reason: t('settingsTaxLocalRules.anApprovedVersionNotEdited') }}>{t('settingsTaxLocalRules.edit')}</GuardedButton>}
                </div>
              </Panel>

              <Panel title={t('settingsTaxLocalRules.statusHistory')} flush>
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
