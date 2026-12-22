'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { actorById, actors, companies, type Company, type JournalEntry, type RoleId, type Subscription } from '@/lib/demo-data';
import { roleLabel } from '@/i18n/labels';
import { whoCan, type BookAction } from '@/lib/role-permissions';
import { appendTrail, setSubscription as storeSubscription, useStore } from '@/lib/demo-store';
import { rp } from '@/lib/format';
import { api, ApiError, type Session } from '@/lib/api';
import { apiErrorText } from '@/lib/api-errors';
import { useSession } from './session-context';
import { demoOffline } from '@/lib/demo-flag';
import { useTranslations } from 'next-intl';

const KNOWN_ROLES: RoleId[] = ['owner', 'preparer', 'reviewer', 'closer', 'manager', 'auditor'];

type Action = BookAction;
/** Account operations with an explicit allowlist while the subscription is restricted (D-28). */
export type AccountOp = 'membership' | 'transfer' | 'support' | 'export' | 'revoke-session' | 'privacy';
const SUSPENDED_ALLOWS: AccountOp[] = ['export', 'revoke-session', 'privacy'];
const ENDED_ALLOWS: AccountOp[] = ['export'];

interface Demo {
  company: Company;
  setCompanyId: (id: string) => void;
  /** Company id the switcher should mark. A live session uses the API id, not the demo book id. */
  activeCompanyId: string;
  switchCompanies: { id: string; name: string }[];
  live: boolean;
  session: Session | null;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  role: RoleId;
  /** The roles to name on screen. A live member can hold none, which `role` cannot express. */
  roleName: string;
  setRole: (r: RoleId) => void;
  actorId: string;
  actorName: string;
  selfApproval: boolean;
  setSelfApproval: (v: boolean) => void;
  periodLocked: boolean;
  setPeriodLocked: (v: boolean) => void;
  /** Demo: with the Manajer role, act as the business owner (Andi) or as another Manajer (Maya). */
  ownerView: boolean;
  setOwnerView: (v: boolean) => void;
  isOwner: boolean;
  /** Subscription state of the active company, shared with the operator area. */
  subscription: Subscription;
  setSubscription: (s: Subscription) => void;
  /** Whether an account operation is open under the current subscription state; `reason` explains a refusal. */
  opAllowed: (op: AccountOp) => { ok: boolean; reason?: string };
  /** Discard a draft: only its creator, holding the Preparer role (D-18). */
  canDiscard: (draftedBy: string) => { ok: boolean; reason?: string };
  /** Audit a posting; a self-approved one carries its required reason (D-18). */
  recordPost: (entry: JournalEntry, reason?: string) => void;
  /** Whether the demo role may do this; `reason` explains a refusal in Indonesian. */
  can: (action: Action, entry?: JournalEntry) => { ok: boolean; reason?: string };
  /** Forms never save: show the prototype toast, then go where the real app would. */
  fakeSave: (href?: string, message?: string) => void;
}

const DemoContext = createContext<Demo | null>(null);

function displayRole(roles: RoleId[], fallback: RoleId): RoleId {
  if (roles.includes('owner')) return 'owner';
  if (roles.includes('auditor')) return 'auditor';
  return roles[0] ?? fallback;
}

