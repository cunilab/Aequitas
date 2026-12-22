'use client';

import { useState } from 'react';
import { AlertCircle, Link2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, LinkButton, Notice, PageHeader, Panel } from '@/components/kit';
import { api, ApiError } from '@/lib/api';
import { useTranslations } from 'next-intl';

const digits = (s: string) => s.replace(/\D/g, '');

export default function NewCustomerPage() {
  const t = useTranslations();

  const [f, setF] = useState({ name: '', npwp: '', owner: '', email: '', seats: '5' });
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState<{ company_id: string; invitation_sent: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const problem = f.name.trim().length < 3
    ? t('adminCustomersNew.enterCompanyNameDeed')
    : digits(f.npwp).length !== 16
      ? t('adminCustomersNew.npwpMust16DigitsHas', { digitCount: digits(f.npwp).length })
      : f.owner.trim().length < 3
        ? t('adminCustomersNew.enterTheBusinessOwnersName')
        : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)
          ? t('adminCustomersNew.enterAValidOwnerEmail')
          : !(Number(f.seats) >= 1)
            ? t('adminCustomersNew.seatLimitMin1')
            : null;

  if (saved && !saved.invitation_sent)
    return (
      <>
        <PageHeader back={{ href: '/admin', label: t('admin.customers') }} title={t('adminCustomersNew.invitationNotSentTitle')} />
        <Notice className="max-w-2xl">{t('adminCustomersNew.invitationNotSent', { companyName: f.name, email: f.email })}</Notice>
        <div className="mt-5 flex gap-2">
          <LinkButton href={`/admin/customers/${saved.company_id}`}>{t('adminCustomersNew.openTheCustomer')}</LinkButton>
        </div>
      </>
    );
  if (saved)
    return (
      <>
        <PageHeader back={{ href: '/admin', label: t('admin.customers') }} title={t('adminCustomersNew.customerCreated')} description={t('adminCustomersNew.companynameActiveOwnerAccountWaiting', { companyName: f.name })} />
        <Panel title={t('adminCustomersNew.ownerActivationLink')} className="max-w-2xl">
          <p className="mb-3 text-sm text-muted-foreground">{t('adminCustomersNew.anActivationLinkRequested')} {f.email}{t('adminCustomersNew.linkValiditySuffix')}</p>
          <div className="mt-5 flex gap-2">
            <LinkButton href="/admin">{t('adminCustomersNew.backToCustomers')}</LinkButton>
          </div>
        </Panel>
      </>
    );

  return (
    <>
      <PageHeader back={{ href: '/admin', label: t('admin.customers') }} title={t('adminCustomersNew.newCustomer')} description={t('adminCustomersNew.createCompanyOwnersAccountAfter')} />
      <Panel className="max-w-2xl">
        <form
          noValidate
          className="grid gap-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (problem) return;
            setError(null);
            void api<{ company_id: string; invitation_sent: boolean }>('/api/admin/companies', {
              method: 'POST',
              body: JSON.stringify({
                name: f.name.trim(),
                owner_email: f.email.trim(),
                owner_name: f.owner.trim(),
                seat_limit: Number(f.seats),
              }),
            })
              .then(setSaved)
              .catch((err: unknown) => setError(err instanceof ApiError ? err.message : t('errors.fallback')));
          }}
        >
          <Field label={t('adminCustomersNew.companyNameDeed')} htmlFor="legal-name" className="sm:col-span-2"><Input id="legal-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="h-9 bg-card" /></Field>
          <Field label={t('adminCustomersNew.corporateNpwp16Digits')} htmlFor="npwp"><Input id="npwp" inputMode="numeric" value={f.npwp} onChange={(e) => setF({ ...f, npwp: e.target.value })} aria-invalid={tried && problem?.includes('NPWP') ? true : undefined} className="num h-9 bg-card" /></Field>
          <Field label={t('adminCustomersNew.seatLimitMin1')} htmlFor="seats" hint={t('adminCustomersNew.theNumberActiveAccountsIncluded')}><Input id="seats" type="number" min={1} value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} className="num block h-9 w-28 bg-card" /></Field>
          <Field label={t('adminCustomersNew.businessOwnersName')} htmlFor="owner-name"><Input id="owner-name" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} className="h-9 bg-card" /></Field>
          <Field label={t('adminCustomersNew.businessOwnersEmail')} htmlFor="owner-email"><Input id="owner-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className="h-9 bg-card" /></Field>
          <Notice tone="info" icon={Link2} className="sm:col-span-2">{t('adminCustomersNew.theOwnerReceivesActivationLink')}</Notice>
          {tried && problem && <p className="flex items-center gap-2 text-sm text-destructive sm:col-span-2"><AlertCircle className="size-4" aria-hidden />{problem}</p>}
          {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2"><Button type="submit" className="h-9">{t('adminCustomersNew.newCustomer')}</Button></div>
        </form>
      </Panel>
    </>
  );
}
