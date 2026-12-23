'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Choice } from '@/components/choice';
import { ConfirmAction } from '@/components/confirm';
import { LiveHistory, LoadGate, LoadMore, VALUE, useSave } from '@/components/books-kit';
import { useDemo } from '@/components/demo-context';
import { EmptyState, Facts, Field, GuardedButton, LinkButton, Notice, PageHeader, Panel, Pill, Segmented } from '@/components/kit';
import { books, historyPath, type Contact, type ContactKind } from '@/lib/books';
import { errorText, useLoad, usePaged } from '@/lib/use-load';

const KINDS: ContactKind[] = ['customer', 'supplier', 'both', 'other'];
type Filter = 'all' | ContactKind;
type Visible = 'active' | 'archived';

export function LiveContacts({ companyId }: { companyId: string }) {
  const t = useTranslations();
  const { can } = useDemo();
  const [filter, setFilter] = useState<Filter>('all');
  const [visible, setVisible] = useState<Visible>('active');
  const [q, setQ] = useState('');
  // The search runs on the server, so it covers every page. It waits for a pause in typing.
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [q]);
  const load = usePaged(companyId, search, books.contacts);

  return (
    <>
      <PageHeader
        title={t('contacts.contacts')}
        description={t('booksContacts.intro')}
        actions={can('draft').ok ? <LinkButton href="/contacts/new">{t('contacts.addAContact')}</LinkButton> : undefined}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented
          label={t('contacts.filterByContactType')}
          value={filter}
          onChange={setFilter}
          options={[{ id: 'all', label: t('audit.all') }, ...KINDS.map((kind) => ({ id: kind, label: t(VALUE[kind]) }))]}
        />
        <Segmented
          label={t('settingsAccounts.status')}
          value={visible}
          onChange={setVisible}
          options={[
            { id: 'active', label: t('settingsAccounts.active') },
            { id: 'archived', label: t('settingsAccounts.archived') },
          ]}
        />
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <label htmlFor="search-contacts" className="sr-only">{t('contacts.searchContacts')}</label>
          <Input id="search-contacts" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('booksContacts.search')} className="h-9 bg-card pl-8" />
        </div>
      </div>
      <LoadGate load={load}>
        {({ items, next, busy, moreError }) => {
          const rows = items.filter((contact) => contact.status === visible && (filter === 'all' || contact.kind === filter));
          const filtered = search !== '' || filter !== 'all' || visible !== 'active';
          return (
            <>
              <div className="rounded-lg border bg-card">
                {items.length === 0 && !filtered ? (
                  <EmptyState title={t('booksContacts.empty')} action={can('draft').ok ? <LinkButton href="/contacts/new">{t('contacts.addAContact')}</LinkButton> : undefined}>
                    {t('booksContacts.emptyHint')}
                  </EmptyState>
                ) : rows.length === 0 ? (
                  <EmptyState icon={SearchX} title={t('contacts.noContactsMatch')} action={<Button variant="outline" onClick={() => { setQ(''); setFilter('all'); setVisible('active'); }}>{t('contacts.clearFilters')}</Button>} />
                ) : (
                  <div className="relative overflow-x-auto">
                    <Table className="min-w-[640px]">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="pl-5">{t('contacts.name')}</TableHead>
                          <TableHead>{t('contacts.type')}</TableHead>
                          <TableHead>{t('booksContacts.email')}</TableHead>
                          <TableHead className="pr-5">{t('settingsAccounts.status')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map((contact) => (
                          <TableRow key={contact.id} className="relative">
                            <TableCell className="pl-5">
                              <Link prefetch={false} href={`/contacts/${contact.id}`} className="font-medium after:absolute after:inset-0 hover:underline">{contact.name}</Link>
                              <span className="block max-w-[38ch] truncate text-xs text-muted-foreground">{contact.address.split('\n')[0]}</span>
                            </TableCell>
                            <TableCell className="text-muted-foreground">{t(VALUE[contact.kind])}</TableCell>
                            <TableCell>{contact.email || '—'}</TableCell>
                            <TableCell className="pr-5">
                              {contact.status === 'active' ? <Pill tone="accent">{t('settingsAccounts.active')}</Pill> : <Pill tone="muted">{t('settingsAccounts.archived')}</Pill>}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
              <LoadMore next={next} busy={busy} error={moreError} onMore={load.more} />
            </>
          );
        }}
      </LoadGate>
    </>
  );
}

function ContactFormBody({ companyId, contact }: { companyId: string; contact?: Contact }) {
  const t = useTranslations();
  const router = useRouter();
  const { can } = useDemo();
  const [name, setName] = useState(contact?.name ?? '');
  const [kind, setKind] = useState<string | null>(contact?.kind ?? 'customer');
  const [address, setAddress] = useState(contact?.address ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    setTried(true);
    if (!name.trim() || !can('draft').ok) return;
    setBusy(true);
    setProblem(null);
    const fields = { name, kind: (kind ?? 'other') as ContactKind, address, email };
    try {
      const saved = contact
        ? await books.editContact(companyId, contact.id, { ...fields, expected_version: contact.row_version })
        : await books.createContact(companyId, fields);
      toast.success(t('booksContacts.saved'));
      router.push(`/contacts/${saved.id}`);
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        back={contact ? { href: `/contacts/${contact.id}`, label: contact.name } : { href: '/contacts', label: t('appShell.navContacts') }}
        title={contact ? t('contactsContactForm.editContact') : t('contactsContactForm.newContact')}
        description={t('booksContacts.formHint')}
      />
      <form noValidate className="max-w-3xl space-y-6" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <Panel title={t('contactsContactForm.identity')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('contacts.name')} htmlFor="contact-name" className="sm:col-span-2">
              <Input id="contact-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} aria-invalid={tried && !name.trim() ? true : undefined} className="h-9 bg-card" />
              {tried && !name.trim() && <p className="text-xs text-destructive">{t('contactsContactForm.theNameIsRequired')}</p>}
            </Field>
            <Field label={t('contactsContactForm.contactType')} htmlFor="contact-kind">
              <Choice id="contact-kind" value={kind} onChange={setKind} options={KINDS.map((value) => ({ value, label: t(VALUE[value]) }))} />
            </Field>
            <Field label={t('booksContacts.email')} htmlFor="contact-email">
              <Input id="contact-email" type="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} className="h-9 bg-card" />
            </Field>
            <Field label={t('booksContacts.address')} htmlFor="contact-address" className="sm:col-span-2">
              <Textarea id="contact-address" rows={2} value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} className="bg-card" />
            </Field>
          </div>
        </Panel>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        <div className="flex flex-wrap items-start gap-3">
          <GuardedButton type="submit" allowed={busy ? { ok: false } : can('draft')}>{contact ? t('contactsContactForm.saveChanges') : t('contactsContactForm.saveContact')}</GuardedButton>
          <Button type="button" variant="ghost" className="h-9" onClick={() => router.back()}>{t('contactsContactForm.cancel')}</Button>
        </div>
      </form>
    </>
  );
}

export function LiveContactForm({ companyId, id }: { companyId: string; id?: string }) {
  const load = useLoad(companyId, (company) => (id ? books.contact(company, id) : Promise.resolve(undefined)));
  return <LoadGate load={load}>{(contact) => <ContactFormBody companyId={companyId} contact={contact} />}</LoadGate>;
}

export function LiveContactDetail({ companyId, id }: { companyId: string; id: string }) {
  const t = useTranslations();
  const { can } = useDemo();
  const load = useLoad(companyId, (company) => books.contact(company, id));
  const save = useSave(load.reload);
  return (
    <LoadGate load={load}>
      {(contact) => (
        <>
          <PageHeader
            back={{ href: '/contacts', label: t('appShell.navContacts') }}
            title={contact.name}
            description={
              <span className="flex flex-wrap items-center gap-2">
                {t(VALUE[contact.kind])}
                {contact.status === 'active' ? <Pill tone="accent">{t('settingsAccounts.active')}</Pill> : <Pill tone="muted">{t('settingsAccounts.archived')}</Pill>}
              </span>
            }
            actions={
              <>
                <LiveHistory path={historyPath(companyId, 'contacts', contact.id)} record={contact.name} />
                {can('draft').ok && <LinkButton href={`/contacts/${contact.id}/edit`} variant="outline">{t('booksAccounts.edit')}</LinkButton>}
                <ConfirmAction
                  variant="outline"
                  allowed={can('draft')}
                  label={contact.status === 'active' ? t('settingsAccounts.archive') : t('settingsAccounts.activateAgain')}
                  title={`${contact.status === 'active' ? t('settingsAccounts.archive') : t('settingsAccounts.activateAgain')} ${contact.name}?`}
                  description={contact.status === 'active' ? t('booksContacts.archiveHint') : t('booksContacts.reactivateHint')}
                  confirmLabel={contact.status === 'active' ? t('booksContacts.archiveConfirm') : t('settingsAccounts.activateAgain')}
                  needReason
                  onConfirm={(reason) => void save(
                    () => books.setContactStatus(companyId, contact.id, contact.status === 'active' ? 'archive' : 'reactivate', { expected_version: contact.row_version, reason }),
                    t('booksContacts.saved'),
                  )}
                />
              </>
            }
          />
          <Panel title={t('booksContacts.details')}>
            <Facts
              items={[
                { label: t('contactsContactForm.contactType'), value: t(VALUE[contact.kind]) },
                { label: t('booksContacts.email'), value: contact.email || '—' },
                { label: t('booksContacts.address'), value: <span className="whitespace-pre-line">{contact.address || '—'}</span> },
              ]}
            />
          </Panel>
          <Notice tone="info" className="mt-6">{t('booksContacts.invoicesLater')}</Notice>
        </>
      )}
    </LoadGate>
  );
}