export function DemoProvider({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const router = useRouter();
  const { state, refresh, logout } = useSession();
  const session = state.status === 'live' ? state.session : null;
  const live = session !== null;
  // Demo names belong to the offline prototype only, never to a live or a not yet known session.
  const sample = state.status === 'offline' && demoOffline;
  const [companyId, setCompany] = useState(companies[0].id);
  const [roleState, setRole] = useState<RoleId>('reviewer');
  const [selfApproval, setSelfApproval] = useState(false);
  const [periodLocked, setPeriodLocked] = useState(false);
  const [ownerView, setOwnerView] = useState(true);
  const store = useStore();
  const base = companies.find((c) => c.id === companyId)!;
  // Book rows stay on the demo company. A live session replaces the name, role and subscription gate.
  const apiRoles = (session?.company?.roles ?? []).filter((name): name is RoleId => KNOWN_ROLES.includes(name as RoleId));
  const liveStatus = session?.company?.status;
  const subscription: Subscription =
    live && liveStatus && liveStatus in { active: 1, past_due: 1, suspended: 1, ended: 1 }
      ? (liveStatus as Subscription)
      : live
        ? 'active'
        : store.sub[base.id];
  const company: Company = {
    ...base,
    name: session?.company?.name || (sample ? base.name : ''),
    subscription,
    owner: store.owner[base.id],
    seats: store.seats[base.id],
  };
  const role: RoleId = live ? displayRole(apiRoles, 'preparer') : roleState;
  const roleName = !live ? roleLabel(t, role) : apiRoles.length ? apiRoles.map((id) => roleLabel(t, id)).join(', ') : t('demoContext.memberWithoutRole');
  const actor = role === 'manager' && !ownerView && !live ? actorById('maya') : actors.find((a) => a.role === role) ?? actors[0];
  const isOwner = live ? (session?.company?.roles.includes('owner') ?? false) : actor.id === company.owner;
  const actorName = session ? session.identity.name || session.identity.email : sample ? actor.name : '';

  // The demo switch changes the active company's state; grants end on suspension or exit (D-27, D-28).
  const setSubscription = (s: Subscription) => storeSubscription(company.id, s, undefined, 'demo');
  const setCompanyId = (id: string) => {
    if (session?.companies.some((item) => item.id === id)) {
      void api('/api/session/company', { method: 'POST', body: JSON.stringify({ company_id: id }) })
        .then(() => refresh())
        .catch((error: unknown) => {
          toast(error instanceof ApiError ? error.message : apiErrorText('unavailable'));
        });
      return;
    }
    if (!live) setCompany(id);
  };
  const opAllowed: Demo['opAllowed'] = (op) => {
    if (subscription === 'suspended' && !SUSPENDED_ALLOWS.includes(op)) return { ok: false, reason: t('demoContext.subscriptionSuspendedMemberChangesOwnership') };
    if (subscription === 'ended' && !ENDED_ALLOWS.includes(op)) return { ok: false, reason: t('demoContext.subscriptionEndedOnlyOwnersExport') };
    return { ok: true };
  };

  const can: Demo['can'] = (action, entry) => {
    if (subscription === 'suspended') return { ok: false, reason: t('demoContext.subscriptionSuspendedBooksReadOnly') };
    if (subscription === 'ended') return { ok: false, reason: t('demoContext.subscriptionEndedNobodyCanWrite') };
    const acting = live ? apiRoles : [role];
    if (acting.includes('auditor') || (live && acting.length === 0)) {
      return { ok: false, reason: acting.includes('auditor') ? t('demoContext.anAuditorCanOnlyRead') : t('demoContext.thisSessionHasNoRole') };
    }
    const allowed = whoCan(action);
    const allowedRole = acting.some((name) => allowed.includes(name));
    if (!allowedRole) {
      const who = allowed.map((id) => roleLabel(t, id)).join(t('labels.or'));
      return { ok: false, reason: t('demoContext.onlyRolenameCanDoThis', { roleName: who }) };
    }
    if (action === 'post' && periodLocked) return { ok: false, reason: t('demoContext.december2026LockedPostingRefused') };
    if (action === 'post' && entry && entry.draftedBy === actor.id && !selfApproval)
      return { ok: false, reason: t('demoContext.youPreparedDraftSomeoneElse') };
    return { ok: true };
  };

  const canDiscard: Demo['canDiscard'] = (draftedBy) => {
    const d = can('draft');
    if (!d.ok) return d;
    const myRoles = store.members.find((m) => m.actor === actor.id)?.roles ?? [actor.role];
    if (draftedBy !== actor.id) return { ok: false, reason: t('demoContext.onlyPreparerDraftPreparernameCan', { preparerName: actorById(draftedBy).name }) };
    if (!myRoles.includes('preparer')) return { ok: false, reason: t('demoContext.onlyPreparerCanDiscardDraft') };
    return { ok: true };
  };

  const recordPost: Demo['recordPost'] = (entry, reason) => {
    const self = entry.draftedBy === actor.id;
    const total = entry.lines.reduce((s, l) => s + l.debit, 0);
    appendTrail(company.id, { actor: actor.id, role, action: 'POSTING', target: entry.id, summary: t('demoContext.draftPostedForAmountSelfapprovalsuffix', { amount: rp(total), selfApprovalSuffix: self ? t('demoContext.byPreparerSuffix') : '' }), reason: reason || undefined, selfPosted: self || undefined });
  };

  const fakeSave: Demo['fakeSave'] = (href, message) => {
    toast(t('demoContext.prototypeNothingIsSaved'), { description: message });
    if (href) router.push(href);
  };

  return (
    <DemoContext.Provider
      value={{
        company,
        setCompanyId,
        activeCompanyId: session?.company?.id ?? company.id,
        switchCompanies: session
          ? session.companies.map((item) => ({ id: item.id, name: item.name }))
          : sample
            ? companies.map((item) => ({ id: item.id, name: item.name }))
            : [],
        live,
        session,
        refreshSession: refresh,
        logout,
        role,
        roleName,
        setRole,
        actorId: actor.id,
        actorName,
        selfApproval,
        setSelfApproval,
        periodLocked,
        setPeriodLocked,
        ownerView,
        setOwnerView,
        isOwner,
        subscription,
        setSubscription,
        opAllowed,
        canDiscard,
        recordPost,
        can,
        fakeSave,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used inside DemoProvider');
  return ctx;
}
