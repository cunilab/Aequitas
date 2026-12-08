'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  actorById,
  auditEvents,
  bankStatement,
  companies,
  customers,
  DEMO_NOW,
  entryTotal,
  invites as seedInvites,
  invoices,
  members as seedMembers,
  operators,
  posted,
  recentSignIns,
  recordHistory,
  supportRequest,
  taxDocuments,
  type AuditEvent,
  type Invite,
  type Member,
  type PlatformEvent,
  type RoleId,
  type Subscription,
} from './demo-data';

/**
 * Prototype-only shared state: one module-level store, so the customer app and the operator area
 * see the same grant, subscription, seats, sessions and invitations during one browser visit.
 * shortcut: resets on a full page load, upgrade to the real API when it exists.
 */

export type GrantStatus = 'none' | 'pending' | 'active' | 'expired' | 'revoked';
export interface Grant {
  status: GrantStatus;
  operator: string;
  area: string;
  /** Empty means the whole area. */
  records: string[];
  reason: string;
  hours: number;
  requestedAt: string;
  /** Real clock (ms) when access closes; the demo clock shows it as DEMO_NOW plus the remaining time. */
  endsAt?: number;
}
export interface Session { device: string; place: string; since: string }
export interface SignIn { at: string; device: string; place: string; outcome: string }
export interface Transfer { from: string; to: string; deactivate: boolean; reason: string; at: string }

interface State {
  sub: Record<string, Subscription>;
  /** Scheduled cancellation (YYYY-MM-DD); the company keeps working until then. */
  cancelAt: Record<string, string | undefined>;
  seats: Record<string, number>;
  owner: Record<string, string>;
  grant: Record<string, Grant>;
  /** Events appended to a customer's audit trail during this visit. */
  trail: Record<string, AuditEvent[]>;
  platform: PlatformEvent[];
  /** The first company's membership list (the only demo company with staff). */
  members: Member[];
  /** Device session per login identity (actor id or operator id), D-33. */
  sessions: Record<string, Session | undefined>;
  signIns: Record<string, SignIn[]>;
  transfer: Record<string, Transfer | undefined>;
  invites: Invite[];
  /** Email of the identity signed in through the invitation flow. */
  signedIn: string | null;
  /** Alerts addressed to the signed-in member (customer notifications). */
  alerts: { id: string; to: string; at: string; title: string; body: string }[];
  /** Demo state of the first company's emergency rule LR-2026-001 (Aturan khusus perusahaan). */
  localRule: LocalRuleState;
}

export type LocalRuleState = 'draft' | 'pending' | 'scheduled' | 'active' | 'superseded';

