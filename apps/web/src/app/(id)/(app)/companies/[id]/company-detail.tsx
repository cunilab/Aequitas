'use client';

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { useState } from 'react';
import { Crown, Eye, FileDown, KeyRound, ShieldCheck, UserRoundCog } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { areaLabel, grantScope, SeatCount, SubscriptionPill } from '@/components/account-views';
import { supportAreaLabel } from '@/i18n/labels';
import { Choice } from '@/components/choice';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { Facts, GuardedButton, Notice, PageHeader, Panel, Segmented } from '@/components/kit';
import { actorById, companies, operators, SUPPORT_AREAS } from '@/lib/demo-data';
import {
  acceptTransfer,
  appendTrail,
  areaRecords,
  demoGrant,
  demoIso,
  grantNow,
  operatorName,
  plusHours,
  seatsUsed,
  setGrantStatus,
  update,
  useGrant,
  useStore,
  type Grant,
  type GrantForm,
} from '@/lib/demo-store';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const SUB_NOTE = {
  active: 'Dibayar sampai 31 Des 2026. Tagihan berikutnya jatuh tempo 1 Jan 2027.',
  past_due: 'Jatuh tempo 28 Des 2026. Masa tenggang 7 hari sampai 4 Jan 2027; pekerjaan tetap normal sampai saat itu.',
  suspended: 'Buku hanya bisa dibaca. Hanya pemilik bisnis dan Auditor yang dapat masuk; pemilik dapat membuat ekspor lengkap.',
  ended: 'Tidak ada yang bisa memposting. Pemilik bisnis memakai portal ekspor selama masa retensi.',
};

const LIMITS_KEY = 'companiesIdCompanyDetail.readOnlyOneAreaNpwp' as const;

/**
 * "Beri akses dukungan" (proactive: operator, one area, optional records, reason, 1 to 24 hours) or
 * "Persempit" a request: same operator and area, records a subset, hours at most as requested. Then MFA.
 */
