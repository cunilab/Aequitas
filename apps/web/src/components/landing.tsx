import type { Metadata } from 'next';
import Link from 'next/link';
import { BookCheck, History, Landmark, Lock, Scale, Users } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { LinkButton, PhaseBadge, Pill } from '@/components/kit';
import { balanceOf, drafts, entryTotal, grossPosted, statements } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import shape from '../../messages/id/landing.json';

const ICONS = [Scale, Users, BookCheck, Landmark, Lock, History] as const;

export async function landingMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing');
  return {
    title: t('title'),
    description: t('description'),
    alternates: { languages: { id: '/', en: '/en' } },
  };
}

function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M12 3v17M5 20h14M4 8h16" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M4 8l-2.5 6h5L4 8zM20 8l-2.5 6h5L20 8z" fill="currentColor" opacity=".9" />
    </svg>
  );
}

/** Sample ledger names stay Indonesian. The surrounding labels follow the page language. */
async function DashboardMock() {
  const t = await getTranslations('landing');
  const s = statements();
  const total = grossPosted();
  const figures = [
    { label: t('mock.cash'), value: balanceOf('1-1010') },
    { label: t('mock.receivables'), value: balanceOf('1-1020') },
    { label: t('mock.profit'), value: s.profit },
  ];
  return (
    <div role="img" aria-label={t('visual.label')} className="overflow-hidden rounded-lg border bg-card shadow-[0_1px_2px_rgb(21_25_28/0.04),0_12px_32px_-12px_rgb(21_25_28/0.12)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3 sm:px-5">
        <Mark className="size-4 text-primary" />
        <span className="text-sm font-medium">{t('mock.company')}</span>
        <span className="text-sm text-muted-foreground">{t('mock.period')}</span>
        <Pill tone="accent" className="ml-auto">{t('mock.open')}</Pill>
      </div>
      <div className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {figures.map((f) => (
          <div key={f.label} className="flex items-baseline justify-between gap-4 px-4 py-3 sm:block sm:px-5 sm:py-4">
            <div className="text-xs text-muted-foreground">{f.label}</div>
            <div className="num font-semibold tracking-tight sm:mt-1 sm:text-lg">{rp(f.value)}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 border-t lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:divide-x">
        <div className="min-w-0 px-4 py-4 sm:px-5">
          <div className="mb-2 text-sm font-medium">{t('mock.awaiting')}</div>
          <ul className="divide-y text-sm">
            {drafts.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2.5">
                <span className="num hidden w-36 shrink-0 text-muted-foreground sm:block">{e.id}</span>
                <span className="min-w-0 flex-1 truncate">{e.memo}</span>
                <span className="num text-right">{num(entryTotal(e))}</span>
                <Pill tone="warning">{t('mock.draft')}</Pill>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 border-t px-4 py-4 sm:px-5 lg:border-t-0">
          <div className="mb-2 text-sm font-medium">{t('mock.trial')}</div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">{t('mock.debit')}</dt><dd className="num">{num(total)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">{t('mock.credit')}</dt><dd className="num">{num(total)}</dd></div>
          </dl>
          <div className="mt-3 rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground">{t('mock.balanced')}</div>
        </div>
      </div>
    </div>
  );
}

export async function Landing() {
  const t = await getTranslations('landing');
  const locale = await getLocale();
  const home = locale === 'en' ? '/en' : '/';
  const docs = locale === 'en' ? '/docs/en' : '/docs';
  const langLink = (className: string) => (
    <a href={t('switchTo.href')} hrefLang={t('switchTo.lang')} lang={t('switchTo.lang')} className={className}>
      <span className="sm:hidden" aria-hidden>{t('switchTo.short')}</span>
      <span className="hidden sm:inline">{t('switchTo.label')}</span>
      <span className="sr-only sm:hidden">{t('switchTo.label')}</span>
    </a>
  );
  const section = 'mx-auto w-full max-w-6xl px-5 sm:px-8';

  return (
    <>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm">
        {t('mock.skip')}
      </a>
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
        <div className={`${section} flex h-14 items-center gap-2 sm:gap-6`}>
          <Link href={home} className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <Mark className="size-6 text-primary" />
            {t('mock.brand')}
          </Link>
          <nav aria-label={t('nav.menu')} className="hidden lg:block">
            <ul className="flex gap-5 text-sm text-muted-foreground">
              <li><a href="#features" className="hover:text-foreground">{t('nav.features')}</a></li>
              <li><a href="#how-it-works" className="hover:text-foreground">{t('nav.how')}</a></li>
              <li><a href="#tax" className="hover:text-foreground">{t('nav.tax')}</a></li>
              <li><a href="#pricing" className="hover:text-foreground">{t('nav.pricing')}</a></li>
              <li><a href="#faq" className="hover:text-foreground">{t('nav.faq')}</a></li>
              <li><a href={docs} className="hover:text-foreground">{t('nav.docs')}</a></li>
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            {langLink('rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground')}
            <LinkButton href="/login" className="px-2.5 sm:px-3.5">{t('nav.signIn')}</LinkButton>
          </div>
        </div>
      </header>

      <main id="content" className="flex-1">
        <section aria-labelledby="title" className={`${section} pt-14 pb-12 sm:pt-20 sm:pb-16`}>
          <h1 id="title" className="max-w-[20ch] text-[2rem] leading-[1.15] font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.1]">
            {t('hero.title')}
          </h1>
          <p className="mt-5 max-w-[62ch] text-base leading-relaxed text-muted-foreground sm:text-lg">{t('hero.body')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <LinkButton href="/login" className="h-10 px-4">{t('hero.primary')}</LinkButton>
            <a href={docs} className={buttonVariants({ variant: 'outline', className: 'h-10 px-4' })}>{t('hero.secondary')}</a>
          </div>
          <p className="mt-6 max-w-[62ch] text-sm text-muted-foreground">{t('hero.accounts')} {t('hero.status')}</p>

          <figure className="mt-12 sm:mt-16">
            <DashboardMock />
            <figcaption className="mt-3 text-sm text-muted-foreground">{t('visual.caption')}</figcaption>
          </figure>
        </section>

        <section id="features" aria-labelledby="features-title" className="scroll-mt-16 border-t bg-card">
          <div className={`${section} py-16 sm:py-20`}>
            <h2 id="features-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('features.title')}</h2>
            <p className="mt-3 max-w-[60ch] text-muted-foreground">{t('features.intro')}</p>
            <ul className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
              {ICONS.map((Icon, i) => (
                <li key={t(`features.items.${i}.title` as 'features.items.0.title')} className="border-t pt-5">
                  <Icon className="size-5 text-primary" aria-hidden />
                  <h3 className="mt-3 font-medium">{t(`features.items.${i}.title` as 'features.items.0.title')}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(`features.items.${i}.body` as 'features.items.0.body')}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-16 border-t">
          <div className={`${section} py-16 sm:py-20`}>
            <h2 id="how-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('how.title')}</h2>
            <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
              {[0, 1, 2, 3].map((i) => (
                <li key={t(`how.steps.${i}.title` as 'how.steps.0.title')} className="relative">
                  <div className="flex items-center gap-3">
                    <span className="num flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/40 text-sm font-medium text-primary" aria-hidden>{i + 1}</span>
                    {i < 3 && <span className="hidden h-px flex-1 bg-border lg:block" aria-hidden />}
                  </div>
                  <h3 className="mt-4 font-medium">{t(`how.steps.${i}.title` as 'how.steps.0.title')}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground lg:pr-4">{t(`how.steps.${i}.body` as 'how.steps.0.body')}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="tax" aria-labelledby="tax-title" className="scroll-mt-16 border-t bg-card">
          <div className={`${section} py-16 sm:py-20`}>
            <h2 id="tax-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('tax.title')}</h2>
            <p className="mt-3 max-w-[68ch] leading-relaxed text-muted-foreground">{t('tax.intro')}</p>
            <table className="mt-10 w-full text-sm">
              <thead className="sr-only md:not-sr-only">
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="pb-2.5 font-normal md:w-48">{t('tax.ruleHead')}</th>
                  <th scope="col" className="pb-2.5 font-normal">{t('tax.bodyHead')}</th>
                  <th scope="col" className="pb-2.5 font-normal md:w-44"><span className="sr-only">{t('mock.status')}</span></th>
                </tr>
              </thead>
              <tbody>
                {[0, 1, 2, 3, 4].map((i) => {
                  const phase = shape.tax.rows[String(i) as '1'].phase;
                  return (
                  <tr key={t(`tax.rows.${i}.rule` as 'tax.rows.0.rule')} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 border-b py-4 md:table-row md:py-0">
                    <th scope="row" className="text-left font-medium md:py-4 md:pr-6 md:align-top">{t(`tax.rows.${i}.rule` as 'tax.rows.0.rule')}</th>
                    <td className="col-span-2 row-start-2 leading-relaxed text-muted-foreground md:py-4 md:pr-6 md:align-top">{t(`tax.rows.${i}.body` as 'tax.rows.0.body')}</td>
                    <td className="col-start-2 row-start-1 text-right md:py-4 md:align-top">
                      {phase ? <PhaseBadge phase={phase as 2 | 3} label={t('tax.later', { phase })} /> : <Pill tone="accent">{t('tax.now')}</Pill>}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="text-sm font-medium">{t('tax.outTitle')}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t('tax.out')}</p>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground md:pt-6">{t('tax.note')}</p>
            </div>
          </div>
        </section>

        <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-16 border-t">
          <div className={`${section} grid gap-8 py-16 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16`}>
            <div>
              <h2 id="pricing-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('pricing.title')}</h2>
              <p className="mt-3 max-w-[48ch] leading-relaxed text-muted-foreground">{t('pricing.body')}</p>
            </div>
            <ul className="grid gap-6 sm:grid-cols-2">
              {[0, 1].map((i) => (
                <li key={t(`pricing.items.${i}.title` as 'pricing.items.0.title')} className="rounded-lg border border-dashed p-5">
                  <h3 className="font-medium">{t(`pricing.items.${i}.title` as 'pricing.items.0.title')}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(`pricing.items.${i}.body` as 'pricing.items.0.body')}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16 border-t bg-card">
          <div className={`${section} grid gap-8 py-16 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16`}>
            <h2 id="faq-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('faq.title')}</h2>
            <div className="divide-y border-y">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                <details key={t(`faq.items.${i}.q` as 'faq.items.0.q')} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium [&::-webkit-details-marker]:hidden">
                    {t(`faq.items.${i}.q` as 'faq.items.0.q')}
                    <span className="text-lg leading-none text-muted-foreground transition-transform group-open:rotate-45 motion-reduce:transition-none" aria-hidden>+</span>
                  </summary>
                  <p className="max-w-[65ch] pb-5 text-sm leading-relaxed text-muted-foreground">{t(`faq.items.${i}.a` as 'faq.items.0.a')}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="cta-title" className="border-t bg-primary text-primary-foreground">
          <div className={`${section} flex flex-col items-start gap-6 py-14 md:flex-row md:items-center md:justify-between`}>
            <div>
              <h2 id="cta-title" className="text-2xl font-semibold tracking-tight">{t('cta.title')}</h2>
              <p className="mt-2 max-w-[56ch] text-primary-foreground/85">{t('cta.body')}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <LinkButton href="/login" variant="secondary" className="h-10 px-4">{t('nav.signIn')}</LinkButton>
              <a href={docs} className={buttonVariants({ variant: 'ghost', className: 'h-10 border-primary-foreground/40 px-4 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground' })}>{t('hero.secondary')}</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className={`${section} flex flex-col gap-6 py-10 text-sm text-muted-foreground md:flex-row md:items-start md:justify-between`}>
          <div className="space-y-2">
            <Link href={home} className="flex items-center gap-2 font-semibold text-foreground">
              <Mark className="size-5 text-primary" />
              {t('mock.brand')}
            </Link>
            <p className="max-w-[48ch]">{t('footer.law')}</p>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            <li><a href={docs} className="hover:text-foreground">{t('nav.docs')}</a></li>
            <li><Link href="/login" className="hover:text-foreground">{t('nav.signIn')}</Link></li>
            <li>{t('footer.language')}: {langLink('hover:text-foreground underline underline-offset-4')}</li>
          </ul>
        </div>
      </footer>
    </>
  );
}
