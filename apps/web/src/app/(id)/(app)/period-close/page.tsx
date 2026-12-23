'use client';

import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Circle, Lock, LockOpen } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useDemo } from '@/components/demo-context';
import { ConfirmAction } from '@/components/confirm';
import { Field, GuardedButton, NoDataYet, PageHeader, Panel, Pill } from '@/components/kit';
import { drafts } from '@/lib/demo-data';
import { LiveOrDemo } from '@/components/books-kit';
import { LivePeriods } from './live';
import { useTranslations } from 'next-intl';

function DemoPeriodClose() {
  const t = useTranslations();

  const { can, periodLocked, setPeriodLocked } = useDemo();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const allowed = can('lock');

  const steps = [
    { done: drafts.length === 0, title: t('periodClose.reviewTheRemainingDrafts'), body: t('periodClose.draftcountDraftsNotPostedYet', { draftCount: drafts.length }), href: '/journal', warn: true },
    { done: true, title: t('periodClose.matchTheBankAccount'), body: t('periodClose.theDifferenceRp0After'), href: '/bank' },
    { done: true, title: t('periodClose.payDecemberPpn'), body: t('periodClose.vatRemittancePostedSummary'), href: '/journal/JE-2026-1206' },
    { done: false, title: t('periodClose.resolveTheTaxException'), body: t('periodClose.fakturFk20260002Not'), href: '/tax/FK-2026-0002', warn: true },
    { done: true, title: t('periodClose.reviewTheTrialBalance'), body: t('periodClose.debitEqualsCreditTotal'), href: '/ledger/trial-balance' },
  ];

  return (
    <>
      <PageHeader title={t('periodClose.closeBooks')} description={t('periodClose.lockingPeriodRejectsNewPostings')} />
      <NoDataYet>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Panel title={t('periodClose.december2026Checklist')} flush>
            <ol className="divide-y">
              {steps.map((s, i) => (
                <li key={s.title} className="flex gap-3.5 px-5 py-4">
                  {s.done ? (
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-label={t('periodClose.done')} />
                  ) : s.warn ? (
                    <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-label={t('periodClose.needsAction')} />
                  ) : (
                    <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-label={t('periodClose.notYet')} />
                  )}
                  <div className="min-w-0 text-sm">
                    <Link prefetch={false} href={s.href} className="font-medium hover:underline">
                      <span className="num mr-1.5 text-muted-foreground">{i + 1}.</span>
                      {s.title}
                    </Link>
                    <p className="mt-0.5 text-muted-foreground">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>

          <div className="space-y-6">
            <Panel title={t('periodClose.periodStatus')}>
              <div className="flex items-center gap-3">
                {periodLocked ? <Lock className="size-5 text-muted-foreground" aria-hidden /> : <LockOpen className="size-5 text-primary" aria-hidden />}
                <div>
                  <div className="font-medium">{t('periodClose.december2026')}</div>
                  <div className="text-sm text-muted-foreground">{periodLocked ? t('periodClose.lockedPostingMonthRejected') : t('periodClose.openForPosting')}</div>
                </div>
                <span className="ml-auto">{periodLocked ? <Pill tone="neutral">{t('periodClose.locked')}</Pill> : <Pill tone="accent">{t('periodClose.open')}</Pill>}</span>
              </div>
              <form
                className="mt-5 space-y-4 border-t pt-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  setTried(true);
                  if (periodLocked && !reason.trim()) return;
                  setPeriodLocked(!periodLocked);
                  setReason('');
                  setTried(false);
                  toast(t('periodClose.prototypeNothingIsSaved'), { description: periodLocked ? t('periodClose.periodReopenedDemo') : t('periodClose.thePeriodLockedDemoSession') });
                }}
              >
                {periodLocked && (
                  <Field label={t('periodClose.reasonForReopening')} htmlFor="reason" hint={t('periodClose.requiredReasonRecordedAuditTrail')}>
                    <Input
                      id="reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      aria-invalid={tried && !reason.trim()}
                      aria-describedby={tried && !reason.trim() ? 'error-reason' : undefined}
                      className="h-9 bg-card"
                    />
                    {tried && !reason.trim() && <p id="error-reason" className="text-xs text-destructive">{t('periodClose.writeReasonBeforeReopeningPeriod')}</p>}
                  </Field>
                )}
                {periodLocked ? (
                  <GuardedButton type="submit" variant="outline" allowed={allowed}>{t('periodClose.reopenDecember2026')}</GuardedButton>
                ) : (
                  <ConfirmAction
                    allowed={allowed}
                    label={t('periodClose.lockDecember2026')}
                    title={t('periodClose.confirmLockDecember2026')}
                    description={t('periodClose.aNewPostingDatedDecember')}
                    confirmLabel={t('audit.lockPeriod')}
                    onConfirm={() => {
                      setPeriodLocked(true);
                      toast(t('periodClose.prototypeNothingIsSaved'), { description: t('periodClose.thePeriodLockedDemoSession') });
                    }}
                  />
                )}
              </form>
            </Panel>

            <Panel title={t('periodClose.anotherPeriod')} flush>
              <ul className="divide-y text-sm">
                <li className="flex items-center justify-between px-5 py-3"><span>{t('periodClose.january2027')}</span><span className="text-muted-foreground">{t('periodClose.notStarted')}</span></li>
                <li className="flex items-center justify-between px-5 py-3"><span>{t('periodClose.november2026')}</span><span className="text-muted-foreground">{t('periodClose.beforeTheBooksStart')}</span></li>
              </ul>
            </Panel>
          </div>
        </div>
      </NoDataYet>
    </>
  );
}

export default function PeriodClosePage() {
  return <LiveOrDemo demo={<DemoPeriodClose />} live={(companyId) => <LivePeriods companyId={companyId} />} />;
}
