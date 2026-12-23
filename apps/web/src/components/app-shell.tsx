'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Bell,
  BookOpen,
  Building2,
  CircleHelp,
  Contact,
  FileInput,
  FileOutput,
  LogOut,
  Wallet,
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
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { mayLeave } from '@/lib/leave-guard';
import { cn } from '@/lib/utils';
import { notices, roles, SUBSCRIPTIONS, type RoleId, type Subscription } from '@/lib/demo-data';
import { roleCan, roleLabel, subscriptionLabel, uiText } from '@/i18n/labels';
import { demoOffline, demoSwitcher } from '@/lib/demo-flag';
import { books, PERIODS_CHANGED } from '@/lib/books';
import { useJakartaMonth } from '@/lib/current-month';
import { useLoad } from '@/lib/use-load';
import { useDemo } from './demo-context';
import { goToLogin, useSession } from './session-context';
import { AccountGate, StatusBanners } from './account-views';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const NAV = [
  { items: [{ href: '/dashboard', label: 'appShell.navDashboard', icon: LayoutDashboard }] },
  {
    label: 'appShell.navTransactions',
    items: [
      { href: '/sales', label: 'appShell.navSales', icon: FileOutput },
      { href: '/purchases', label: 'appShell.navPurchases', icon: FileInput },
      { href: '/payments', label: 'appShell.navPayments', icon: Wallet },
      { href: '/journal', label: 'appShell.navJournal', icon: NotebookPen },
      { href: '/contacts', label: 'appShell.navContacts', icon: Contact },
    ],
  },
  {
    label: 'appShell.navBooks',
    items: [
      { href: '/ledger', label: 'appShell.navLedger', icon: BookOpen },
      { href: '/reports', label: 'appShell.navReports', icon: FileText },
      { href: '/bank', label: 'appShell.navBank', icon: Landmark },
      { href: '/period-close', label: 'appShell.navClose', icon: Lock },
    ],
  },
  { label: 'appShell.navTax', items: [{ href: '/tax', label: 'appShell.navTaxItem', icon: Receipt }] },
  {
    label: 'appShell.navAdmin',
    items: [
      { href: '/audit', label: 'appShell.navAudit', icon: ScrollText },
      { href: '/settings', label: 'appShell.navSettings', icon: Settings },
      { href: '/help', label: 'appShell.navHelp', icon: CircleHelp },
    ],
  },
] as const;

function Brand() {
  const t = useTranslations();

  return (
    <Link prefetch={false} href="/dashboard" className="flex items-center gap-2.5 px-2 py-1 text-[15px] font-semibold tracking-tight">
      <svg viewBox="0 0 24 24" className="size-6 text-primary" aria-hidden>
        <path d="M12 3v17M5 20h14M4 8h16" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M4 8l-2.5 6h5L4 8zM20 8l-2.5 6h5L20 8z" fill="currentColor" opacity=".9" />
      </svg>
      {t('appShell.brandName')} </Link>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations();

  const pathname = usePathname();
  return (
    <nav aria-label={t('appShell.mainNavigation')} className="space-y-4">
      {NAV.map((group, gi) => (
      <div key={gi}>
      {'label' in group && group.label && <h2 className="mb-1 px-2.5 text-[11px] font-medium tracking-wide text-muted-foreground/80 uppercase">{t(group.label)}</h2>}
      <ul className="space-y-0.5">
        {group.items.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + '/');
          return (
            <li key={href}>
              <Link
                prefetch={false}
                href={href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                  active && 'bg-accent font-medium text-accent-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {t(label)}
              </Link>
            </li>
          );
        })}
      </ul>
      </div>
      ))}
    </nav>
  );
}

