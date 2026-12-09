'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { toast } from 'sonner';
import { LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { demoOffline } from '@/lib/demo-flag';
import { useSession } from './session-context';

const NAV = [
  { href: '/admin', label: 'Pelanggan', match: (p: string) => p === '/admin' || p.startsWith('/admin/customers') },
  { href: '/admin/requests', label: 'Permintaan akun', match: (p: string) => p.startsWith('/admin/requests') },
  { href: '/admin/tax-rules', label: 'Aturan pajak', match: (p: string) => p.startsWith('/admin/tax-rules') },
  { href: '/admin/audit', label: 'Audit platform', match: (p: string) => p.startsWith('/admin/audit') },
];

/** Operator forms never save: same prototype toast as the customer app. */
export const fakeAdminSave = (message: string) => toast('Prototipe: data tidak disimpan', { description: message });

/** Operator area shell: a dark top bar, kept visibly apart from the customer app's light sidebar. */
export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, refresh } = useSession();
  const name = state.status === 'live' ? state.session.identity.name : 'Rizky Hidayat';
  useEffect(() => {
    if (state.status === 'signed_out' || (state.status === 'offline' && !demoOffline)) {
      router.replace(state.status === 'signed_out' && state.reason === 'other_device' ? '/login?reason=other-device' : '/login');
    } else if (state.status === 'live' && state.session.identity.kind !== 'operator') {
      router.replace('/dashboard');
    }
  }, [router, state]);
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
        Lewati ke konten
      </a>
      <header className="sticky top-0 z-30 bg-foreground text-background">
        <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center gap-3 px-4 sm:px-8">
          <Link href="/admin" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
            <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
              <path d="M12 3v17M5 20h14M4 8h16" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
              <path d="M4 8l-2.5 6h5L4 8zM20 8l-2.5 6h5L20 8z" fill="currentColor" opacity=".9" />
            </svg>
            Aequitas
          </Link>
          <span className="rounded-sm border border-background/40 px-1.5 py-px text-xs font-semibold">Operator</span>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-background/75 sm:inline">{name}</span>
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-background/80 hover:bg-background/10 hover:text-background"
              onClick={() => {
                void api('/api/logout', { method: 'POST' }).catch(() => undefined).then(async () => {
                  await refresh();
                  router.push('/login');
                });
              }}
            >
              <LogOut className="size-4" aria-hidden /> Keluar
            </button>
          </div>
        </div>
        <nav aria-label="Navigasi operator" className="mx-auto flex w-full max-w-[1200px] gap-1 overflow-x-auto px-2 sm:px-6">
          {NAV.map((n) => {
            const active = n.match(pathname);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? 'page' : undefined}
                className={cn('border-b-2 border-transparent px-3 py-2.5 text-sm whitespace-nowrap text-background/70 hover:text-background', active && 'border-background font-medium text-background')}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main id="content" className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      <footer className="mx-auto w-full max-w-[1200px] px-4 pb-6 text-xs text-muted-foreground sm:px-8">
        Area operator. Hanya data layanan; isi buku pelanggan hanya terbuka lewat akses dukungan yang diberikan pemiliknya.
      </footer>
    </div>
  );
}
