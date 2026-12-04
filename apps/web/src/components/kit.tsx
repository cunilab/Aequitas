'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentType, ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useDemo } from './demo-context';

export function PageHeader({ title, description, actions, back }: { title: string; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-block text-sm text-muted-foreground hover:text-foreground hover:underline">
            ‹ {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
        {description && <p className="mt-1 max-w-[70ch] text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, description, action, children, className, flush }: { title?: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn('rounded-lg border bg-card', className)} aria-label={title}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
          <div>
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={flush ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

type Tone = 'neutral' | 'accent' | 'warning' | 'danger' | 'muted';
const TONES: Record<Tone, string> = {
  neutral: 'bg-secondary text-secondary-foreground border-border',
  accent: 'bg-accent text-accent-foreground border-primary/20',
  warning: 'bg-warning-soft text-warning border-warning/25',
  danger: 'bg-danger-soft text-destructive border-destructive/25',
  muted: 'bg-transparent text-muted-foreground border-border',
};

export function Pill({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-5 items-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>
      {children}
    </span>
  );
}

export function EntryStatus({ status }: { status: 'draft' | 'posted' }) {
  return status === 'posted' ? <Pill tone="accent">Diposting</Pill> : <Pill tone="warning">Draf</Pill>;
}

export function EmptyState({ icon: Icon = Inbox, title, children, action }: { icon?: ComponentType<{ className?: string }>; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 rounded-full border bg-background p-3">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <h2 className="text-base font-semibold">{title}</h2>
      {children && <p className="mt-1.5 max-w-[46ch] text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Second demo company has no transactions: every data screen shows this instead. */
export function NoDataYet({ children }: { children: ReactNode }) {
  const { company } = useDemo();
  if (company.hasData) return <>{children}</>;
  return (
    <div className="rounded-lg border bg-card">
      <EmptyState
        title={`${company.name} belum punya transaksi`}
        action={
          <Link href="/jurnal/baru" className={buttonVariants()}>
            Buat jurnal pertama
          </Link>
        }
      >
        Laporan, buku besar dan pajak akan terisi setelah jurnal pertama diposting. Mulai dengan setoran modal atau saldo awal.
      </EmptyState>
    </div>
  );
}

export function LinkButton({ href, children, variant = 'default', className }: { href: string; children: ReactNode; variant?: 'default' | 'outline' | 'ghost' | 'secondary'; className?: string }) {
  return (
    <Link href={href} className={cn(buttonVariants({ variant }), 'h-9 px-3.5', className)}>
      {children}
    </Link>
  );
}

/** A write action the demo role may not be allowed to do; the reason is shown as text, not hidden in a tooltip. */
export function GuardedButton({ allowed, children, onClick, variant = 'default', type = 'button', className }: { allowed: { ok: boolean; reason?: string }; children: ReactNode; onClick?: () => void; variant?: 'default' | 'outline' | 'destructive' | 'secondary'; type?: 'button' | 'submit'; className?: string }) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Button type={type} variant={variant} disabled={!allowed.ok} onClick={onClick} className={cn('h-9 px-3.5', className)}>
        {children}
      </Button>
      {!allowed.ok && <p className="max-w-[40ch] text-xs text-muted-foreground">{allowed.reason}</p>}
    </div>
  );
}

export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Label/value pairs for detail headers. */
export function Facts({ items, className }: { items: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{i.label}</dt>
          <dd className="mt-0.5 text-sm break-words">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Page-level tabs that are real routes (each view has its own URL). */
export function SubNav({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Sub-halaman" className="mb-6 flex gap-1 overflow-x-auto border-b">
      {items.map((i) => {
        const active = pathname === i.href;
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              '-mb-px border-b-2 border-transparent px-3 py-2 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground',
              active && 'border-primary font-medium text-foreground',
            )}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
