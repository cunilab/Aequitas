'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { Denied, Field, Notice, PageHeader, Panel, Pill } from '@/components/kit';
import { roles, type RoleId } from '@/lib/demo-data';
import { roleLabel } from '@/i18n/labels';
import { api, ApiError, type SessionMember } from '@/lib/api';
import { apiErrorText } from '@/lib/api-errors';
import { SettingsNav } from '../nav';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/format-hook';

const BOOK: RoleId[] = ['owner', 'preparer', 'reviewer', 'closer', 'manager', 'auditor'];

type CompanySession = { id: string; member: string; current: number; started_at: string; user_agent: string | null; place: string | null };

function message(error: unknown) {
  return error instanceof ApiError ? error.message : apiErrorText('unavailable');
}

function RoleChecks({ value, onChange, legend }: { value: RoleId[]; onChange: (next: RoleId[]) => void; legend?: string }) {
  const t = useTranslations();
  return (
    <fieldset className="space-y-2">
      {legend && <legend className="text-sm font-medium">{legend}</legend>}
      {roles.map((item) => (
        <label key={item.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={value.includes(item.id)} onChange={(event) => onChange(event.target.checked ? [...value, item.id] : value.filter((id) => id !== item.id))} />
          {roleLabel(t, item.id)}
        </label>
      ))}
    </fieldset>
  );
}

/** Give a deactivated member access again: roles, a reason and a free seat. The API checks all three. */
function Reactivate({ member, used, limit, allowed, onConfirm }: { member: SessionMember; used: number; limit: number; allowed: { ok: boolean; reason?: string }; onConfirm: (reason: string, picked: RoleId[]) => void }) {
  const t = useTranslations();
  const [picked, setPicked] = useState<RoleId[]>(() => member.roles.filter((item): item is RoleId => BOOK.includes(item as RoleId) && item !== 'owner'));
  const auditorMixed = picked.includes('auditor') && picked.length > 1;
  const problem = used >= limit
    ? t('settingsUsersLive.seatsFull')
    : !picked.length
      ? t('settingsUsersLive.chooseARole')
      : auditorMixed ? t('settingsUsersLive.auditorAlone') : null;
  return (
    <ConfirmAction
      allowed={allowed}
      label={t('settingsUsersLive.reactivate')}
      title={t('settingsUsersLive.confirmReactivate', { memberName: member.name })}
      description={t('settingsUsersLive.reactivateText', { used, limit })}
      confirmLabel={t('settingsUsersLive.reactivate')}
      variant="outline"
      className="h-8"
      needReason
      problem={problem}
      onConfirm={(why) => onConfirm(why, picked)}
    >
      <RoleChecks value={picked} onChange={setPicked} legend={t('settingsUsersLive.roles')} />
    </ConfirmAction>
  );
}

export function LiveUsers() {
  const t = useTranslations();
  const fmt = useFormat();

  const { session, isOwner, roleName, refreshSession, company, opAllowed } = useDemo();
  const companyId = session?.company?.id;
  const canManage = isOwner || session?.company?.roles.includes('manager');
  const members = session?.members ?? [];
  const transfer = session?.transfer ?? null;
  const incoming = transfer && transfer.to_membership_id === session?.company?.membership_id ? transfer : null;
  const [email, setEmail] = useState('');
  const [purpose, setPurpose] = useState('');
  const [reqRoles, setReqRoles] = useState<RoleId[]>(['preparer']);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<CompanySession[]>([]);
  const [successor, setSuccessor] = useState('');
  const [reason, setReason] = useState('');
  const [keepMe, setKeepMe] = useState(false);
  const [stepPassword, setStepPassword] = useState('');
  const [acceptPassword, setAcceptPassword] = useState('');
  const [edit, setEdit] = useState<SessionMember | null>(null);
  const [editRoles, setEditRoles] = useState<RoleId[]>([]);
  const [editReason, setEditReason] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingRoles, setSavingRoles] = useState(false);

  useEffect(() => {
    if (!companyId || !isOwner) return;
    let cancel = false;
    api<{ sessions: CompanySession[] }>(`/api/companies/${companyId}/sessions`)
      .then((body) => {
        if (!cancel) setSessions(body.sessions ?? []);
      })
      .catch(() => {
        if (!cancel) setSessions([]);
      });
    return () => {
      cancel = true;
    };
  // Read again when the members change: a deactivated member's sessions are gone.
  }, [companyId, isOwner, session?.members]);

  // Outside the manage check: the successor is often not a Manager.
  const acceptPanel = incoming && (
    <Panel title={t('settingsUsersLive.transferToYou')} description={t('settingsUsersLive.transferFrom', { name: incoming.from_name, companyName: company.name })}>
      {incoming.reason && <p className="mb-3 text-sm text-muted-foreground">{t('settingsUsersLive.transferReason', { reason: incoming.reason })}</p>}
      <p className="mb-3 text-sm">{t(incoming.keep_outgoing ? 'settingsUsersLive.incomingKeeps' : 'settingsUsersLive.incomingLeaves', { name: incoming.from_name })}</p>
      <form
        className="max-w-sm space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          void api(`/api/companies/${companyId}/transfer/accept`, { method: 'POST', body: JSON.stringify({ password: acceptPassword }) })
            .then(() => setNotice(t('settingsUsersLive.ownershipAccepted')))
            .catch((err: unknown) => setError(message(err)))
            // A refusal can mean the owner cancelled it, so the panel is read again either way.
            .finally(() => {
              setAcceptPassword('');
              void refreshSession();
            });
        }}
      >
        <Field label={t('settingsUsersLive.yourPassword')} htmlFor="accept-password">
          <Input id="accept-password" type="password" autoComplete="current-password" required value={acceptPassword} onChange={(event) => setAcceptPassword(event.target.value)} className="h-9 bg-card" />
        </Field>
        <Button type="submit" className="h-9">{t('settingsUsersLive.acceptOwnership')}</Button>
      </form>
    </Panel>
  );
  const status = (
    <>
      {error && <p role="alert" className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{error}</p>}
      {notice && <Notice>{notice}</Notice>}
    </>
  );

  if (!canManage) {
    return (
      <>
        <PageHeader title={t('settingsUsersLive.settings')} description={t('settingsUsersLive.membersRolesSessionsCompany')} />
        <SettingsNav />
        {incoming || notice || error ? (
          <div className="space-y-6">
            {status}
            {acceptPanel}
          </div>
        ) : (
          <Denied reason={t('settingsUsersLive.onlyManagerBusinessOwnerCan')}>{session?.company?.roles.length ? `${t('settingsUsersLive.yourRolesCompany')} ${roleName}.` : t('settingsUsersLive.youHaveNoRole')}</Denied>
        )}
      </>
    );
  }

  const seatsUsed = members.filter((member) => member.status === 'active').length;
  const seatLimit = session?.company?.seat_limit ?? 0;

  const changeStatus = (member: SessionMember, status: 'active' | 'inactive', why: string, picked?: RoleId[]) => {
    setError(null);
    setNotice(null);
    setEdit(null);
    void api(`/api/companies/${companyId}/members/${member.membership_id}`, {
      method: 'POST',
      body: JSON.stringify({ status, roles: picked, reason: why, expected_version: member.row_version }),
    })
      .then(() => setNotice(t(status === 'active' ? 'settingsUsersLive.memberReactivated' : 'settingsUsersLive.memberDeactivated', { memberName: member.name })))
      .catch((err: unknown) => setError(message(err)))
      .finally(() => void refreshSession());
  };

  return (
    <>
      <PageHeader title={t('settingsUsersLive.settings')} description={t('settingsUsersLive.membersCompanynameRoleSessionAccount', { companyName: company.name })} />
      <SettingsNav />
      <div className="space-y-6">
        {status}
        {acceptPanel}
        <Panel title={t('settingsUsersLive.members')} description={t('settingsUsersLive.theOwnerCannotChangedHere')} flush>
          <ul className="divide-y text-sm">
            {members.map((member) => {
              const owner = member.roles.includes('owner');
              const seated = member.status === 'active';
              return (
                <li key={member.membership_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="font-medium">{member.name} {owner && <Pill tone="accent">{t('settingsUsersLive.businessOwner')}</Pill>} {!seated && <Pill tone="warning">{member.status === 'pending' ? t('settingsUsersLive.waitingForASeat') : t('settingsUsersLive.inactive')}</Pill>}</p>
                    {member.name !== member.email && <p className="text-xs text-muted-foreground">{member.email}</p>}
                    <p className="mt-1 flex flex-wrap gap-1">{member.roles.map((item) => <Pill key={item}>{BOOK.includes(item as RoleId) ? roleLabel(t, item as RoleId) : item}</Pill>)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    className="h-8"
                    disabled={owner || member.membership_id === session?.company?.membership_id || !seated || savingRoles}
                    onClick={() => {
                      setEdit(member);
                      setEditReason('');
                      setEditError(null);
                      setEditRoles(member.roles.filter((item): item is RoleId => BOOK.includes(item as RoleId) && item !== 'owner'));
                    }}
                  >
                    {t('settingsUsersLive.editRoles')} </Button>
                    {!owner && member.membership_id !== session?.company?.membership_id && seated && (
                      <ConfirmAction
                        allowed={opAllowed('membership')}
                        label={t('settingsUsersLive.deactivate')}
                        title={t('settingsUsersLive.confirmDeactivate', { memberName: member.name })}
                        description={transfer?.to_membership_id === member.membership_id
                          ? `${t('settingsUsersLive.deactivateText')} ${t('settingsUsersLive.deactivateCancelsTransfer')}`
                          : t('settingsUsersLive.deactivateText')}
                        confirmLabel={t('settingsUsersLive.deactivate')}
                        variant="outline"
                        className="h-8"
                        needReason
                        onConfirm={(why) => changeStatus(member, 'inactive', why)}
                      />
                    )}
                    {!owner && member.status === 'inactive' && (
                      <Reactivate member={member} used={seatsUsed} limit={seatLimit} allowed={opAllowed('membership')} onConfirm={(why, picked) => changeStatus(member, 'active', why, picked)} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>

        {edit && companyId && (
          <Panel title={t('settingsUsersLive.rolesForMembername', { memberName: edit.name })}>
            <RoleChecks value={editRoles} onChange={setEditRoles} />
            <div className="mt-4">
              <Field label={t('confirm.reasonRecordedAuditTrail')} htmlFor="live-role-reason">
                <Textarea
                  id="live-role-reason"
                  rows={2}
                  required
                  value={editReason}
                  onChange={(event) => setEditReason(event.target.value)}
                  aria-describedby="live-role-reason-hint"
                  aria-invalid={Boolean(editError && editReason.trim().length < 5)}
                  className="bg-card"
                />
                {!(editError && editReason.trim().length < 5) && <p id="live-role-reason-hint" className="text-xs text-muted-foreground">{t('confirm.writeReasonLeast5Characters')}</p>}
              </Field>
              {editError && <p id={editReason.trim().length < 5 ? "live-role-reason-hint" : undefined} role="alert" className="mt-1 text-xs text-destructive">{editError}</p>}
            </div>
            <div className="mt-4 flex gap-2">
              <Button
                className="h-9"
                disabled={savingRoles}
                onClick={() => {
                  if (editReason.trim().length < 5) {
                    setEditError(t('confirm.writeReasonLeast5Characters'));
                    document.getElementById('live-role-reason')?.focus();
                    return;
                  }
                  if (edit.roles.length === editRoles.length && editRoles.every((item) => edit.roles.includes(item))) {
                    setEditError(t('settingsUsersLive.noRoleChanges'));
                    return;
                  }
                  setEditError(null);
                  setSavingRoles(true);
                  void api(`/api/companies/${companyId}/members/${edit.membership_id}`, {
                    method: 'POST',
                    body: JSON.stringify({ roles: editRoles, reason: editReason.trim(), expected_version: edit.row_version }),
                  })
                    .then(async () => {
                      setNotice(t('settingsUsersLive.theRoleMembernameUpdated', { memberName: edit.name }));
                      setEdit(null);
                      await refreshSession();
                    })
                    .catch(async (err: unknown) => {
                      if (err instanceof ApiError && err.code === 'conflict') {
                        setError(message(err));
                        setEdit(null);
                        await refreshSession();
                        return;
                      }
                      setEditError(message(err));
                    })
                    .finally(() => setSavingRoles(false));
                }}
              >
                {t('settingsUsersLive.saveRoles')} </Button>
              <Button variant="ghost" className="h-9" disabled={savingRoles} onClick={() => setEdit(null)}>{t('settingsUsersLive.cancel')}</Button>
            </div>
          </Panel>
        )}

        {isOwner && companyId && (
          <Panel title={t('settingsUsersLive.requestAnAccount')} description={t('settingsUsersLive.theAequitasTeamReviewsRequest')}>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                setError(null);
                void api(`/api/companies/${companyId}/login-requests`, {
                  method: 'POST',
                  body: JSON.stringify({ email, roles: reqRoles, purpose }),
                })
                  .then(() => {
                    setNotice(t('settingsUsersLive.theAccountRequestWasSent'));
                    setEmail('');
                    setPurpose('');
                  })
                  .catch((err: unknown) => setError(message(err)));
              }}
            >
              <Field label={t('settingsUsersLive.workEmail')} htmlFor="request-email">
                <Input id="request-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="h-9 bg-card" />
              </Field>
              <RoleChecks value={reqRoles} onChange={setReqRoles} legend={t('settingsUsersLive.roles')} />
              <Field label={t('settingsUsersLive.purpose')} htmlFor="request-purpose">
                <Textarea id="request-purpose" rows={2} value={purpose} onChange={(event) => setPurpose(event.target.value)} className="bg-card" />
              </Field>
              <Button type="submit" className="h-9"><Send aria-hidden /> {t('settingsUsersLive.sendRequest')}</Button>
            </form>
          </Panel>
        )}

        {isOwner && companyId && (
          <Panel title={t('settingsUsersLive.sessionsAtThisCompany')} description={t('settingsUsersLive.revokingSessionOnlyClosesAccess')} flush>
            <ul className="divide-y text-sm">
              {sessions.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <span>
                    <span className="font-medium break-all">{item.member}</span> {Boolean(item.current) && <Pill tone="accent">{t('settingsUsersLive.thisSession')}</Pill>}
                    <span className="block text-xs text-muted-foreground">{fmt.device(item.user_agent ?? '')}{item.place ? `, ${item.place}` : ''}</span>
                  </span>
                  <Button
                    variant="outline"
                    className="h-8"
                    onClick={() => {
                      void api(`/api/companies/${companyId}/sessions/${item.id}/revoke`, { method: 'POST' })
                        .then(async () => {
                          setNotice(t('settingsUsersLive.sessionRevokedAtThisCompany'));
                          setSessions((list) => list.filter((row) => row.id !== item.id));
                          await refreshSession();
                        })
                        .catch((err: unknown) => setError(message(err)));
                    }}
                  >
                    {t('settingsUsersLive.revoke')} </Button>
                </li>
              ))}
              {!sessions.length && <li className="px-5 py-6 text-sm text-muted-foreground">{t('settingsUsersLive.thereNoOpenSessionsCompany')}</li>}
            </ul>
          </Panel>
        )}

        {isOwner && companyId && (
          <Panel title={t('settingsUsersLive.transferOwnership')} description={t('settingsUsersLive.confirmYourPasswordSuccessorAccepts')}>
            {transfer ? (
              <div className="space-y-3">
                <p className="text-sm">{t('settingsUsersLive.waitingForSuccessor', { name: transfer.to_name })}</p>
                <p className="text-sm text-muted-foreground">{t(transfer.keep_outgoing ? 'settingsUsersLive.youWillStay' : 'settingsUsersLive.youWillLeave')}</p>
                <ConfirmAction
                  allowed={{ ok: true }}
                  label={t('settingsUsersLive.cancelTransfer')}
                  title={t('settingsUsersLive.confirmCancelTransfer')}
                  description={t('settingsUsersLive.cancelTransferText', { name: transfer.to_name })}
                  confirmLabel={t('settingsUsersLive.cancelTransfer')}
                  variant="outline"
                  onConfirm={() => {
                    setError(null);
                    void api(`/api/companies/${companyId}/transfer/cancel`, { method: 'POST' })
                      .then(() => setNotice(t('settingsUsersLive.transferCancelled')))
                      .catch((err: unknown) => setError(message(err)))
                      .finally(() => void refreshSession());
                  }}
                />
              </div>
            ) : (
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  setError(null);
                  void api('/api/step-up', { method: 'POST', body: JSON.stringify({ password: stepPassword }) })
                    .then(() => api(`/api/companies/${companyId}/transfer`, {
                      method: 'POST',
                      body: JSON.stringify({ successor_membership_id: successor, reason, keep_outgoing: keepMe }),
                    }))
                    .then(async () => {
                      setStepPassword('');
                      setKeepMe(false);
                      setNotice(t('settingsUsersLive.ownershipTransferWaiting'));
                      await refreshSession();
                    })
                    .catch((err: unknown) => setError(message(err)));
                }}
              >
                <Field label={t('settingsUsersLive.successor')} htmlFor="successor">
                  <select id="successor" className="h-9 w-full rounded-md border bg-card px-2 text-sm" value={successor} onChange={(event) => setSuccessor(event.target.value)}>
                    <option value="">{t('settingsUsersLive.chooseAMember')}</option>
                    {members.filter((member) => member.membership_id !== session?.company?.membership_id && member.status === 'active').map((member) => (
                      <option key={member.membership_id} value={member.membership_id}>{member.name || member.email}</option>
                    ))}
                  </select>
                </Field>
                <Field label={t('settingsUsersLive.reason')} htmlFor="transfer-reason">
                  <Textarea id="transfer-reason" rows={2} value={reason} onChange={(event) => setReason(event.target.value)} className="bg-card" />
                </Field>
                <fieldset className="space-y-2 text-sm">
                  <legend className="mb-1 font-medium">{t('settingsUsersLive.afterTheTransfer')}</legend>
                  {[false, true].map((keep) => (
                    <label key={String(keep)} className="flex items-start gap-2">
                      <input type="radio" name="keep-outgoing" className="mt-1" checked={keepMe === keep} onChange={() => setKeepMe(keep)} />
                      <span>
                        <span className="font-medium">{t(keep ? 'settingsUsersLive.stayAsMember' : 'settingsUsersLive.leaveTheCompany')}</span>
                        <span className="block text-muted-foreground">{t(keep ? 'settingsUsersLive.stayAsMemberText' : 'settingsUsersLive.leaveTheCompanyText')}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <Field label={t('settingsUsersLive.yourPassword')} htmlFor="step-password">
                  <Input id="step-password" type="password" value={stepPassword} onChange={(event) => setStepPassword(event.target.value)} className="h-9 bg-card" />
                </Field>
                <Button type="submit" className="h-9">{t('settingsUsersLive.startTheOwnershipTransfer')}</Button>
              </form>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
