'use client';

import { useState } from 'react';
import { Lock, LockOpen, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ConfirmAction } from '@/components/confirm';
import { LiveHistory, LoadGate, LoadMore, useSave } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { EmptyState, Field, GuardedButton, Notice, PageHeader, Panel, Pill } from '@/components/kit';
import { books, historyPath, type Period } from '@/lib/books';
import { usePaged } from '@/lib/use-load';
import { useFormat } from '@/i18n/format-hook';

const VALID_MONTH = /^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$/;

export function LivePeriods({ companyId }: { companyId: string }) {
  const t = useTranslations();
  const fmt = useFormat();
  const { can } = useDemo();
  const allowed = can('lock');
  const load = usePaged(companyId, '', books.periods);
  const save = useSave(load.reload);
  const [adding, setAdding] = useState(false);
  const [month, setMonth] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (busy || !VALID_MONTH.test(month.trim())) return;
    const [year, mm] = month.trim().split('-').map(Number);
    setBusy(true);
    const ok = await save(() => books.createPeriod(companyId, { year, month: mm }), t('booksPeriods.created'));
    setBusy(false);
    if (ok) {
      setAdding(false);
      setMonth('');
    }
  };

  const row = (period: Period) => {
    const locked = period.status === 'locked';
    return (
      <li key={period.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
        {locked ? <Lock className="size-5 text-muted-foreground" aria-hidden /> : <LockOpen className="size-5 text-primary" aria-hidden />}
        <div className="min-w-0">
          <div className="font-medium">{fmt.period(period.id)}</div>
          <div className="text-sm text-muted-foreground">{locked ? t('periodClose.lockedPostingMonthRejected') : t('periodClose.openForPosting')}</div>
        </div>
        <span className="ml-auto flex flex-wrap items-start gap-2">
          {locked ? <Pill tone="neutral">{t('periodClose.locked')}</Pill> : <Pill tone="accent">{t('periodClose.open')}</Pill>}
          <LiveHistory path={historyPath(companyId, 'periods', period.id)} record={fmt.period(period.id)} />
          <ConfirmAction
            variant="outline"
            allowed={allowed}
            label={locked ? t('booksPeriods.reopen') : t('booksPeriods.lock')}
            title={locked ? t('booksPeriods.reopenTitle', { period: fmt.period(period.id) }) : t('booksPeriods.lockTitle', { period: fmt.period(period.id) })}
            description={locked ? t('periodClose.requiredReasonRecordedAuditTrail') : t('periodClose.aNewPostingDatedDecember')}
            confirmLabel={locked ? t('booksPeriods.reopenConfirm') : t('audit.lockPeriod')}
            needReason
            onConfirm={(reason) => void save(
              () => books.setPeriodLock(companyId, period.id, locked ? 'reopen' : 'lock', { expected_version: period.row_version, reason }),
              locked ? t('booksPeriods.reopened') : t('booksPeriods.locked'),
            )}
          />
        </span>
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title={t('periodClose.closeBooks')}
        description={t('periodClose.lockingPeriodRejectsNewPostings')}
        actions={<GuardedButton allowed={allowed} onClick={() => setAdding(true)}><Plus /> {t('booksPeriods.add')}</GuardedButton>}
      />
      <Notice tone="info" className="mb-6">{t('booksPeriods.postingLater')}</Notice>
      <LoadGate load={load}>
        {({ items, next, busy, moreError }) => (
          <>
            <Panel title={t('periodClose.periodStatus')} flush>
              {items.length === 0 ? (
                <EmptyState title={t('booksPeriods.empty')}>{t('booksPeriods.emptyHint')}</EmptyState>
              ) : (
                <ul className="divide-y">{items.map(row)}</ul>
              )}
            </Panel>
            <LoadMore next={next} busy={busy} error={moreError} onMore={load.more} />
          </>
        )}
      </LoadGate>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('booksPeriods.add')}</DialogTitle>
            <DialogDescription>{t('booksPeriods.addHint')}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void create(); }}>
            <Field label={t('booksPeriods.month')} htmlFor="period-month" hint={t('booksPeriods.monthFormat')}>
              <Input id="period-month" placeholder="2027-01" value={month} onChange={(event) => setMonth(event.target.value)} className="h-9 bg-card" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>{t('confirm.cancel')}</Button>
              <Button type="submit" disabled={busy || !VALID_MONTH.test(month.trim())}>{t('booksPeriods.add')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
