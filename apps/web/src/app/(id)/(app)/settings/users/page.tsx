'use client';

import { useState } from 'react';
import { AlertCircle, ChevronDown, Crown, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Textarea } from '@/components/ui/textarea';
import { SeatCount } from '@/components/account-views';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { Denied, Field, GuardedButton, Notice, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { actorById, loginRequests, roles, simpleHistory, type Member, type RoleId } from '@/lib/demo-data';
import { loginRequestLabel, roleCan, roleLabel, uiText } from '@/i18n/labels';
import { appendTrail, revokeContext, seatFree, seatsUsed, setMember, useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';
import { settingsNav } from '../nav';
import { LiveUsers } from './live';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const WRITE_ROLES: RoleId[] = ['preparer', 'reviewer', 'closer', 'manager'];

/** D-12: compatible roles combine in one membership; Auditor stands alone. */
function roleProblem(sel: RoleId[], t: (key: 'settingsUsers.chooseAtLeastOneRole' | 'settingsUsers.anAuditorReadOnlyCannot') => string) {
  if (!sel.length) return t('settingsUsers.chooseAtLeastOneRole');
  if (sel.includes('auditor') && sel.some((r) => WRITE_ROLES.includes(r))) return t('settingsUsers.anAuditorReadOnlyCannot');
  return null;
}

function RolePicker({ value, onChange, idPrefix, locked }: { value: RoleId[]; onChange: (v: RoleId[]) => void; idPrefix: string; locked?: { role: RoleId; reason: string } }) {
  const t = useTranslations();

  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-2 text-sm font-medium">{t('settingsUsers.rolesMoreOneAllowedExcept')}</legend>
      {roles.map((r) => {
        const isLocked = locked?.role === r.id;
        return (
          <label key={r.id} htmlFor={`${idPrefix}-${r.id}`} className="flex items-start gap-3 text-sm">
            <Checkbox id={`${idPrefix}-${r.id}`} disabled={isLocked} checked={value.includes(r.id)} onCheckedChange={(c) => onChange(c ? [...value, r.id] : value.filter((x) => x !== r.id))} className="mt-0.5" />
            <span>
              <span className="font-medium">{roleLabel(t, r.id)}</span>
              <span className="block text-xs text-muted-foreground">{isLocked ? locked.reason : roleCan(t, r.id)}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

const REQUEST_TONE = { pending: 'warning', fulfilled: 'accent', declined: 'danger', withdrawn: 'muted' } as const;
type MemberAction = { kind: 'deactivate' | 'reactivate' | 'revoke'; member: Member };

export default function UsersPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const { role, actorId, company, isOwner, fakeSave, selfApproval, setSelfApproval, opAllowed, can, live } = useDemo();
  const store = useStore();
  const used = seatsUsed(store, company.id);
  const [reRoles, setReRoles] = useState<RoleId[]>([]);
  const [email, setEmail] = useState('');
  const [reqRoles, setReqRoles] = useState<RoleId[]>(['preparer']);
  const [purpose, setPurpose] = useState('');
  const [reqTried, setReqTried] = useState(false);
  const [edit, setEdit] = useState<{ actor: string; roles: RoleId[] } | null>(null);
  const [act, setAct] = useState<MemberAction | null>(null);
  const [tried, setTried] = useState(false);
  const [confirmSelf, setConfirmSelf] = useState(false);
  const [reason, setReason] = useState('');

  const requests = loginRequests.filter((r) => r.company === company.id);
  const normalize = (e: string) => e.trim().toLowerCase();
  const pendingEmails = requests.filter((r) => r.status === 'pending').map((r) => normalize(r.email));
  const reqProblem = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
    ? 'Masukkan alamat email kerja yang valid.'
    : pendingEmails.includes(normalize(email))
      ? t('errors.already_pending')
      : roleProblem(reqRoles, t) ?? (purpose.trim().length < 5 ? t('settingsUsers.purposeMin5Chars') : null);
  const editProblem = edit ? roleProblem(edit.roles, t) : null;
  const ownerId = company.owner;
  const list = company.hasData ? store.members : store.members.filter((m) => m.actor === ownerId);
  const membershipOp = opAllowed('membership');

  /** Owner safeguards (D-26): nobody demotes or deactivates the owner outside transfer; other Admins never touch the owner or themselves. */
  const guard = (m: Member, kind: 'roles' | 'status' | 'session'): { ok: boolean; reason?: string } => {
    // Restricted subscription: membership changes stop; security revocation stays open (D-28 allowlist).
    const op = opAllowed(kind === 'session' ? 'revoke-session' : 'membership');
    if (!op.ok) return op;
    if (m.actor === ownerId) {
      if (!isOwner) return { ok: false, reason: t('settingsUsers.onlyBusinessOwnerCanChange') };
      if (kind === 'roles') return { ok: false, reason: t('settingsUsers.theOwnerRoleChangesOnly') };
      if (kind === 'status') return { ok: false, reason: t('settingsUsers.theOwnerCannotDeactivatedExcept') };
      return { ok: true };
    }
    if (m.actor === actorId && !isOwner) return { ok: false, reason: t('settingsUsers.youCannotChangeYourOwn') };
    if (kind === 'session' && !isOwner) return { ok: false, reason: t('settingsUsers.onlyBusinessOwnerCanRevoke') };
    return { ok: true };
  };

  const missing = reason.trim().length < 5;
  const reProblem = act?.kind === 'reactivate' ? (!seatFree(store, company.id) ? t('settingsUsers.seatsFullUsedLimitSeats', { used: used, limit: company.seats }) : roleProblem(reRoles, t)) : null;

  if (live) return <LiveUsers />;

  return (
    <>
      <PageHeader title={t('settingsUsers.settings')} description={t('settingsUsers.membersRolesApprovalRuleCompany')} />
      <SubNav items={settingsNav} />
      {role !== 'manager' ? (
        <Denied reason={t('settingsUsers.onlyManagerCanSeeManage')}>{t('settingsUsers.switchDemoRoleManagerTry')}</Denied>
      ) : (
        <div className="space-y-6">
          <Panel
            title={t('settingsUsers.members')}
            description={t('settingsUsers.accountsCreatedAequitasTeamOne')}
            action={<SeatCount used={used} limit={company.seats} />}
            flush
          >
            {!isOwner && (
              <p className="border-b px-5 py-3 text-sm text-muted-foreground">
                {t('settingsUsers.youSignedManagerNotBusiness')} </p>
            )}
            <div className="relative overflow-x-auto">
              <Table className="min-w-[860px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">{t('settingsUsers.name')}</TableHead>
                    <TableHead>{t('settingsUsers.roles')}</TableHead>
                    <TableHead>{t('settingsUsers.status')}</TableHead>
                    <TableHead>{t('settingsUsers.sessionsAtThisCompany')}</TableHead>
                    <TableHead className="pr-5 text-right"><span className="sr-only">{t('settingsUsers.action')}</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((m) => {
                    const name = actorById(m.actor).name;
                    const roleGuard = guard(m, 'roles');
                    const statusGuard = guard(m, 'status');
                    const sessionGuard = !m.session ? { ok: false, reason: t('settingsUsers.thereIsNoActiveSession') } : guard(m, 'session');
                    return (
                      <TableRow key={m.actor} className="align-top">
                        <TableCell className="pl-5">
                          <span className="flex flex-wrap items-center gap-2 font-medium">
                            {name}
                            {m.actor === ownerId && <Pill tone="accent"><Crown className="size-3" aria-hidden /> {t('settingsUsers.businessOwner')}</Pill>}
                          </span>
                          <span className="block text-xs text-muted-foreground">{m.email}</span>
                        </TableCell>
                        <TableCell><span className="flex flex-wrap gap-1.5">{m.roles.map((r) => <Pill key={r} tone={m.active ? 'neutral' : 'muted'}>{roleLabel(t, r)}</Pill>)}</span></TableCell>
                        <TableCell>{m.active ? <Pill tone="accent">{t('settingsUsers.active')}</Pill> : <Pill tone="muted">{t('settingsUsers.inactive')}</Pill>}</TableCell>
                        <TableCell className="text-sm">
                          {!isOwner ? (
                            <span className="text-xs text-muted-foreground">{t('settingsUsers.ownerOnly')}</span>
                          ) : m.session ? (
                            <>
                              <span className="block">{m.session.device}, {m.session.place}</span>
                              <span className="num block text-xs text-muted-foreground">{t('settingsUsers.signIn')} {fmt.dateTime(m.session.since)}</span>
                            </>
                          ) : (
                            <span className="text-xs text-muted-foreground">{t('settingsUsers.noSessionLast')} {fmt.dateTime(m.lastSeen)}</span>
                          )}
                        </TableCell>
                        <TableCell className="pr-5">
                          <div className="flex items-start justify-end gap-2">
                            <HistoryButton
                              record={`Keanggotaan ${name}`}
                              versions={simpleHistory(
                                `member:${m.actor}`,
                                { Email: m.email, Peran: (m.actor === 'budi' ? ['reviewer'] as RoleId[] : m.roles).map((id) => roleLabel(t, id)).join(', '), Status: t('settingsUsers.active') },
                                { at: '2026-12-01T09:00', by: m.actor === ownerId ? t('audit.aequitasTeam') : 'Tim Aequitas, atas permintaan Andi Pratama', action: 'Akun dibuat' },
                                [
                                  ...(m.actor === 'budi' ? [{ at: '2026-12-10T09:00', by: 'Andi Pratama', action: 'Peran diubah', reason: 'Membantu menyusun saat akhir bulan', set: { Peran: 'Peninjau, Penyusun' } }] : []),
                                  ...(!m.active ? [{ at: '2026-12-30T08:40', by: 'Andi Pratama', action: 'Dinonaktifkan', reason: 'Kontrak magang selesai', set: { Status: t('settingsUsers.inactive') } }] : []),
                                ],
                              )}
                              restore={{ ok: false, reason: t('settingsUsers.accessNotRestoredHistoryUse') }}
                              onRestore={(msg) => fakeSave(undefined, msg)}
                            />
                            <DropdownMenu>
                              <DropdownMenuTrigger render={<Button variant="outline" className="h-9 px-3.5" />}>
                                {t('settingsUsers.manage')} <ChevronDown aria-hidden />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-72">
                                <DropdownMenuGroup>
                                  <ActionItem allowed={roleGuard} onClick={() => { setTried(false); setEdit({ actor: m.actor, roles: [...m.roles] }); }}>{t('settingsUsers.editRoles')}</ActionItem>
                                  {m.active ? (
                                    <ActionItem allowed={statusGuard} onClick={() => { setReason(''); setTried(false); setAct({ kind: 'deactivate', member: m }); }}>{t('settingsUsers.deactivate')}</ActionItem>
                                  ) : (
                                    <ActionItem allowed={statusGuard} onClick={() => { setReason(''); setTried(false); setReRoles([...m.roles]); setAct({ kind: 'reactivate', member: m }); }}>{t('settingsUsers.activateAgain')}</ActionItem>
                                  )}
                                  <ActionItem allowed={sessionGuard} onClick={() => { setReason(''); setTried(false); setAct({ kind: 'revoke', member: m }); }}>{t('settingsUsers.revokeSession')}</ActionItem>
                                </DropdownMenuGroup>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <Panel title={t('settingsUsers.requestAnAccount')} description={t('settingsUsers.theAequitasTeamReviewsRequest')}>
              {!isOwner ? (
                <p className="text-sm text-muted-foreground">{t('settingsUsers.onlyBusinessOwnerCanRequest')}</p>
              ) : (
                <form
                  noValidate
                  className="space-y-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setReqTried(true);
                    if (reqProblem) return;
                    fakeSave(undefined, t('settingsUsers.theAccountRequestEmailWill', { email: email }));
                    setEmail(''); setPurpose(''); setReqTried(false);
                  }}
                >
                  <Field label={t('settingsUsers.workEmail')} htmlFor="request-email">
                    <Input id="request-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={reqTried && reqProblem?.includes('email') ? true : undefined} className="h-9 bg-card" />
                  </Field>
                  <RolePicker value={reqRoles} onChange={setReqRoles} idPrefix="request" />
                  <Field label={t('settingsUsers.purpose')} htmlFor="request-purpose">
                    <Textarea id="request-purpose" rows={2} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder={t('settingsUsers.exampleNewFinanceStaffMember')} className="bg-card" />
                  </Field>
                  <Notice tone="info">
                    {t('settingsUsers.eachActiveAccountUsesOne')} {used} {t('settingsUsers.of')} {company.seats} {t('settingsUsers.seatsUseInvitationCanAccepted')} </Notice>
                  {reqTried && reqProblem && <p className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{reqProblem}</p>}
                  <GuardedButton type="submit" allowed={membershipOp}><Send aria-hidden /> {t('settingsUsers.sendRequest')}</GuardedButton>
                </form>
              )}
            </Panel>

            <Panel title={t('settingsUsers.requestStatus')} description={t('settingsUsers.oneWaitingRequestPerEmail')} flush>
              <ul className="divide-y">
                {requests.map((r) => (
                  <li key={r.email} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-all">{r.email}</p>
                      <p className="text-xs text-muted-foreground">{r.roles.map((id) => roleLabel(t, id)).join(', ')}. {uiText(t, r.purpose)}</p>
                      <p className="num text-xs text-muted-foreground">{t('settingsUsers.requested')} {fmt.dateTime(r.at)}{r.note && `. ${uiText(t, r.note)}`}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Pill tone={REQUEST_TONE[r.status]}>{loginRequestLabel(t, r.status)}</Pill>
                      {r.status === 'pending' && isOwner && (
                        <ConfirmAction
                          variant="outline"
                          className="h-8"
                          allowed={membershipOp}
                          label={t('settingsUsers.withdraw')}
                          title={t('settingsUsers.confirmWithdrawTheRequestForEmail', { email: r.email })}
                          description={t('settingsUsers.theRequestWithdrawnStaysRecord')}
                          confirmLabel={t('settingsUsers.withdrawRequest')}
                          needReason
                          onConfirm={() => fakeSave(undefined, t('settingsUsers.theRequestWillBeWithdrawn'))}
                        />
                      )}
                    </div>
                  </li>
                ))}
                {!requests.length && <li className="px-5 py-8 text-center text-sm text-muted-foreground">{t('settingsUsers.thereNoAccountRequestsYet')}</li>}
              </ul>
            </Panel>
          </div>

          <Panel title={t('settingsUsers.selfApproval')}>
            <div className="flex items-start justify-between gap-6">
              <div className="max-w-[60ch] text-sm">
                <label htmlFor="self" className="font-medium">{t('settingsUsers.letReviewerPostDraftThey')}</label>
                <p className="mt-1 text-muted-foreground">
                  {t('settingsUsers.offDefaultOnePersonDrafts')} </p>
              </div>
              <Switch id="self" disabled={!can('settings').ok} checked={selfApproval} onCheckedChange={(v) => (v ? (setReason(''), setTried(false), setConfirmSelf(true)) : setSelfApproval(false))} />
            </div>
          </Panel>
        </div>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settingsUsers.roles')} {edit && actorById(edit.actor).name}</DialogTitle>
            <DialogDescription>{t('settingsUsers.theRoleChangeRecordedAudit')}</DialogDescription>
          </DialogHeader>
          {edit && (
            <RolePicker
              value={edit.roles}
              onChange={(r) => setEdit({ ...edit, roles: r })}
              idPrefix="edit"
              locked={!isOwner && !edit.roles.includes('manager') ? { role: 'manager', reason: t('settingsUsers.onlyBusinessOwnerCanGrant') } : undefined}
            />
          )}
          <div className="space-y-1.5">
            <label htmlFor="role-reason" className="text-sm font-medium">{t('settingsUsers.reasonRecordedAuditTrail')}</label>
            <Textarea id="role-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className="bg-card" />
          </div>
          {tried && (editProblem || missing) && <p className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{editProblem ?? t('settingsUsers.writeReasonLeast5Characters')}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>{t('settingsUsers.cancel')}</Button>
            <Button
              onClick={() => {
                setTried(true);
                if (editProblem || missing) return;
                const n = actorById(edit!.actor).name;
                setMember(edit!.actor, { roles: edit!.roles, session: undefined });
                appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: n, summary: t('settingsUsers.theRoleChangedRolesSession', { roles: edit!.roles.map((id) => roleLabel(t, id)).join(', ') }), reason: reason.trim() });
                setEdit(null);
                setReason('');
                fakeSave(undefined, t('settingsUsers.theRoleMembernameUpdated', { memberName: n }));
              }}
            >
              {t('settingsUsers.saveRoles')} </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!act} onOpenChange={(o) => !o && setAct(null)}>
        <AlertDialogContent>
          {act && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {{ deactivate: t('settingsUsers.deactivate'), reactivate: t('settingsUsers.activateAgain'), revoke: t('settingsUsers.revokeSession') }[act.kind]} {actorById(act.member.actor).name}?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {{
                    deactivate: t('settingsUsers.theSessionRevokedImmediatelyPerson'),
                    reactivate: t('settingsUsers.confirmGrantedRoleAgainPerson', { used: used, limit: company.seats }),
                    revoke: t('settingsUsers.theSessionMembernameCompanyDevicename', { memberName: actorById(act.member.actor).name, deviceName: act.member.session?.device ?? t('settingsUsers.thatDevice') }),
                  }[act.kind]}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {act.kind === 'reactivate' && <RolePicker value={reRoles} onChange={setReRoles} idPrefix="reactivate" />}
              {tried && reProblem && <p id="member-problem" className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{reProblem}</p>}
              <div className="space-y-1.5">
                <label htmlFor="member-reason" className="text-sm font-medium">{t('settingsUsers.reasonRecordedAuditTrail')}</label>
                <Textarea id="member-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={tried && missing ? true : undefined} aria-describedby={tried && missing ? 'member-reason-error' : undefined} className="bg-card" />
                {tried && missing && <p id="member-reason-error" className="text-xs text-destructive">{t('settingsUsers.writeReasonLeast5Characters')}</p>}
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('settingsUsers.cancel')}</AlertDialogCancel>
                <Button
                  variant={act.kind === 'reactivate' ? 'default' : 'destructive'}
                  onClick={() => {
                    setTried(true);
                    if (reProblem || missing) return (reProblem ? null : document.getElementById('member-reason')?.focus());
                    const m = act.member;
                    const n = actorById(m.actor).name;
                    const why = reason.trim();
                    if (act.kind === 'revoke') revokeContext(company.id, m.actor, actorId, why);
                    else {
                      setMember(m.actor, act.kind === 'deactivate' ? { active: false, session: undefined } : { active: true, roles: reRoles });
                      appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: n, summary: act.kind === 'deactivate' ? t('settingsUsers.membershipDeactivatedSessionCompanyRevoked') : t('settingsUsers.membershipReactivatedRolesOneSeat', { roles: reRoles.map((id) => roleLabel(t, id)).join(', ') }), reason: why });
                    }
                    setAct(null);
                    fakeSave(undefined, { deactivate: t('settingsUsers.membernameWasDeactivated', { memberName: n }), reactivate: t('settingsUsers.membernameWasReactivated', { memberName: n }), revoke: t('settingsUsers.theSessionMembernameCompanyRevoked', { memberName: n }) }[act.kind]);
                  }}
                >
                  {{ deactivate: t('settingsUsers.deactivate'), reactivate: t('settingsUsers.activateAgain'), revoke: t('settingsUsers.revokeSession') }[act.kind]}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmSelf} onOpenChange={setConfirmSelf}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settingsUsers.confirmTurnOnSelfApproval')}</AlertDialogTitle>
            <AlertDialogDescription>{t('settingsUsers.aReviewerWillAblePost')}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="self-approval-reason" className="text-sm font-medium">{t('settingsUsers.reasonRecordedAuditTrail')}</label>
            <Textarea id="self-approval-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('settingsUsers.exampleOnlyOneFinanceStaff')} className="bg-card" />
            {tried && missing && <p className="text-xs text-destructive">{t('settingsUsers.writeReasonLeast5Characters')}</p>}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('settingsUsers.cancel')}</AlertDialogCancel>
            <Button onClick={() => { setTried(true); if (missing) return; setSelfApproval(true); setConfirmSelf(false); fakeSave(undefined, t('settingsUsers.selfApprovalDemoSession')); }}>{t('settingsUsers.activate')}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Menu item that stays visible when refused, with the reason underneath. */
function ActionItem({ allowed, onClick, children }: { allowed: { ok: boolean; reason?: string }; onClick: () => void; children: string }) {
  return (
    <DropdownMenuItem disabled={!allowed.ok} onClick={onClick} className="flex-col items-start gap-0.5">
      <span>{children}</span>
      {!allowed.ok && <span className="text-xs text-muted-foreground">{allowed.reason}</span>}
    </DropdownMenuItem>
  );
}