function GrantDialog({ open, onOpenChange, request, companyId, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; request?: Grant; companyId: string; onDone: (g: GrantForm) => void }) {
  const t = useTranslations();

  const [step, setStep] = useState<'form' | 'mfa'>('form');
  const [operator, setOperator] = useState<string | null>(request?.operator ?? null);
  const [area, setArea] = useState<string | null>(request?.area ?? null);
  const [records, setRecords] = useState<string[]>(request?.records ?? []);
  const [reason, setReason] = useState(request?.reason ?? '');
  const [hours, setHours] = useState(String(request?.hours ?? 1));
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const maxHours = request?.hours ?? 24;
  const h = Number(hours);
  const all = area ? areaRecords(companyId, area) : [];
  const choices = request?.records.length ? all.filter((r) => request.records.includes(r.id)) : all;
  const problem = !operator
    ? { field: 'operator', text: 'Pilih anggota tim Aequitas.' }
    : !area
      ? { field: 'area', text: 'Pilih satu area.' }
      : !Number.isInteger(h) || h < 1 || h > maxHours
        ? { field: 'hours', text: request ? t('companiesIdCompanyDetail.duration1MaxhoursHoursNot', { maxHours: maxHours }) : 'Durasi 1 sampai 24 jam.' }
        : reason.trim().length < 5
          ? { field: 'reason', text: t('confirm.writeReasonLeast5Characters') }
          : null;
  const err = (field: string) => (tried && problem?.field === field ? { 'aria-invalid': true as const, 'aria-describedby': 'grant-error' } : {});
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setStep('form'); setTried(false); setCode(''); } };
  const form = { operator: operator!, area: area!, records, reason: reason.trim(), hours: h };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{request ? t('companiesIdCompanyDetail.narrowTheAccessRequest') : t('companiesIdCompanyDetail.grantSupportAccess')}</DialogTitle>
          <DialogDescription>
            {step === 'mfa'
              ? t('companiesIdCompanyDetail.confirmAuthenticatorCodeGrantAccess')
              : request
                ? t('companiesIdCompanyDetail.youCanOnlyNarrowTeam')
                : t('companiesIdCompanyDetail.accessEndsTimeYouCan')}
          </DialogDescription>
        </DialogHeader>
        {step === 'form' ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="grant-operator" className="text-sm font-medium">{t('companiesIdCompanyDetail.aequitasTeamMember')}</label>
              <Choice id="grant-operator" value={operator} onChange={setOperator} options={operators.map((o) => ({ value: o.id, label: o.name, disabled: !!request && o.id !== request.operator }))} {...err('operator')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="grant-area" className="text-sm font-medium">{t('companiesIdCompanyDetail.areaOneOnly')}</label>
              <Choice id="grant-area" value={area} onChange={(v) => { setArea(v); setRecords([]); }} options={SUPPORT_AREAS.map((a) => ({ value: a.value, label: supportAreaLabel(t, a.value), disabled: !!request && a.value !== request.area }))} {...err('area')} />
            </div>
            {area && (
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">{t('companiesIdCompanyDetail.specificRecordsOptional')}</legend>
                <p className="text-xs text-muted-foreground">{records.length ? t('companiesIdCompanyDetail.recordcountRecordsSelectedOnlyRecords', { recordCount: records.length }) : t('companiesIdCompanyDetail.nothingIsSelectedFallbackscope', { fallbackScope: request?.records.length ? t('companiesIdCompanyDetail.recordsInTheRequest') : t('companiesIdCompanyDetail.allOfAreaname', { areaName: areaLabel(t, area) }) })}</p>
                {choices.length ? (
                  <div className="max-h-40 space-y-2 overflow-y-auto rounded-md border bg-card p-2.5">
                    {choices.map((r) => (
                      <label key={r.id} htmlFor={`grant-rec-${r.id}`} className="flex items-start gap-2.5 text-sm">
                        <Checkbox id={`grant-rec-${r.id}`} checked={records.includes(r.id)} onCheckedChange={(c) => setRecords(c ? [...records, r.id] : records.filter((x) => x !== r.id))} className="mt-0.5" />
                        <span><span className="num font-medium">{r.id}</span> <span className="text-muted-foreground">{r.label}</span></span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">{t('companiesIdCompanyDetail.thereNoRecordsAreaYet')}</p>
                )}
              </fieldset>
            )}
            <div className="space-y-1.5">
              <label htmlFor="grant-hours" className="text-sm font-medium">{t('companiesIdCompanyDetail.durationHours')}</label>
              <Input id="grant-hours" type="number" min={1} max={maxHours} step={1} value={hours} onChange={(e) => setHours(e.target.value)} className="num block h-9 w-28 bg-card" {...err('hours')} />
              <p className="text-xs text-muted-foreground">{request ? t('companiesIdCompanyDetail.atMostMaxhoursHoursRequested', { maxHours }) : t('companiesIdCompanyDetail.theDefault1HourMaximum')}</p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="grant-reason" className="text-sm font-medium">{t('companiesIdCompanyDetail.reasonRecordedAuditTrail')}</label>
              {request ? (
                <p id="grant-reason" className="rounded-md border bg-background px-3 py-2 text-sm">{request.reason}</p>
              ) : (
                <Textarea id="grant-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('companiesIdCompanyDetail.exampleAskHelpCheckingCash')} className="bg-card" {...err('reason')} />
              )}
            </div>
            <Notice tone="info" icon={Eye}>{t(LIMITS_KEY)}</Notice>
            {tried && problem && <p id="grant-error" className="text-sm text-destructive">{problem.text}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm">
              {operatorName(operator!)} {t('companiesIdCompanyDetail.canRead')} <span className="font-medium">{grantScope(t, form)}</span> {t('companiesIdCompanyDetail.during')} <span className="num font-medium">{h} {t('companiesIdCompanyDetail.hours')}</span>.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="grant-code" className="text-sm font-medium">{t('companiesIdCompanyDetail.authenticatorCode6Digits')}</label>
              <Input id="grant-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={tried && code.length !== 6 ? true : undefined} aria-describedby={tried && code.length !== 6 ? 'grant-code-error' : undefined} className="num block h-9 w-40 bg-card tracking-[0.3em]" />
              {tried && code.length !== 6 && <p id="grant-code-error" className="text-xs text-destructive">{t('companiesIdCompanyDetail.enter6DigitsAuthenticatorApp')}</p>}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => (step === 'mfa' ? (setStep('form'), setTried(false)) : close(false))}>{step === 'mfa' ? t('companiesIdCompanyDetail.back') : t('companiesIdCompanyDetail.cancel')}</Button>
          {step === 'form' ? (
            <Button
              onClick={() => {
                setTried(true);
                if (problem) return document.getElementById(`grant-${problem.field}`)?.focus();
                setTried(false);
                setStep('mfa');
              }}
            >
              {t('companiesIdCompanyDetail.continueToMfaConfirmation')} </Button>
          ) : (
            <Button onClick={() => { setTried(true); if (code.length !== 6) return document.getElementById('grant-code')?.focus(); close(false); onDone(form); }}>
              <ShieldCheck aria-hidden /> {t('companiesIdCompanyDetail.grantAccess')} </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SupportPanel() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, isOwner, actorId, fakeSave, opAllowed } = useDemo();
  const { grant, clock, until, entitled } = useGrant(company.id);
  const trail = useStore().trail[company.id] ?? [];
  const receipts = trail.filter((e) => e.receipt).reverse();
  const [grantOpen, setGrantOpen] = useState(false);
  const [narrowing, setNarrowing] = useState(false);
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: t('companiesIdCompanyDetail.onlyBusinessOwnerCanGrant') };
  const restricted = opAllowed('support');
  const grantAllowed = !ownerOnly.ok ? ownerOnly : !restricted.ok ? restricted : { ok: true };
  const shown = grant.status === 'revoked' ? 'none' : grant.status;
  const log = (summary: string, reason?: string) => appendTrail(company.id, { actor: actorId, role: 'manager', action: 'ACCESS', target: t('companiesIdCompanyDetail.supportAccess'), summary, reason });
  const give = (g: GrantForm, how: string) => {
    grantNow(company.id, g);
    log(t('companiesIdCompanyDetail.actionMfaOperatornameScopeRead', { action: how, operatorName: operatorName(g.operator), scope: grantScope(t, g), hours: g.hours }), g.reason);
    fakeSave(undefined, t('companiesIdCompanyDetail.accessScopeGrantedHoursHours', { scope: grantScope(t, g), hours: g.hours }));
  };

  return (
    <Panel
      title={t('companiesIdCompanyDetail.supportAccess')}
      description={t('companiesIdCompanyDetail.theAequitasTeamCanRead')}
      action={
        entitled && (
          <div className="flex items-center gap-2">
            <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">{t('companiesIdCompanyDetail.demo')}</span>
            <Segmented
              label={t('companiesIdCompanyDetail.demoControlSupportAccessState')}
              value={shown}
              onChange={(v) => demoGrant(company.id, v)}
              options={[{ id: 'none', label: t('companiesIdCompanyDetail.noRequest') }, { id: 'pending', label: t('companiesIdCompanyDetail.waiting') }, { id: 'active', label: t('profile.on') }, { id: 'expired', label: t('companiesIdCompanyDetail.expired') }]}
            />
          </div>
        )
      }
    >
      {!entitled && (
        <p className="text-sm text-muted-foreground">{t('companiesIdCompanyDetail.supportAccessNotAvailableWhile')}</p>
      )}

      {entitled && shown === 'none' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {grant.status === 'revoked' ? t('companiesIdCompanyDetail.theLatestAccessRevokedSupport') : ''}{t('companiesIdCompanyDetail.thereNoActiveRequestGrant')} </p>
          <GuardedButton allowed={grantAllowed} onClick={() => { setNarrowing(false); setGrantOpen(true); }}><KeyRound /> {t('companiesIdCompanyDetail.grantSupportAccess')}</GuardedButton>
        </div>
      )}

      {entitled && shown === 'pending' && (
        <div className="space-y-4">
          <Notice icon={Eye}>
            <span className="font-medium">{operatorName(grant.operator)} {t('companiesIdCompanyDetail.requestedSupportAccess')}</span> {t('companiesIdCompanyDetail.withoutAnswerRequestEnds')} {fmt.dateTime(plusHours(grant.requestedAt, 48))} {t('companiesIdCompanyDetail.hours48Suffix')} </Notice>
          <Facts
            items={[
              { label: t('companiesIdCompanyDetail.areaLabel'), value: grantScope(t, grant) },
              { label: t('companiesIdCompanyDetail.duration'), value: t('companiesIdCompanyDetail.hoursHoursSinceApproval', { hours: grant.hours }) },
              { label: t('settingsUsers.requested'), value: <span className="num">{fmt.dateTime(grant.requestedAt)}</span> },
              { label: t('adminTaxRulesCalendar.reason'), value: grant.reason },
              { label: t('companiesIdCompanyDetail.whatYouCanDo'), value: t(LIMITS_KEY) },
            ]}
          />
          <div className="flex flex-wrap items-start gap-2">
            <ConfirmAction
              allowed={grantAllowed}
              label={t('companiesIdCompanyDetail.approve')}
              title={t('companiesIdCompanyDetail.confirmApproveSupportAccess')}
              description={t('companiesIdCompanyDetail.operatornameCanReadScopeHours', { operatorName: operatorName(grant.operator), scope: grantScope(t, grant), hours: grant.hours, limitsNote: t(LIMITS_KEY) })}
              confirmLabel={t('companiesIdCompanyDetail.approveAccess')}
              stepUp
              onConfirm={() => give(grant, 'Disetujui')}
            />
            <GuardedButton variant="outline" allowed={grantAllowed} onClick={() => { setNarrowing(true); setGrantOpen(true); }}>{t('companiesIdCompanyDetail.narrow')}</GuardedButton>
            <ConfirmAction
              variant="outline"
              allowed={grantAllowed}
              label={t('companiesIdCompanyDetail.decline')}
              title={t('companiesIdCompanyDetail.confirmDeclineTheAccessRequest')}
              description={t('companiesIdCompanyDetail.theAequitasTeamNotifiedRequest')}
              confirmLabel={t('companiesIdCompanyDetail.rejectRequest')}
              needReason
              onConfirm={(reason) => { setGrantStatus(company.id, 'none'); log(t('companiesIdCompanyDetail.requestFromOperatornameWasRejected', { operatorName: operatorName(grant.operator) }), reason); fakeSave(undefined, t('errors.origin')); }}
            />
          </div>
        </div>
      )}

      {entitled && shown === 'active' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-md border border-primary/20 bg-accent px-4 py-3 text-sm text-accent-foreground">
            <div>
              <p className="font-medium">{t('companiesIdCompanyDetail.supportAccessIsActive')}</p>
              <p>{operatorName(grant.operator)} {t('companiesIdCompanyDetail.read')} {grantScope(t, grant)} {t('companiesIdCompanyDetail.until')} <span className="num">{until && fmt.dateTime(until)}</span>.</p>
              <p className="mt-1 text-xs">{t('companiesIdCompanyDetail.reason')} {grant.reason}</p>
            </div>
            <p className="num text-2xl font-semibold tracking-tight"><span className="sr-only">{t('companiesIdCompanyDetail.timeLeft')} </span>{clock}</p>
          </div>
          <ConfirmAction
            variant="destructive"
            allowed={ownerOnly}
            label={t('companiesIdCompanyDetail.revokeAccess')}
            title={t('companiesIdCompanyDetail.confirmRevokeSupportAccessNow')}
            description={t('companiesIdCompanyDetail.theSupportSessionClosedNext')}
            confirmLabel={t('companiesIdCompanyDetail.revokeAccess')}
            onConfirm={() => { setGrantStatus(company.id, 'revoked'); log(t('companiesIdCompanyDetail.accessOperatornameRevokedOwnerSupport', { operatorName: operatorName(grant.operator) })); fakeSave(undefined, t('companiesIdCompanyDetail.supportAccessRevoked')); }}
          />
        </div>
      )}

      {entitled && shown === 'expired' && (
        <div className="space-y-4">
          <Notice icon={Eye}>
            <span className="font-medium">{t('companiesIdCompanyDetail.supportAccessEnded')}{until ? ` ${fmt.dateTime(until)}` : ''}.</span> {t('companiesIdCompanyDetail.grantTime')} {operatorName(grant.operator)} {t('companiesIdCompanyDetail.forConnector')} {grantScope(t, grant)} {t('companiesIdCompanyDetail.endedSupportSessionClosedAequitas')} </Notice>
          <GuardedButton allowed={grantAllowed} onClick={() => { setNarrowing(false); setGrantOpen(true); }}><KeyRound /> {t('companiesIdCompanyDetail.grantSupportAccess')}</GuardedButton>
        </div>
      )}

      {(shown === 'active' || shown === 'expired' || receipts.length > 0) && (
        <div className="mt-5">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">{t('companiesIdCompanyDetail.viewReceipt')}</h3>
            <Link href="/audit" className="text-sm text-primary hover:underline">{t('companiesIdCompanyDetail.viewInTheAuditTrail')}</Link>
          </div>
          {receipts.length ? (
            <ul className="divide-y rounded-md border text-sm">
              {receipts.map((r) => (
                <li key={r.seq} className="flex flex-wrap justify-between gap-x-4 px-3 py-2">
                  <span className="min-w-0">{r.target}<span className="block text-xs break-words text-muted-foreground">{r.summary}</span></span>
                  <span className="num text-xs text-muted-foreground">{fmt.dateTime(r.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-md border px-3 py-3 text-sm text-muted-foreground">{t('companiesIdCompanyDetail.noViewsYetReceiptWritten')}</p>
          )}
        </div>
      )}

      <GrantDialog
        key={`${narrowing}-${grantOpen}`}
        open={grantOpen}
        onOpenChange={setGrantOpen}
        request={narrowing ? grant : undefined}
        companyId={company.id}
        onDone={(g) => give(g, narrowing ? 'Disetujui setelah dipersempit' : 'Diberikan tanpa permintaan')}
      />
    </Panel>
  );
}

function TransferPanel() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, isOwner, actorId, fakeSave, opAllowed } = useDemo();
  const s = useStore();
  const transfer = s.transfer[company.id];
  const [successor, setSuccessor] = useState<string | null>(null);
  const [deactivateMe, setDeactivateMe] = useState(true);
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: t('companiesIdCompanyDetail.onlyBusinessOwnerCanDo') };
  const restricted = opAllowed('transfer');
  const allowed = !ownerOnly.ok ? ownerOnly : !restricted.ok ? restricted : { ok: true };
  const candidates = (company.hasData ? s.members : []).filter((m) => m.active && m.actor !== company.owner && !m.roles.includes('auditor'));

  return (
    <Panel title={t('companiesIdCompanyDetail.transferOwnership')}>
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">{t('companiesIdCompanyDetail.theOwnerStartsMfaSuccessor')}</p>
        {transfer ? (
          <>
            <Notice icon={UserRoundCog}>
              <span className="font-medium">{t('companiesIdCompanyDetail.waiting')} {actorById(transfer.to).name} {t('companiesIdCompanyDetail.accepts')}</span> {t('companiesIdCompanyDetail.started')} {fmt.dateTime(transfer.at)}{t('companiesIdCompanyDetail.untilAcceptedPrefix')} {actorById(transfer.from).name} {t('companiesIdCompanyDetail.staysTheBusinessOwner')} {transfer.deactivate ? t('companiesIdCompanyDetail.thePreviousOwnersMembershipDeactivated') : t('companiesIdCompanyDetail.thePreviousOwnerStaysAdmin')}
            </Notice>
            {actorId === transfer.to ? (
              <ConfirmAction
                allowed={restricted}
                label={<><Crown /> {t('companiesIdCompanyDetail.acceptOwnership')}</>}
                title={t('companiesIdCompanyDetail.confirmAcceptOwnershipOfCompanyname', { companyName: company.name })}
                description={t('companiesIdCompanyDetail.youBecomeBusinessOwnerAdmin', { previousOwnerName: actorById(transfer.from).name, previousOwnerOutcome: transfer.deactivate ? t('companiesIdCompanyDetail.deactivated') : t('companiesIdCompanyDetail.staysAnAdmin') })}
                confirmLabel={t('companiesIdCompanyDetail.acceptOwnership')}
                stepUp
                onConfirm={() => { acceptTransfer(company.id); fakeSave(undefined, t('companiesIdCompanyDetail.ownershipAcceptedYouNowBusiness')); }}
              />
            ) : (
              <p className="text-xs text-muted-foreground">{t('companiesIdCompanyDetail.only')} {actorById(transfer.to).name} {t('companiesIdCompanyDetail.whoCanAcceptTheirOwn')} {actorById(transfer.to).name} {t('companiesIdCompanyDetail.toTryIt')}</p>
            )}
            {isOwner && (
              <ConfirmAction
                variant="outline"
                allowed={{ ok: true }}
                label={t('companiesIdCompanyDetail.cancelTransfer')}
                title={t('companiesIdCompanyDetail.cancelTheOwnershipTransfer')}
                description={t('companiesIdCompanyDetail.theRequestSuccessorCancelledStays')}
                confirmLabel={t('companiesIdCompanyDetail.cancelTransfer')}
                needReason
                onConfirm={(reason) => {
                  update((x) => ({ transfer: { ...x.transfer, [company.id]: undefined } }));
                  appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: t('admin.businessOwner'), summary: t('companiesIdCompanyDetail.theTransferTargetnameCancelled', { targetName: actorById(transfer.to).name }), reason });
                }}
              />
            )}
          </>
        ) : (
          <>
            {candidates.length ? (
              <div className="space-y-1.5">
                <label htmlFor="successor" className="font-medium">{t('companiesIdCompanyDetail.successor')}</label>
                <Choice id="successor" value={successor} onChange={setSuccessor} placeholder={t('companiesIdCompanyDetail.chooseAnActiveMember')} options={candidates.map((m) => ({ value: m.actor, label: actorById(m.actor).name }))} />
              </div>
            ) : (
              <p className="text-muted-foreground">{t('companiesIdCompanyDetail.thereNoOtherActiveMember')}</p>
            )}
            <label htmlFor="deactivate-me" className="flex items-start gap-2.5">
              <Checkbox id="deactivate-me" checked={deactivateMe} onCheckedChange={(v) => setDeactivateMe(!!v)} className="mt-0.5" />
              <span>{t('companiesIdCompanyDetail.deactivateMyMembershipAfterTransfer')}</span>
            </label>
            <ConfirmAction
              variant="outline"
              allowed={!allowed.ok ? allowed : !successor ? { ok: false, reason: t('companiesIdCompanyDetail.chooseSuccessorFirst') } : { ok: true }}
              label={<><UserRoundCog /> {t('companiesIdCompanyDetail.transferOwnership')}</>}
              title={t('companiesIdCompanyDetail.confirmStartTheOwnershipTransfer')}
              description={t('companiesIdCompanyDetail.successornameMustAcceptMfaUntil', { successorName: successor ? actorById(successor).name : t('companiesIdCompanyDetail.successor'), membershipEffect: deactivateMe ? t('companiesIdCompanyDetail.yourMembershipDeactivatedAfterTransfer') : t('companiesIdCompanyDetail.yourMembershipStaysActiveAdmin') })}
              confirmLabel={t('companiesIdCompanyDetail.sendToTheSuccessor')}
              needReason
              stepUp
              onConfirm={(reason) => {
                update((x) => ({ transfer: { ...x.transfer, [company.id]: { from: company.owner, to: successor!, deactivate: deactivateMe, reason, at: demoIso() } } }));
                appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: t('admin.businessOwner'), summary: t('companiesIdCompanyDetail.ownershipTransferStartedMfaWaiting', { successorName: actorById(successor!).name }), reason });
                fakeSave(undefined, t('companiesIdCompanyDetail.theOwnershipTransferRequestSent'));
              }}
            />
          </>
        )}
        <Notice tone="info">{t('companiesIdCompanyDetail.ownershipMovesOnlyCurrentOwners')}</Notice>
      </div>
    </Panel>
  );
}