function CompanySwitcher() {
  const t = useTranslations();

  const { company, setCompanyId, activeCompanyId, switchCompanies, live } = useDemo();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full items-center gap-2.5 rounded-md border bg-card px-2.5 py-2 text-left text-sm hover:bg-muted"
        aria-label={t('appShell.activeCompanyCompanynameSwitchCompany', { companyName: company.name || t('appShell.chooseCompany') })}
      >
        <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{company.name || (live ? t('appShell.chooseCompany') : '…')}</span>
          {!live && company.name && <span className="block text-xs text-muted-foreground">{company.pkp.status === 'pkp' ? 'PKP' : t('appShell.nonPkp')}, {company.framework}</span>}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('appShell.switchCompany')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={activeCompanyId} onValueChange={(v) => { if (mayLeave()) setCompanyId(String(v)); }}>
            {switchCompanies.map((c) => (
              <DropdownMenuRadioItem key={c.id} value={c.id} closeOnClick>
                {c.name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link prefetch={false} href="/companies" />}>
          <Building2 /> {t('appShell.manageCompanies')} </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NotificationBell() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, live } = useDemo();
  // Notices are still sample data: a live user, or one with no company yet, has nothing to see.
  const shown = !live && company.name ? notices : [];
  const unread = shown.filter((n) => !n.read);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="relative rounded-md p-2 hover:bg-muted" aria-label={t('appShell.notificationsUnreadcountUnread', { unreadCount: unread.length })}>
        <Bell className="size-5 text-muted-foreground" aria-hidden />
        {unread.length > 0 && (
          <span className="num absolute top-1 right-1 grid size-4 place-items-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground" aria-hidden>
            {unread.length}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('appShell.notifications')}</DropdownMenuLabel>
          {shown.slice(0, 4).map((n) => (
            <DropdownMenuItem key={n.id} render={<Link prefetch={false} href={n.href} />} className="items-start py-2">
              <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-primary')} aria-hidden />
              <span className="min-w-0">
                <span className={cn('block text-sm', !n.read && 'font-medium')}>{uiText(t, n.title)}</span>
                <span className="num block text-xs text-muted-foreground">{fmt.dateTime(n.at)}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link prefetch={false} href="/notifications" />} className="justify-center text-primary">
          {t('appShell.viewAllNotifications')} </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const t = useTranslations();

  const { actorName, logout, live, session, role } = useDemo();
  const initials = actorName.split(' ').map((w) => w[0]).join('').slice(0, 2);
  const known: RoleId[] = ['owner', 'preparer', 'reviewer', 'closer', 'manager', 'auditor'];
  const liveRoles = (session?.company?.roles ?? []).filter((name): name is RoleId => known.includes(name as RoleId));
  const roleText = live
    ? liveRoles.length
      ? liveRoles.map((id) => roleLabel(t, id)).join(', ')
      : session?.identity.kind === 'operator'
        ? t('adminShell.operatorBadge')
        : ''
    : roleLabel(t, role);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-muted" aria-label={t('appShell.accountActornameRolesuffix', { actorName: actorName, roleSuffix: roleText ? t('appShell.roleSuffix', { roleText }) : '' })}>
        <span className="grid size-8 place-items-center rounded-full bg-secondary text-xs font-semibold">{initials}</span>
        {roleText && <span className="hidden text-sm sm:inline">{roleText}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {actorName}
            {roleText && <span className="block text-xs font-normal text-muted-foreground">{roleText}</span>}
          </DropdownMenuLabel>
          <DropdownMenuItem render={<Link prefetch={false} href="/profile" />}><UserRound /> {t('appShell.accountProfile')}</DropdownMenuItem>
          <DropdownMenuItem render={<Link prefetch={false} href="/companies" />}><Building2 /> {t('appShell.company')}</DropdownMenuItem>
          <DropdownMenuItem render={<Link prefetch={false} href="/help" />}><CircleHelp /> {t('appShell.help')}</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => { if (mayLeave()) void logout(); }}><LogOut /> {t('appShell.signOut')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RoleSwitcher() {
  const t = useTranslations();

  const { role, setRole, actorName, ownerView, setOwnerView, subscription, setSubscription } = useDemo();
  const label = roleLabel(t, role);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2 rounded-md border border-dashed border-warning/50 bg-warning-soft px-2.5 py-1.5 text-sm text-foreground hover:border-warning"
        aria-label={t('appShell.demoControlActiveRoleLabel', { label })}
      >
        <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">{t('appShell.demo')}</span>
        <UserRound className="hidden size-4 text-muted-foreground sm:block" aria-hidden />
        <span className="hidden sm:inline">{actorName}</span>
        <span className="font-medium">{label}</span>
        {subscription !== 'active' && <span className="hidden rounded-sm border border-warning/40 px-1.5 text-xs text-warning md:inline">{subscriptionLabel(t, subscription)}</span>}
        <ChevronsUpDown className="hidden size-3.5 text-muted-foreground sm:block" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[80vh] w-80 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="leading-snug">
            {t('appShell.demoControlRealAppRole')} </DropdownMenuLabel>
          <DropdownMenuRadioGroup value={role} onValueChange={(v) => setRole(v as RoleId)}>
            {roles.map((r) => (
              <DropdownMenuRadioItem key={r.id} value={r.id} closeOnClick className="items-start py-1.5">
                <span>
                  <span className="block font-medium">{roleLabel(t, r.id)}</span>
                  <span className="block text-xs text-muted-foreground">{roleCan(t, r.id)}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        {role === 'manager' && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t('appShell.activeManagers')}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={ownerView ? 'owner' : 'other'} onValueChange={(v) => setOwnerView(v === 'owner')}>
                <DropdownMenuRadioItem value="owner" closeOnClick>{t('appShell.andiPratamaBusinessOwner')}</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="other" closeOnClick>{t('appShell.mayaKusumaAnotherManager')}</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('appShell.subscriptionStatusOfThisCompany')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={subscription} onValueChange={(v) => setSubscription(v as Subscription)}>
            {SUBSCRIPTIONS.map((s) => (
              <DropdownMenuRadioItem key={s} value={s} closeOnClick>{subscriptionLabel(t, s)}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link prefetch={false} href="/login?reason=other-device" />}>
            <LogOut /> {t('appShell.signOutBecauseSignAnother')} </DropdownMenuItem>
          <DropdownMenuItem render={<Link prefetch={false} href="/admin" />}>
            <UserRound /> {t('appShell.openTheOperatorArea')} </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PeriodChip({ period, locked }: { period: string; locked: boolean }) {
  const t = useTranslations();
  const fmt = useFormat();
  return (
    <Link
      prefetch={false}
      href="/period-close"
      className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
      aria-label={t('appShell.activePeriodPeriodStatus', { period: fmt.period(period), status: locked ? t('appShell.periodLockedLower') : t('appShell.periodOpenLower') })}
    >
      {locked ? <Lock className="size-4 text-muted-foreground" aria-hidden /> : <LockOpen className="size-4 text-primary" aria-hidden />}
      <span className="font-medium whitespace-nowrap sm:hidden">{fmt.period(period).replace(t('appShell.december'), t('appShell.decemberShort'))}</span>
      <span className="hidden font-medium whitespace-nowrap sm:inline">{fmt.period(period)}</span>
      <span className={cn('hidden text-muted-foreground sm:inline')}>{locked ? t('appShell.periodLocked') : t('appShell.periodOpen')}</span>
    </Link>
  );
}

/** This month's status from the API. Shows nothing until it is known, and nothing when it cannot be read: never a guess. */
function LivePeriodChip({ companyId, month }: { companyId: string; month: string }) {
  const load = useLoad(companyId, (company) => books.periodOf(company, month));
  useEffect(() => {
    window.addEventListener(PERIODS_CHANGED, load.reload);
    return () => window.removeEventListener(PERIODS_CHANGED, load.reload);
  });
  if (load.status !== 'ready') return null;
  return <PeriodChip period={month} locked={load.data?.status === 'locked'} />;
}

function PeriodIndicator() {
  const { state } = useSession();
  const { company, periodLocked } = useDemo();
  const month = useJakartaMonth();
  if (state.status === 'live') {
    const companyId = state.session.company?.id;
    // Keyed by company and month: a new month starts a fresh request and never shows the old month's status.
    return companyId ? <LivePeriodChip key={`${companyId}:${month}`} companyId={companyId} month={month} /> : null;
  }
  return state.status === 'offline' && demoSwitcher ? <PeriodChip period={company.activePeriod} locked={periodLocked} /> : null;
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations();
  const { state } = useSession();

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-3">
      <Brand />
      <CompanySwitcher />
      <NavLinks onNavigate={onNavigate} />
      <p className="mt-auto px-2 text-xs leading-relaxed text-muted-foreground">
        {t(state.status === 'live' ? 'appShell.theBooksLiveUseSample' : 'appShell.theBooksStillUseSample')} </p>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations();

  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { state } = useSession();
  const { live, company } = useDemo();
  useEffect(() => {
    if (state.status === 'signed_out') {
      goToLogin(router, state.reason);
    } else if (state.status === 'offline' && !demoOffline) {
      router.replace('/login');
    }
  }, [router, state]);
  return (
    <div className="flex min-h-screen">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
        {t('appShell.skipToContent')} </a>
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar lg:block">
        <div className="sticky top-0 h-screen">
          <Sidebar />
        </div>
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetTitle className="sr-only">{t('appShell.menu')}</SheetTitle>
          <Sidebar onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-md p-2 hover:bg-muted lg:hidden"
            onClick={() => setOpen(true)}
            aria-label={t('appShell.openMenu')}
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <PeriodIndicator />
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {demoSwitcher && !live && <RoleSwitcher />}
            <NotificationBell />
            <UserMenu />
          </div>
        </header>
        <main id="content" className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {company.name && <StatusBanners />}
          <AccountGate>{children}</AccountGate>
        </main>
      </div>
    </div>
  );
}
