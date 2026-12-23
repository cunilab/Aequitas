'use client';

import { Fragment, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Choice } from '@/components/choice';
import { ConfirmAction } from '@/components/confirm';
import { LiveHistory, LoadGate, LoadMore, VALUE, useSave } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { EmptyState, Field, GuardedButton, PageHeader, Pill } from '@/components/kit';
import { books, historyPath, STATEMENT_LINES, type Account, type AccountKind, type StatementLine } from '@/lib/books';
import { usePaged } from '@/lib/use-load';
import { SettingsNav } from '../nav';

const KINDS: AccountKind[] = ['asset', 'liability', 'equity', 'revenue', 'expense'];
const NO_PARENT = '-';
const DEFAULT_LINE = '-';

/** `line` is the chosen statement line; a new account may leave it to the default. */
type Draft = { account?: Account; code: string; name: string; kind: AccountKind; parent: string; line: StatementLine | typeof DEFAULT_LINE };

export function LiveAccounts({ companyId }: { companyId: string }) {
  const t = useTranslations();
  const { can } = useDemo();
  const allowed = can('settings');
  const load = usePaged(companyId, '', books.accounts);
  const save = useSave(load.reload);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!draft) return;
    setSaving(true);
    setProblem(null);
    const { account } = draft;
    // A line is sent only when chosen: left out, the API keeps the stored one (or the default of a new account).
    const line = draft.line === DEFAULT_LINE || draft.line === account?.statement_line ? {} : { statement_line: draft.line };
    const body = { code: draft.code.trim(), name: draft.name.trim(), ...line };
    const ok = await save(
      () => (account
        ? books.editAccount(companyId, account.id, { ...body, expected_version: account.row_version })
        : books.createAccount(companyId, { ...body, kind: draft.kind, ...(draft.parent !== NO_PARENT ? { parent_id: draft.parent } : {}) })),
      t('booksAccounts.saved'),
    );
    setSaving(false);
    if (ok) setDraft(null);
  };

  return (
    <>
      <PageHeader
        title={t('settingsAccounts.settings')}
        description={t('booksAccounts.intro')}
        actions={
          <GuardedButton allowed={allowed} onClick={() => setDraft({ code: '', name: '', kind: 'asset', parent: NO_PARENT, line: DEFAULT_LINE })}>
            <Plus /> {t('settingsAccounts.addAnAccount')}
          </GuardedButton>
        }
      />
      <SettingsNav />
      <LoadGate load={load}>
        {({ items, next, busy, moreError }) => (
          <>
            <div className="rounded-lg border bg-card">
              {items.length === 0 ? (
                <EmptyState title={t('booksAccounts.empty')}>{t('booksAccounts.emptyHint')}</EmptyState>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-28 pl-5">{t('settingsAccounts.code')}</TableHead>
                      <TableHead>{t('settingsAccounts.accountName')}</TableHead>
                      <TableHead>{t('settingsAccounts.status')}</TableHead>
                      <TableHead className="pr-5 text-right"><span className="sr-only">{t('settingsAccounts.action')}</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {KINDS.map((kind) => {
                      const rows = items.filter((account) => account.kind === kind);
                      if (rows.length === 0) return null;
                      return (
                        <Fragment key={kind}>
                          <TableRow className="bg-muted/50 hover:bg-muted/50">
                            <TableCell colSpan={4} className="pl-5 text-[13px] font-semibold">{t(VALUE[kind])}</TableCell>
                          </TableRow>
                          {rows.map((account) => (
                            <TableRow key={account.id}>
                              <TableCell className="num pl-5 text-muted-foreground">{account.code}</TableCell>
                              <TableCell className={account.parent_id ? 'pl-8' : undefined}>
                                {account.name}
                                {account.control_subledger !== 'none' && (
                                  <span className="ml-2 text-xs text-muted-foreground">{t(VALUE[account.control_subledger])}</span>
                                )}
                              </TableCell>
                              <TableCell>
                                {account.status === 'active' ? <Pill tone="accent">{t('settingsAccounts.active')}</Pill> : <Pill tone="muted">{t('settingsAccounts.archived')}</Pill>}
                              </TableCell>
                              <TableCell className="pr-5">
                                <div className="flex flex-wrap items-start justify-end gap-2">
                                  <LiveHistory path={historyPath(companyId, 'accounts', account.id)} record={`${account.code} ${account.name}`} />
                                  <Button variant="outline" className="h-9 px-3.5" disabled={!allowed.ok} onClick={() => setDraft({ account, code: account.code, name: account.name, kind: account.kind, parent: account.parent_id ?? NO_PARENT, line: account.statement_line })}>
                                    {t('booksAccounts.edit')}
                                  </Button>
                                  <ConfirmAction
                                    variant="outline"
                                    allowed={allowed}
                                    label={account.status === 'active' ? t('settingsAccounts.archive') : t('settingsAccounts.activateAgain')}
                                    title={`${account.status === 'active' ? t('settingsAccounts.archive') : t('settingsAccounts.activateAgain')} ${account.code} ${account.name}?`}
                                    description={account.status === 'active' ? t('settingsAccounts.theAccountCannotChosenNew') : t('settingsAccounts.theAccountCanChosenAgain')}
                                    confirmLabel={account.status === 'active' ? t('settingsAccounts.archiveAccount') : t('settingsAccounts.activateAgain')}
                                    needReason
                                    onConfirm={(reason) => void save(
                                      () => books.setAccountStatus(companyId, account.id, account.status === 'active' ? 'archive' : 'reactivate', { expected_version: account.row_version, reason }),
                                      t('booksAccounts.saved'),
                                    )}
                                  />
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </div>
            <LoadMore next={next} busy={busy} error={moreError} onMore={load.more} />
            <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null); }}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{draft?.account ? t('booksAccounts.editTitle') : t('booksAccounts.newTitle')}</DialogTitle>
                  <DialogDescription>{draft?.account ? t('booksAccounts.editHint') : t('booksAccounts.newHint')}</DialogDescription>
                </DialogHeader>
                {draft && (
                  <form
                    className="space-y-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!draft.code.trim() || !draft.name.trim()) return setProblem(t('booksAccounts.required'));
                      void submit();
                    }}
                  >
                    <Field label={t('settingsAccounts.code')} htmlFor="account-code" hint={t('booksAccounts.codeHint')}>
                      <Input id="account-code" value={draft.code} maxLength={12} onChange={(event) => setDraft({ ...draft, code: event.target.value })} className="num h-9 bg-card" />
                    </Field>
                    <Field label={t('settingsAccounts.accountName')} htmlFor="account-name">
                      <Input id="account-name" value={draft.name} maxLength={120} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className="h-9 bg-card" />
                    </Field>
                    {!draft.account && (
                      <>
                        <Field label={t('booksAccounts.kind')} htmlFor="account-kind">
                          <Choice
                            id="account-kind"
                            value={draft.kind}
                            onChange={(value) => setDraft({ ...draft, kind: value as AccountKind, parent: NO_PARENT, line: DEFAULT_LINE })}
                            options={KINDS.map((kind) => ({ value: kind, label: t(VALUE[kind]) }))}
                          />
                        </Field>
                        <Field label={t('booksAccounts.parent')} htmlFor="account-parent" hint={t('booksAccounts.parentHint')}>
                          <Choice
                            id="account-parent"
                            value={draft.parent}
                            onChange={(value) => setDraft({ ...draft, parent: value })}
                            options={[
                              { value: NO_PARENT, label: t('booksAccounts.noParent') },
                              ...(load.data?.items ?? [])
                                .filter((account) => account.kind === draft.kind && account.status === 'active')
                                .map((account) => ({ value: account.id, label: `${account.code} ${account.name}` })),
                            ]}
                          />
                        </Field>
                      </>
                    )}
                    <Field label={t('booksAccounts.statementLine')} htmlFor="account-line" hint={draft.account ? t('booksAccounts.lineEditHint') : t('booksAccounts.lineNewHint')}>
                      <Choice
                        id="account-line"
                        value={draft.line}
                        onChange={(value) => setDraft({ ...draft, line: value as Draft['line'] })}
                        options={[
                          ...(draft.account ? [] : [{ value: DEFAULT_LINE, label: t('booksAccounts.lineDefault') }]),
                          ...STATEMENT_LINES[draft.kind].map((line) => ({ value: line, label: t(VALUE[line]) })),
                        ]}
                      />
                    </Field>
                    {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
                    <DialogFooter>
                      <Button type="button" variant="ghost" onClick={() => setDraft(null)}>{t('confirm.cancel')}</Button>
                      <Button type="submit" disabled={saving}>{t('contactsContactForm.saveChanges')}</Button>
                    </DialogFooter>
                  </form>
                )}
              </DialogContent>
            </Dialog>
          </>
        )}
      </LoadGate>
    </>
  );
}
