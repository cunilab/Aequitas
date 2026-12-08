'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { actorById, actors, companies, roleLabel, type Company, type JournalEntry, type RoleId, type Subscription } from '@/lib/demo-data';
import { appendTrail, setSubscription as storeSubscription, useStore } from '@/lib/demo-store';
import { rp } from '@/lib/format';

type Action = 'draft' | 'post' | 'lock' | 'settings' | 'tax';
/** Account operations with an explicit allowlist while the subscription is restricted (D-28). */
export type AccountOp = 'membership' | 'transfer' | 'support' | 'export' | 'revoke-session' | 'privacy';
const SUSPENDED_ALLOWS: AccountOp[] = ['export', 'revoke-session', 'privacy'];
const ENDED_ALLOWS: AccountOp[] = ['export'];

interface Demo {
  company: Company;
  setCompanyId: (id: string) => void;
  role: RoleId;
  setRole: (r: RoleId) => void;
  actorId: string;
  actorName: string;
  selfApproval: boolean;
  setSelfApproval: (v: boolean) => void;
  periodLocked: boolean;
  setPeriodLocked: (v: boolean) => void;
  /** Demo: with the Admin role, act as the business owner (Andi) or as another Admin (Maya). */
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

const WHO_CAN: Record<Action, RoleId[]> = {
  draft: ['preparer', 'reviewer'],
  post: ['reviewer'],
  lock: ['closer'],
  settings: ['manager'],
  tax: ['preparer', 'reviewer'],
};

export function DemoProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [companyId, setCompany] = useState(companies[0].id);
  const [role, setRole] = useState<RoleId>('reviewer');
  const [selfApproval, setSelfApproval] = useState(false);
  const [periodLocked, setPeriodLocked] = useState(false);
  const [ownerView, setOwnerView] = useState(true);
  const store = useStore();
  const base = companies.find((c) => c.id === companyId)!;
  // Subscription, owner and seat limit live in the shared store, per company.
  const company: Company = { ...base, subscription: store.sub[base.id], owner: store.owner[base.id], seats: store.seats[base.id] };
  const subscription = company.subscription;
  const actor = role === 'manager' && !ownerView ? actorById('maya') : actors.find((a) => a.role === role)!;
  const isOwner = actor.id === company.owner;

  // The demo switch changes the active company's state; grants end on suspension or exit (D-27, D-28).
  const setSubscription = (s: Subscription) => storeSubscription(company.id, s, undefined, 'demo');
  const setCompanyId = (id: string) => setCompany(id);

  const opAllowed: Demo['opAllowed'] = (op) => {
    if (subscription === 'suspended' && !SUSPENDED_ALLOWS.includes(op)) return { ok: false, reason: 'Langganan ditangguhkan: perubahan anggota, kepemilikan dan akses dukungan dinonaktifkan sampai diaktifkan kembali.' };
    if (subscription === 'ended' && !ENDED_ALLOWS.includes(op)) return { ok: false, reason: 'Langganan berakhir: hanya portal ekspor pemilik dan jejak audit yang tersedia.' };
    return { ok: true };
  };

  const can: Demo['can'] = (action, entry) => {
    if (subscription === 'suspended') return { ok: false, reason: 'Langganan ditangguhkan: buku hanya bisa dibaca. Penulisan dan posting diblokir.' };
    if (subscription === 'ended') return { ok: false, reason: 'Langganan berakhir: tidak ada yang bisa menulis atau memposting.' };
    if (role === 'auditor') return { ok: false, reason: 'Auditor hanya dapat membaca.' };
    if (!WHO_CAN[action].includes(role)) {
      const who = WHO_CAN[action].map(roleLabel).join(' atau ');
      return { ok: false, reason: `Hanya ${who} yang dapat melakukan ini.` };
    }
    if (action === 'post' && periodLocked) return { ok: false, reason: 'Periode Desember 2026 terkunci. Posting ditolak sampai dibuka kembali.' };
    if (action === 'post' && entry && entry.draftedBy === actor.id && !selfApproval)
      return { ok: false, reason: 'Anda menyusun draf ini. Draf harus diposting oleh orang lain (persetujuan sendiri nonaktif).' };
    return { ok: true };
  };

  const canDiscard: Demo['canDiscard'] = (draftedBy) => {
    const d = can('draft');
    if (!d.ok) return d;
    const myRoles = store.members.find((m) => m.actor === actor.id)?.roles ?? [actor.role];
    if (draftedBy !== actor.id) return { ok: false, reason: `Hanya penyusun draf ini (${actorById(draftedBy).name}) yang dapat membuangnya.` };
    if (!myRoles.includes('preparer')) return { ok: false, reason: 'Hanya Penyusun yang dapat membuang draf buatannya.' };
    return { ok: true };
  };

  const recordPost: Demo['recordPost'] = (entry, reason) => {
    const self = entry.draftedBy === actor.id;
    const total = entry.lines.reduce((s, l) => s + l.debit, 0);
    appendTrail(company.id, { actor: actor.id, role, action: 'POSTING', target: entry.id, summary: `Draf → diposting senilai ${rp(total)}${self ? ' oleh penyusunnya sendiri' : ''}`, reason: reason || undefined, selfPosted: self || undefined });
  };

  const fakeSave: Demo['fakeSave'] = (href, message) => {
    toast('Prototipe: data tidak disimpan', { description: message });
    if (href) router.push(href);
  };

  return (
    <DemoContext.Provider
      value={{
        company,
        setCompanyId,
        role,
        setRole,
        actorId: actor.id,
        actorName: actor.name,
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