const LOAD = Date.now();
const DEMO_NOW_MS = new Date(DEMO_NOW).getTime();
const pad = (n: number) => String(n).padStart(2, '0');
/** Real clock (ms) → demo ISO time "YYYY-MM-DDTHH:mm". */
export function demoIso(ms = Date.now()) {
  const d = new Date(DEMO_NOW_MS + (ms - LOAD));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const requestGrant = (): Grant => ({ status: 'pending', operator: 'rizky', area: supportRequest.area, records: [], reason: supportRequest.reason, hours: supportRequest.hours, requestedAt: supportRequest.requestedAt });

/** "2026-12-31T14:30" plus hours, as a demo ISO time. */
export function plusHours(iso: string, h: number) {
  const d = new Date(new Date(iso).getTime() + h * 3600_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const operatorSessions: Record<string, Session> = {
  rizky: { device: 'Chrome di Linux', place: 'Jakarta', since: '2026-12-31T08:30' },
  nadia: { device: 'Firefox di macOS', place: 'Yogyakarta', since: '2026-12-31T09:05' },
};

function seed(): State {
  const sessions: State['sessions'] = { ...operatorSessions };
  const signIns: State['signIns'] = {};
  for (const m of seedMembers) if (m.session) { sessions[m.actor] = m.session; signIns[m.actor] = [{ at: m.session.since, ...m.session, outcome: 'Masuk' }]; }
  signIns.andi = recentSignIns;
  for (const [id, s] of Object.entries(operatorSessions)) signIns[id] = [{ at: s.since, ...s, outcome: 'Masuk' }];
  return {
    sub: Object.fromEntries(customers.map((c) => [c.id, c.state])),
    cancelAt: {},
    seats: Object.fromEntries(customers.map((c) => [c.id, c.seats])),
    owner: Object.fromEntries(companies.map((c) => [c.id, c.owner])),
    grant: Object.fromEntries(customers.map((c) => [c.id, c.support === 'pending' ? requestGrant() : { ...requestGrant(), status: 'none' as const }])),
    trail: {},
    platform: [],
    members: seedMembers.map((m) => ({ ...m, roles: [...m.roles] })),
    sessions,
    signIns,
    transfer: {},
    invites: seedInvites.map((i) => ({ ...i })),
    signedIn: null,
    alerts: [],
    localRule: 'superseded',
  };
}

let state = seed();
const listeners = new Set<() => void>();
const serverState = state;

export function update(fn: (s: State) => Partial<State>) {
  state = { ...state, ...fn(state) };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const useStore = () => useSyncExternalStore(subscribe, () => state, () => serverState);
export const getStore = () => state;

// ---------------------------------------------------------------------------
// Audit helpers

let nextSeq = auditEvents.length + 1;
export function appendTrail(company: string, e: Omit<AuditEvent, 'seq' | 'at'> & { at?: string }) {
  update((s) => ({ trail: { ...s.trail, [company]: [...(s.trail[company] ?? []), { seq: nextSeq++, at: demoIso(), ...e }] } }));
}
let nextPlatform = 100;
export function appendPlatform(e: Omit<PlatformEvent, 'id' | 'at'>) {
  update((s) => ({ platform: [{ id: nextPlatform++, at: demoIso(), ...e }, ...s.platform] }));
}
export const operatorName = (id: string) => operators.find((o) => o.id === id)?.name ?? id;

// ---------------------------------------------------------------------------
// Subscription (D-27, D-28)

/** Grants survive past due (grace); suspension or exit ends them and drops pending requests. */
export function setSubscription(company: string, to: Subscription, reason?: string, by: 'operator' | 'demo' = 'operator') {
  const from = state.sub[company];
  if (from === to) return;
  const g = state.grant[company];
  const closeGrant = (to === 'suspended' || to === 'ended') && (g.status === 'active' || g.status === 'pending');
  update((s) => ({
    sub: { ...s.sub, [company]: to },
    cancelAt: { ...s.cancelAt, [company]: undefined },
    grant: closeGrant ? { ...s.grant, [company]: { ...g, status: g.status === 'active' ? 'revoked' : 'none' } } : s.grant,
  }));
  if (by === 'operator') appendTrail(company, { actor: 'operator', action: 'SUBSCRIPTION', target: 'Langganan', summary: `Status langganan diubah oleh tim Aequitas`, reason, platform: true });
  if (closeGrant) appendTrail(company, { actor: 'system', action: 'ACCESS', target: 'Akses dukungan', summary: g.status === 'active' ? 'Akses dukungan diakhiri karena langganan tidak aktif' : 'Permintaan akses dukungan dibatalkan karena langganan tidak aktif', platform: true });
}

/** Whether the company may use support access at all (request, approve, enter, read). */
export const supportEntitled = (s: State, company: string) => s.sub[company] === 'active' || s.sub[company] === 'past_due';

// ---------------------------------------------------------------------------
// Support grants (D-30, D-31)

export type GrantForm = Pick<Grant, 'operator' | 'area' | 'records' | 'reason' | 'hours'>;
export function grantNow(company: string, g: GrantForm, elapsedSeconds = 0) {
  update((s) => ({ grant: { ...s.grant, [company]: { ...g, status: 'active', requestedAt: s.grant[company].requestedAt, endsAt: Date.now() + g.hours * 3600_000 - elapsedSeconds * 1000 } } }));
}
export function setGrantStatus(company: string, status: GrantStatus) {
  update((s) => ({ grant: { ...s.grant, [company]: { ...s.grant[company], status } } }));
}
export function requestAccess(company: string, g: GrantForm) {
  update((s) => ({ grant: { ...s.grant, [company]: { ...g, status: 'pending', requestedAt: demoIso() } } }));
}
/** Demo control: put the company's grant into a state directly (the request becomes the grant). */
export function demoGrant(company: string, status: GrantStatus) {
  const base = state.grant[company].status === 'none' ? requestGrant() : state.grant[company];
  if (status === 'active') return grantNow(company, { ...base, records: base.records }, 17 * 60 + 45);
  update((s) => ({ grant: { ...s.grant, [company]: { ...base, status, endsAt: status === 'expired' ? Date.now() : base.endsAt } } }));
}

/** Seconds left on an active grant, ticking; ends the grant at zero (once, for every open view). */
export function useGrant(company: string) {
  const s = useStore();
  const g = s.grant[company];
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (g.status !== 'active') return;
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [g.status]);
  const left = g.status === 'active' && g.endsAt && now ? Math.max(0, Math.round((g.endsAt - now) / 1000)) : null;
  useEffect(() => {
    if (left === 0 && getStore().grant[company].status === 'active') {
      setGrantStatus(company, 'expired');
      appendTrail(company, { actor: 'system', action: 'ACCESS', target: 'Akses dukungan', summary: `Akses dukungan ${operatorName(g.operator)} berakhir otomatis; sesi dukungan ditutup`, platform: true });
    }
  }, [left, company, g.operator]);
  const clock = left === null ? '--:--' : `${pad(Math.floor(left / 60))}:${pad(left % 60)}`;
  return { grant: g, left, clock, until: g.endsAt ? demoIso(g.endsAt) : undefined, entitled: supportEntitled(s, company) };
}

export interface AreaRecord { id: string; date: string; label: string; partyId?: string; amount: number; version: number }
const version = (key: string) => recordHistory[key]?.length ?? 1;

/** Records the support grant may show, by area; only the first demo company has books. */
export function areaRecords(company: string, area: string): AreaRecord[] {
  if (company !== 'nsp') return [];
  switch (area) {
    case 'journal':
      return posted.map((e) => ({ id: e.id, date: e.date, label: e.memo, partyId: e.partyId, amount: entryTotal(e), version: version(`journal:${e.id}`) }));
    case 'sales':
    case 'purchases':
      return invoices.filter((i) => i.kind === area && i.status !== 'draft').map((i) => ({ id: i.id, date: i.date, label: i.description, partyId: i.partyId, amount: i.total, version: version(`invoice:${i.id}`) }));
    case 'bank':
      return bankStatement.lines.map((l) => ({ id: l.id.toUpperCase(), date: l.date, label: l.description, amount: l.amount, version: 1 }));
    case 'tax':
      return taxDocuments.map((t) => ({ id: t.id, date: t.taxPointDate, label: `${t.taxType}`, partyId: t.partyId, amount: t.tax, version: version(`tax:${t.id}`) }));
  }
  return [];
}

// ---------------------------------------------------------------------------
// Membership, seats and invitations (D-34)

export interface TenantLogin { id: string; name: string; email: string; status: 'Aktif' | 'Menunggu aktivasi' | 'Nonaktif'; lastSignIn?: string; owner?: boolean }

/** One membership list per company: staff for the first demo company, operator metadata otherwise. */
export function tenantLogins(s: State, company: string): TenantLogin[] {
  const pending = s.invites.filter((i) => i.company === company && i.status === 'pending').map((i) => ({ id: i.token, name: i.name, email: i.email, status: 'Menunggu aktivasi' as const }));
  if (company === 'nsp')
    return [
      ...s.members.map((m) => ({ id: m.actor, name: actorById(m.actor).name, email: m.email, status: m.active ? ('Aktif' as const) : ('Nonaktif' as const), lastSignIn: m.lastSeen, owner: m.actor === s.owner.nsp })),
      ...pending,
    ];
  const c = customers.find((x) => x.id === company);
  return [...(c?.logins.filter((l) => !pending.some((p) => p.email === l.email)).map((l) => ({ id: l.email, ...l })) ?? []), ...pending];
}
export const seatsUsed = (s: State, company: string) => tenantLogins(s, company).filter((l) => l.status === 'Aktif').length;
export const seatFree = (s: State, company: string) => seatsUsed(s, company) < s.seats[company];

export function setMember(actor: string, patch: Partial<Member>) {
  update((s) => ({ members: s.members.map((m) => (m.actor === actor ? { ...m, ...patch } : m)) }));
}

export function acceptInvite(token: string) {
  const inv = state.invites.find((i) => i.token === token)!;
  update((s) => ({
    invites: s.invites.map((i) => (i.token === token ? { ...i, status: 'used' as const } : i)),
    members: inv.company === 'nsp' && inv.actor ? [...s.members, { actor: inv.actor, email: inv.email, roles: [...inv.roles], active: true, lastSeen: demoIso(), session: { ...THIS_DEVICE, since: demoIso() } }] : s.members,
  }));
  appendTrail(inv.company, { actor: inv.actor ?? 'system', role: inv.roles[0], action: 'MEMBERSHIP', target: inv.email, summary: `Undangan diterima; keanggotaan aktif sebagai ${inv.roles.join(', ')}` });
}

// ---------------------------------------------------------------------------
// Sessions (D-33): one device session per login; company contexts hang off it.

export const THIS_DEVICE = { device: 'Safari di macOS', place: 'Surabaya' };

/** Sign in on this device: replaces the identity's other session once, with audit and an alert to that identity. */
export function signInHere(identity: string, company?: string) {
  const old = state.sessions[identity];
  const now = demoIso();
  if (old && old.device === THIS_DEVICE.device) return; // already replaced: once only
  const isOperator = operators.some((o) => o.id === identity);
  const outcome = old ? `Masuk; sesi di ${old.device} diakhiri` : 'Masuk';
  const session = { ...THIS_DEVICE, since: now };
  update((s) => ({
    sessions: { ...s.sessions, [identity]: session },
    signIns: { ...s.signIns, [identity]: [{ at: now, ...THIS_DEVICE, outcome }, ...(s.signIns[identity] ?? [])] },
    members: s.members.map((m) => (m.actor === identity && m.active ? { ...m, session, lastSeen: now } : m)),
    alerts: isOperator || !old ? s.alerts : [{ id: `alert-${identity}-${now}`, to: identity, at: now, title: 'Masuk dari perangkat baru', body: `${actorById(identity).name} masuk dari ${THIS_DEVICE.device}, sekitar ${THIS_DEVICE.place}. Sesi di ${old.device} diakhiri. Bukan Anda? Ganti kata sandi lalu beri tahu pemilik bisnis.` }, ...s.alerts],
  }));
  if (isOperator) appendPlatform({ operator: operatorName(identity), kind: 'login', summary: `${outcome}. Peringatan masuk dikirim ke ${operatorName(identity)}, bukan ke pelanggan` });
  else if (company && old) appendTrail(company, { actor: identity, action: 'MEMBERSHIP', target: actorById(identity).name, summary: `${outcome} (${THIS_DEVICE.device}, ${THIS_DEVICE.place})` });
}

/** Owner revokes one member's context in this company only; the person's other companies are untouched. */
export function revokeContext(company: string, actor: string, by: string, reason: string) {
  setMember(actor, { session: undefined });
  appendTrail(company, { actor: by, role: 'manager', action: 'MEMBERSHIP', target: actorById(actor).name, summary: 'Sesi di perusahaan ini dicabut', reason });
}

// ---------------------------------------------------------------------------
// Ownership transfer (D-26)

export function acceptTransfer(company: string) {
  const t = state.transfer[company]!;
  update((s) => ({
    owner: { ...s.owner, [company]: t.to },
    transfer: { ...s.transfer, [company]: undefined },
    grant: { ...s.grant, [company]: { ...s.grant[company], status: s.grant[company].status === 'active' ? 'revoked' : s.grant[company].status === 'pending' ? 'none' : s.grant[company].status } },
    members: s.members.map((m) =>
      m.actor === t.to ? { ...m, roles: (m.roles.includes('manager') ? m.roles : [...m.roles, 'manager']) as RoleId[] } : m.actor === t.from && t.deactivate ? { ...m, active: false, session: undefined } : m,
    ),
  }));
  appendTrail(company, { actor: t.to, role: 'manager', action: 'MEMBERSHIP', target: 'Pemilik bisnis', summary: `Alih kepemilikan diterima dengan MFA: ${actorById(t.from).name} → ${actorById(t.to).name}. ${t.deactivate ? 'Keanggotaan pemilik lama dinonaktifkan.' : 'Pemilik lama tetap Admin.'} Semua akses dukungan dicabut.`, reason: t.reason });
}
