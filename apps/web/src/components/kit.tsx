'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentType, ReactNode } from 'react';
import { Inbox, ShieldAlert } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useDemo } from './demo-context';
import { useTranslations } from 'next-intl';

/** Small header badge for screens that belong to a later PRD phase. */
export function PhaseBadge({ phase, label }: { phase: 2 | 3; label?: string }) {
  const t = useTranslations();

  return (
    <Pill tone="muted" className="border-dashed align-middle">
      {label ?? t('kit.phasePhase', { phase })}
    </Pill>
  );
}

export function PageHeader({ title, description, actions, back, phase }: { title: string; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string }; phase?: 2 | 3 }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-block text-sm text-muted-foreground hover:text-foreground hover:underline">
            ‹ {back.label}
          </Link>
        )}
        <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight text-balance">
          {title}
          {phase && <PhaseBadge phase={phase} />}
        </h1>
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
  const t = useTranslations();

  return status === 'posted' ? <Pill tone="accent">{t('kit.posted')}</Pill> : <Pill tone="warning">{t('kit.draft')}</Pill>;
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
  const t = useTranslations();

  const { company } = useDemo();
  if (company.hasData) return <>{children}</>;
  return (
    <div className="rounded-lg border bg-card">
      <EmptyState
        title={t('kit.companynameHasNoTransactionsYet', { companyName: company.name })}
        action={
          <Link href="/journal/new" className={buttonVariants()}>
            {t('kit.createTheFirstJournal')} </Link>
        }
      >
        {t('kit.reportsGeneralLedgerTaxFill')} </EmptyState>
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
  const t = useTranslations();

  const pathname = usePathname();
  return (
    <nav aria-label={t('kit.section')} className="mb-6 flex gap-1 overflow-x-auto border-b">
      {items.map((i) => {
        const [path, query] = i.href.split('?');
        const active = pathname === path;
        return (
          <Link
            key={path}
            href={i.href}
            // A query changes with every filter: do not ask the server for each one before it is clicked.
            prefetch={query ? false : undefined}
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

/** Whole-screen permission refusal for the demo role (the real check lives in apps/api). */
export function Denied({ reason, children }: { reason: string; children?: ReactNode }) {
  const t = useTranslations();

  return (
    <div className="rounded-lg border bg-card">
      <EmptyState icon={ShieldAlert} title={t('kit.youDoNotHaveAccess')}>
        {reason} {children}
      </EmptyState>
    </div>
  );
}

/** Segmented filter (aria-pressed buttons), same look as the journal status filter. */
export function Segmented<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { id: T; label: string; count?: number }[] }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-md border bg-card p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn('rounded-[5px] px-3 py-1.5 text-sm text-muted-foreground', value === o.id && 'bg-secondary font-medium text-foreground')}
        >
          {o.label}
          {o.count !== undefined && <span className="num ml-1.5 text-xs text-muted-foreground">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

const DOC_TONE = { draft: 'warning', posted: 'neutral', partial: 'neutral', paid: 'accent', voided: 'muted' } as const;
const DOC_KEY = {
  draft: 'kit.draft',
  posted: 'kit.posted',
  partial: 'docList.partlyPaid',
  paid: 'docList.paid',
  voided: 'taxVat.voided',
} as const;

export function DocStatusPill({ status }: { status: keyof typeof DOC_TONE }) {
  const t = useTranslations();
  return <Pill tone={DOC_TONE[status]}>{t(DOC_KEY[status])}</Pill>;
}

/** Inline notice band (warning / info / danger) used above forms and details. */
export function Notice({ tone = 'warning', icon: Icon, children, className }: { tone?: 'warning' | 'info' | 'danger'; icon?: ComponentType<{ className?: string }>; children: ReactNode; className?: string }) {
  const styles = {
    warning: 'border-warning/30 bg-warning-soft text-warning',
    info: 'border-primary/20 bg-accent text-accent-foreground',
    danger: 'border-destructive/30 bg-danger-soft text-destructive',
  }[tone];
  return (
    <div className={cn('flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm', styles, className)}>
      {Icon && <Icon className="mt-0.5 size-4 shrink-0" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
