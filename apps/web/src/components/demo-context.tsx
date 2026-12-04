'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { actors, companies, roleLabel, type Company, type JournalEntry, type RoleId } from '@/lib/demo-data';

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
  /** Whether the demo role may do this; `reason` explains a refusal in Indonesian. */
  can: (action: Action, entry?: JournalEntry) => { ok: boolean; reason?: string };
  /** Forms never save: show the prototype toast, then go where the real app would. */
  fakeSave: (href?: string, message?: string) => void;
}

const DemoContext = createContext<Demo | null>(null);

const WHO_CAN: Record<Action, RoleId[]> = {
  draft: ['penyusun', 'peninjau'],
  post: ['peninjau'],
  lock: ['penutup'],
  settings: ['admin'],
  tax: ['penyusun', 'peninjau'],
};

export function DemoProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [companyId, setCompanyId] = useState(companies[0].id);
  const [role, setRole] = useState<RoleId>('peninjau');
  const [selfApproval, setSelfApproval] = useState(false);
  const [periodLocked, setPeriodLocked] = useState(false);
  const actor = actors.find((a) => a.role === role)!;

  const can: Demo['can'] = (action, entry) => {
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
        company: companies.find((c) => c.id === companyId)!,
        setCompanyId,
        role,
        setRole,
        actorId: actor.id,
        actorName: actor.name,
        selfApproval,
        setSelfApproval,
        periodLocked,
        setPeriodLocked,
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
