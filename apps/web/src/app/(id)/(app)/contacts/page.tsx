'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Search, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { EmptyState, LinkButton, NoDataYet, PageHeader, Pill, Segmented } from '@/components/kit';
import { parties, partyBalance } from '@/lib/demo-data';
import { num } from '@/lib/format';
import { contactKindLabel } from '@/i18n/labels';
import { LiveOrDemo } from '@/components/books-kit';
import { LiveContacts } from './live';
import { useTranslations } from 'next-intl';

const trading = parties.filter((p) => p.kind !== 'other');

type Filter = 'all' | 'customer' | 'supplier';
const isCustomer = (k: string) => k === 'customer' || k === 'both';
const isVendor = (k: string) => k === 'supplier' || k === 'both';

function DemoContacts() {
  const t = useTranslations();

  const { can } = useDemo();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const rows = trading.filter(
    (p) =>
      (filter === 'all' || (filter === 'customer' ? isCustomer(p.kind) : isVendor(p.kind))) &&
      (!query || [p.name, p.npwp, p.nik ?? ''].some((t) => t.toLowerCase().includes(query))),
  );

  return (
    <>
      <PageHeader
        title={t('contacts.contacts')}
        description={t('contacts.customersSuppliersNpwpNitkuStored')}
        actions={can('draft').ok ? <LinkButton href="/contacts/new">{t('contacts.addAContact')}</LinkButton> : undefined}
      />
      <NoDataYet>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Segmented
            label={t('contacts.filterByContactType')}
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: t('audit.all'), count: trading.length },
              { id: 'customer', label: t('admin.customers'), count: trading.filter((p) => isCustomer(p.kind)).length },
              { id: 'supplier', label: t('docViews.supplier'), count: trading.filter((p) => isVendor(p.kind)).length },
            ]}
          />
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <label htmlFor="search-contacts" className="sr-only">{t('contacts.searchContacts')}</label>
            <Input id="search-contacts" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('contacts.searchNameNpwpOrNik')} className="h-9 bg-card pl-8" />
          </div>
        </div>
        <div className="rounded-lg border bg-card">
          {rows.length === 0 ? (
            <EmptyState icon={SearchX} title={t('contacts.noContactsMatch')} action={<Button variant="outline" onClick={() => { setQ(''); setFilter('all'); }}>{t('contacts.clearFilters')}</Button>}>
              {t('contacts.noContactsContain')}{q}{t('contacts.checkSpellingAddNewContact')} </EmptyState>
          ) : (
            <div className="relative overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">{t('contacts.name')}</TableHead>
                    <TableHead>{t('contacts.type')}</TableHead>
                    <TableHead>{t('contacts.npwpNik')}</TableHead>
                    <TableHead>PKP</TableHead>
                    <TableHead className="text-right">{t('contacts.receivableRp')}</TableHead>
                    <TableHead className="pr-5 text-right">{t('contacts.payableRp')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((p) => {
                    const b = partyBalance(p.id);
                    return (
                      <TableRow key={p.id} className="relative">
                        <TableCell className="pl-5">
                          <Link prefetch={false} href={`/contacts/${p.id}`} className="font-medium after:absolute after:inset-0 hover:underline">{p.name}</Link>
                          <span className="block max-w-[38ch] truncate text-xs text-muted-foreground">{p.address}</span>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{contactKindLabel(t, p.kind)}</TableCell>
                        <TableCell className="num">{p.nik ? <>NIK {p.nik}</> : p.npwp}</TableCell>
                        <TableCell>{p.pkp ? <Pill tone="accent">PKP</Pill> : <Pill tone="muted">{t('contacts.notPkp')}</Pill>}</TableCell>
                        <TableCell className="num text-right">{b.receivable ? num(b.receivable) : '—'}</TableCell>
                        <TableCell className="num pr-5 text-right">{b.payable ? num(b.payable) : '—'}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </NoDataYet>
    </>
  );
}

export default function ContactsPage() {
  return <LiveOrDemo demo={<DemoContacts />} live={(companyId) => <LiveContacts companyId={companyId} />} />;
}
