'use client';

import { useState } from 'react';
import { History, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { DEMO_NOW, type Version } from '@/lib/demo-data';
import { date, dateTime } from '@/lib/format';
import { Choice } from './choice';
import { ConfirmAction } from './confirm';
import { Pill } from './kit';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

type Change = { field: string; from: string; to: string };

function diff(before: Record<string, string> | undefined, after: Record<string, string>): Change[] {
  if (!before) return [];
  return Object.keys({ ...before, ...after })
    .filter((k) => before[k] !== after[k])
    .map((k) => ({ field: k, from: before[k] ?? '—', to: after[k] ?? '—' }));
}

function ChangeList({ changes }: { changes: Change[] }) {
  const t = useTranslations();

  if (!changes.length) return <p className="text-xs text-muted-foreground">{t('history.theContentsDidNotChange')}</p>;
  return (
    <dl className="space-y-1.5 text-sm">
      {changes.map((c) => (
        <div key={c.field} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
          <dt className="text-muted-foreground">{c.field}</dt>
          <dd className="min-w-0 break-words">
            <del className="text-muted-foreground decoration-muted-foreground/60">{c.from}</del>
            <span className="mx-1.5 text-muted-foreground" aria-label="menjadi">→</span>
            <ins className="no-underline">{c.to}</ins>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * "Riwayat" for a record detail screen: version timeline with field diffs, an as-of view,
 * and restore-as-new-version for editable masters and eligible drafts (D-29).
 * `restore` says whether restoring is allowed here and, if not, why.
 */
export function HistoryButton({ record, versions, restore, onRestore }: { record: string; versions: Version[]; restore: { ok: boolean; reason?: string }; onRestore: (msg: string) => void }) {
  const t = useTranslations();
  const fmt = useFormat();

  const [open, setOpen] = useState(false);
  const latest = versions[versions.length - 1];
  const [asOf, setAsOf] = useState(DEMO_NOW);
  const [target, setTarget] = useState(String(versions.length > 1 ? versions[versions.length - 2].v : latest.v));
  // Latest version committed at or before the chosen WIB minute; the version sequence breaks ties.
  const asOfVersion = asOf ? [...versions].sort((a, b) => a.at.localeCompare(b.at) || a.v - b.v).filter((v) => v.at <= asOf).pop() : undefined;
  const targetVersion = versions.find((v) => String(v.v) === target)!;
  const restoreChanges = diff(latest.values, targetVersion.values);
  const restoreAllowed = !restore.ok ? restore : versions.length < 2 ? { ok: false, reason: t('history.thereNoEarlierVersionRestore') } : restore;

  return (
    <>
      <Button variant="outline" className="h-9 px-3.5" onClick={() => setOpen(true)}>
        <History aria-hidden /> {t('history.history')} </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-xl">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle>{t('history.history')}</SheetTitle>
            <SheetDescription>
              {record}{t('history.savedVersionsRetentionSuffix')} </SheetDescription>
          </SheetHeader>

          <section aria-labelledby="as-of-title" className="border-b px-5 py-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 id="as-of-title" className="text-sm font-semibold">{t('history.viewDateTime')}</h3>
                <p className="text-xs text-muted-foreground">{t('history.showNoteLastVersionSaved')}</p>
              </div>
              <label className="sr-only" htmlFor="as-of-date">{t('history.dateAndTimeWib')}</label>
              <Input id="as-of-date" type="datetime-local" step={60} value={asOf} onChange={(e) => setAsOf(e.target.value.slice(0, 16))} aria-describedby="as-of-result" className="num block h-9 w-56 bg-card" />
            </div>
            <div id="as-of-result" className="mt-3 rounded-md border bg-background p-3">
              {!asOf ? (
                <p className="text-sm text-muted-foreground">{t('history.chooseDateTimeSeeNote')}</p>
              ) : asOfVersion ? (
                <>
                  <p className="mb-2 text-xs text-muted-foreground">
                    {t('history.at')} {fmt.dateTime(asOf)} {t('history.wibColon')} <span className="font-medium text-foreground">{t('history.versionPrefix')}{asOfVersion.v}</span>{t('history.savedSuffix')} {fmt.dateTime(asOfVersion.at)}
                  </p>
                  <dl className="space-y-1 text-sm">
                    {Object.entries(asOfVersion.values).map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className="min-w-0 break-words">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{t('history.theNoteNotCreated')} {fmt.dateTime(asOf)} {t('history.wibFirstVersionSaved')} {fmt.dateTime(versions[0].at)}.</p>
              )}
            </div>
          </section>

          <section aria-labelledby="timeline-title" className="border-b px-5 py-4">
            <h3 id="timeline-title" className="mb-3 text-sm font-semibold">{t('history.version')}</h3>
            <ol className="space-y-4">
              {[...versions].reverse().map((v, i, list) => (
                <li key={v.v} className="relative border-l pl-4">
                  <span className="absolute top-1.5 -left-[4.5px] size-2 rounded-full bg-primary" aria-hidden />
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={i === 0 ? 'accent' : 'neutral'}>{t('history.versionPrefix')}{v.v}</Pill>
                    <span className="text-sm font-medium">{v.action}</span>
                    {i === 0 && <span className="text-xs text-muted-foreground">{t('history.theCurrentVersion')}</span>}
                  </div>
                  <p className="num mt-0.5 text-xs text-muted-foreground">{v.actor}, {fmt.dateTime(v.at)}</p>
                  {v.reason && <p className="mt-1 text-xs">{t('history.reason')} {v.reason}</p>}
                  <div className="mt-2">
                    {i === list.length - 1 ? <p className="text-xs text-muted-foreground">{t('history.theFirstVersion')} {Object.keys(v.values).length} {t('history.fields')}</p> : <ChangeList changes={diff(list[i + 1].values, v.values)} />}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="restore-title" className="px-5 py-4">
            <h3 id="restore-title" className="text-sm font-semibold">{t('history.restoreAsANewVersion')}</h3>
            <p className="mt-0.5 mb-3 text-xs text-muted-foreground">{t('history.thePreviousValuesCopiedV')}{latest.v + 1}{t('history.existingVersionsUnchangedSuffix')}</p>
            <div className="flex flex-wrap items-start gap-3">
              {versions.length > 1 && restore.ok && (
                <Choice
                  aria-label={t('history.restoredVersion')}
                  value={target}
                  onChange={setTarget}
                  options={versions.slice(0, -1).map((v) => ({ value: String(v.v), label: `v${v.v}, ${fmt.date(v.at)}` }))}
                  className="w-44"
                />
              )}
              <ConfirmAction
                variant="outline"
                allowed={restoreAllowed}
                label={<><RotateCcw /> {t('history.restore')}</>}
                title={t('history.confirmRestoreVSourceversionVNextversion', { sourceVersion: target, nextVersion: latest.v + 1 })}
                description={t('history.theChangesBelowSavedNew')}
                confirmLabel={t('history.restoreAsANewVersion')}
                needReason
                onConfirm={() => { setOpen(false); onRestore(t('history.vSourceversionWillRestoredV', { sourceVersion: target, nextVersion: latest.v + 1 })); }}
              >
                <div className="rounded-md border bg-card p-3">
                  <p className="mb-2 text-xs text-muted-foreground">{t('history.versionPrefix')}{latest.v} {t('history.currentToV')}{latest.v + 1}</p>
                  <ChangeList changes={restoreChanges} />
                </div>
              </ConfirmAction>
            </div>
          </section>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Restore rules: posted facts are corrected by reversal; access is never regranted from history. */
export const restorePosted = (t: (key: 'history.postedNotRestorable') => string) => ({ ok: false, reason: t('history.postedNotRestorable') });
