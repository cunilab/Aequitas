'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  BookOpen,
  Building2,
  ChevronsUpDown,
  FileText,
  Landmark,
  LayoutDashboard,
  Lock,
  LockOpen,
  Menu,
  NotebookPen,
  Receipt,
  ScrollText,
  Settings,
  UserRound,
} from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { companies, roles, type RoleId } from '@/lib/demo-data';
import { period } from '@/lib/format';
import { useDemo } from './demo-context';

const NAV = [
  { href: '/dasbor', label: 'Dasbor', icon: LayoutDashboard },
  { href: '/jurnal', label: 'Jurnal', icon: NotebookPen },
  { href: '/buku-besar', label: 'Buku Besar', icon: BookOpen },
  { href: '/laporan', label: 'Laporan', icon: FileText },
  { href: '/pajak', label: 'Pajak', icon: Receipt },
  { href: '/bank', label: 'Bank', icon: Landmark },
  { href: '/tutup-buku', label: 'Tutup Buku', icon: Lock },
  { href: '/audit', label: 'Jejak Audit', icon: ScrollText },
  { href: '/pengaturan', label: 'Pengaturan', icon: Settings },
];

function Brand() {
  return (
    <Link href="/dasbor" className="flex items-center gap-2.5 px-2 py-1 text-[15px] font-semibold tracking-tight">
      <svg viewBox="0 0 24 24" className="size-6 text-primary" aria-hidden>
        <path d="M12 3v17M5 20h14M4 8h16" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M4 8l-2.5 6h5L4 8zM20 8l-2.5 6h5L20 8z" fill="currentColor" opacity=".9" />
      </svg>
      Aequitas
    </Link>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigasi utama">
      <ul className="space-y-0.5">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + '/');
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                  active && 'bg-accent font-medium text-accent-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function CompanySwitcher() {
  const { company, setCompanyId } = useDemo();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full items-center gap-2.5 rounded-md border bg-card px-2.5 py-2 text-left text-sm hover:bg-muted"
        aria-label={`Perusahaan aktif: ${company.name}. Ganti perusahaan`}
      >
        <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{company.name}</span>
          <span className="block text-xs text-muted-foreground">{company.pkp.status === 'pkp' ? 'PKP' : 'Non-PKP'}, {company.framework}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Ganti perusahaan</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={company.id} onValueChange={(v) => setCompanyId(String(v))}>
            {companies.map((c) => (
              <DropdownMenuRadioItem key={c.id} value={c.id}>
                {c.name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RoleSwitcher() {
  const { role, setRole, actorName } = useDemo();
  const label = roles.find((r) => r.id === role)!.label;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2 rounded-md border border-dashed border-warning/50 bg-warning-soft px-2.5 py-1.5 text-sm text-foreground hover:border-warning"
        aria-label={`Kontrol demo, peran aktif ${label}. Ganti peran`}
      >
        <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">Demo</span>
        <UserRound className="size-4 text-muted-foreground" aria-hidden />
        <span className="hidden sm:inline">{actorName}</span>
        <span className="font-medium">{label}</span>
        <ChevronsUpDown className="size-3.5 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="leading-snug">
            Kontrol demo. Di aplikasi sungguhan, peran berasal dari keanggotaan Anda dan tidak bisa diganti di sini.
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup value={role} onValueChange={(v) => setRole(v as RoleId)}>
            {roles.map((r) => (
              <DropdownMenuRadioItem key={r.id} value={r.id} className="items-start py-1.5">
                <span>
                  <span className="block font-medium">{r.label}</span>
                  <span className="block text-xs text-muted-foreground">{r.can}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PeriodIndicator() {
  const { company, periodLocked } = useDemo();
  return (
    <Link
      href="/tutup-buku"
      className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
      aria-label={`Periode aktif ${period(company.activePeriod)}, ${periodLocked ? 'terkunci' : 'terbuka'}`}
    >
      {periodLocked ? <Lock className="size-4 text-muted-foreground" aria-hidden /> : <LockOpen className="size-4 text-primary" aria-hidden />}
      <span className="font-medium whitespace-nowrap">{period(company.activePeriod)}</span>
      <span className={cn('hidden text-muted-foreground sm:inline')}>{periodLocked ? 'Terkunci' : 'Terbuka'}</span>
    </Link>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-5 p-3">
      <Brand />
      <CompanySwitcher />
      <NavLinks onNavigate={onNavigate} />
      <p className="mt-auto px-2 text-xs leading-relaxed text-muted-foreground">
        Prototipe tampilan. Data contoh, tidak ada yang disimpan.
      </p>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen">
      <a href="#konten" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
        Lewati ke konten
      </a>
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar lg:block">
        <div className="sticky top-0 h-screen">
          <Sidebar />
        </div>
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Sidebar onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-md p-2 hover:bg-muted lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Buka menu"
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <PeriodIndicator />
          <div className="ml-auto">
            <RoleSwitcher />
          </div>
        </header>
        <main id="konten" className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