export function CompanyDetail({ id }: { id: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  const { live, company, setCompanyId, subscription, isOwner, actorId, fakeSave, opAllowed } = useDemo();
  const s = useStore();
  const c = companies.find((x) => x.id === id)!;
  const cancelAt = s.cancelAt[c.id];
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: t('companiesIdCompanyDetail.onlyBusinessOwnerCanDo') };
  const exportAllowed = !ownerOnly.ok ? ownerOnly : opAllowed('export');

  // This page shows a sample company; a signed-in user's company must never look like it.
  if (live) notFound();

  if (c.id !== company.id)
    return (
      <>
        <PageHeader back={{ href: '/companies', label: t('admin.company') }} title={c.name} description={`NPWP ${c.npwp}`} actions={<SubscriptionPill state={s.sub[c.id]} />} />
        <Panel>
          <p className="mb-4 text-sm text-muted-foreground">{t('companiesIdCompanyDetail.youAreViewing')} {company.name}{t('companiesIdCompanyDetail.switchToCompanyHintSuffix')}</p>
          <Button className="h-9" onClick={() => setCompanyId(c.id)}>{t('companiesIdCompanyDetail.switchTo')} {c.name}</Button>
        </Panel>
      </>
    );

  return (
    <>
      <PageHeader back={{ href: '/companies', label: t('admin.company') }} title={c.name} description={`NPWP ${c.npwp}`} actions={<SubscriptionPill state={subscription} />} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Panel title={t('companiesIdCompanyDetail.subscriptionAndOwnership')} description={t('companiesIdCompanyDetail.theSubscriptionStatusChangedAequitas')}>
            <Facts
              items={[
                {
                  label: t('companiesIdCompanyDetail.subscriptionStatus'),
                  value: (
                    <span className="flex flex-col items-start gap-1">
                      <SubscriptionPill state={subscription} />
                      <span className="text-xs text-muted-foreground">{SUB_NOTE[subscription]}</span>
                      {cancelAt && <span className="text-xs font-medium text-warning">{t('companiesIdCompanyDetail.scheduledCancellationEffective')} {fmt.date(cancelAt)}.</span>}
                    </span>
                  ),
                },
                { label: t('admin.businessOwner'), value: <span className="flex items-center gap-1.5"><Crown className="size-3.5 text-primary" aria-hidden />{actorById(company.owner).name}</span> },
                { label: t('companiesIdCompanyDetail.activeAccounts'), value: <SeatCount used={seatsUsed(s, c.id)} limit={company.seats} /> },
              ]}
            />
            <p className="mt-4 text-xs text-muted-foreground">{t('companiesIdCompanyDetail.seatsCountedActiveAccountsIncluding')}</p>
          </Panel>
          <SupportPanel />
        </div>

        <aside className="space-y-6">
          <TransferPanel />

          <Panel title={t('companiesIdCompanyDetail.fullExport')}>
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">{t('companiesIdCompanyDetail.theWholeBooksOnePoint')}</p>
              <ConfirmAction
                variant="outline"
                allowed={exportAllowed}
                label={<><FileDown /> {t('companiesIdCompanyDetail.fullExport')}</>}
                title={t('companiesIdCompanyDetail.confirmCreateAFullExport')}
                description={t('companiesIdCompanyDetail.creatingDownloadingRecordedAuditTrail')}
                confirmLabel={t('companiesIdCompanyDetail.createExport')}
                stepUp
                onConfirm={() => {
                  appendTrail(company.id, { actor: actorId, role: 'manager', action: 'EXPORT', target: t('companiesIdCompanyDetail.fullExport'), summary: 'Ekspor lengkap dibuat dengan MFA; tautan unduh berlaku 24 jam' });
                  fakeSave(undefined, t('companiesIdCompanyDetail.aFullExportWillCreated'));
                }}
              />
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
