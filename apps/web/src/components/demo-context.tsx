'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { actorById, actors, companies, roleLabel, type Company, type JournalEntry, type RoleId, type Subscription } from '@/lib/demo-data';

type Action = 'draft' | 'post' | 'lock' | 'settings' | 'tax';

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
  /** Demo: subscription state of the active company (resets to its recorded state on switch). */
  subscription: Subscription;
  setSubscription: (s: Subscription) => void;
  /** Demo: support access state of the active company. */
  support: 'none' | 'pending' | 'active';
  setSupport: (s: 'none' | 'pending' | 'active') => void;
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
  settings: ['admin'],
  tax: ['preparer', 'reviewer'],
};

export function DemoProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [companyId, setCompany] = useState(companies[0].id);
  const [role, setRole] = useState<RoleId>('reviewer');
  const [selfApproval, setSelfApproval] = useState(false);
  const [periodLocked, setPeriodLocked] = useState(false);
  const [ownerView, setOwnerView] = useState(true);
  const [subscription, setSubscriptionState] = useState<Subscription>(companies[0].subscription);
  const [support, setSupport] = useState<Demo['support']>('pending');
  const company = companies.find((c) => c.id === companyId)!;
  const actor = role === 'admin' && !ownerView ? actorById('maya') : actors.find((a) => a.role === role)!;
  const isOwner = actor.id === company.owner;

  // Suspension or exit ends any support grant (D-27, D-28).
  const setSubscription = (s: Subscription) => {
    setSubscriptionState(s);
    if (s === 'suspended' || s === 'ended') setSupport('none');
  };

  const setCompanyId = (id: string) => {
    setCompany(id);
    setSubscription(companies.find((c) => c.id === id)!.subscription);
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
        support,
        setSupport,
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
