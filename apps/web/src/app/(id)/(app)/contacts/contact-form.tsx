'use client';

import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, Notice, PageHeader, Panel } from '@/components/kit';
import type { Party } from '@/lib/demo-data';
import { useTranslations } from 'next-intl';

const digits = (s: string) => s.replace(/\D/g, '');

export function ContactForm({ party }: { party?: Party }) {
  const t = useTranslations();
const PKP_OPTIONS = [
  { value: 'pkp', label: t('contactsContactForm.vatRegisteredPersonPkp') },
  { value: 'non', label: t('contacts.notPkp') },
];
const KIND_OPTIONS = [
  { value: 'customer', label: t('admin.customers') },
  { value: 'supplier', label: t('docViews.supplier') },
  { value: 'both', label: t('contactsContactForm.customerAndSupplier') },
];

  const { can, fakeSave } = useDemo();
  const [name, setName] = useState(party?.name ?? '');
  const [kind, setKind] = useState<string | null>(party?.kind ?? 'customer');
  const [idType, setIdType] = useState<'npwp' | 'nik'>(party?.nik ? 'nik' : 'npwp');
  const [npwp, setNpwp] = useState(party && party.npwp !== '—' ? party.npwp : '');
  const [nik, setNik] = useState(party?.nik ?? '');
  const [pkp, setPkp] = useState<string | null>(party ? (party.pkp ? 'pkp' : 'non') : 'non');
  const [tried, setTried] = useState(false);

  const errors = {
    name: !name.trim() ? t('contactsContactForm.theNameIsRequired') : undefined,
    npwp: idType === 'npwp' && digits(npwp).length !== 16 ? t('contactsContactForm.npwpMust16DigitsHas', { digitCount: digits(npwp).length }) : undefined,
    nik: idType === 'nik' && digits(nik).length !== 16 ? t('contactsContactForm.nikMust16DigitsHas', { digitCount: digits(nik).length }) : undefined,
    pkp: pkp === 'pkp' && idType === 'nik' ? t('contactsContactForm.aPkpContactMustUse') : undefined,
  };
  const invalid = Object.values(errors).filter(Boolean);
  const show = (k: keyof typeof errors) => tried && errors[k];

  return (
    <>
      <PageHeader
        back={party ? { href: `/contacts/${party.id}`, label: party.name } : { href: '/contacts', label: t('appShell.navContacts') }}
        title={party ? t('contactsContactForm.editContact') : t('contactsContactForm.newContact')}
        description={t('contactsContactForm.anIdentityChangeDoesNot')}
      />
      <form
        noValidate
        className="max-w-3xl space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!invalid.length) fakeSave(party ? `/contacts/${party.id}` : '/contacts', t('contactsContactForm.theContactWillBeSaved'));
        }}
      >
        {tried && invalid.length > 0 && (
          <Notice tone="danger" icon={AlertCircle}>
            {t('contactsContactForm.review')} {invalid.length} {t('contactsContactForm.theMarkedFieldsBeforeSaving')} </Notice>
        )}
        <Panel title={t('contactsContactForm.identity')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('contactsContactForm.fullNameNpwp')} htmlFor="name" className="sm:col-span-2">
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={show('name') ? true : undefined} className="h-9 bg-card" />
              {show('name') && <p className="text-xs text-destructive">{errors.name}</p>}
            </Field>
            <Field label={t('contactsContactForm.contactType')} htmlFor="kind">
              <Choice id="kind" value={kind} onChange={setKind} options={KIND_OPTIONS} />
            </Field>
            <Field label={t('contactsContactForm.pkpStatus')} htmlFor="pkp" hint={t('contactsContactForm.decidesWhetherInputFakturContact')}>
              <Choice id="pkp" value={pkp} onChange={setPkp} options={PKP_OPTIONS} />
              {show('pkp') && <p className="text-xs text-destructive">{errors.pkp}</p>}
            </Field>
            <fieldset className="sm:col-span-2">
              <legend className="mb-2 text-sm font-medium">{t('contactsContactForm.taxIdentityNumber')}</legend>
              <div className="inline-flex rounded-md border bg-card p-0.5 text-sm">
                {(['npwp', 'nik'] as const).map((kind) => (
                  <label key={kind} className={`cursor-pointer rounded-[5px] px-3 py-1.5 ${idType === kind ? 'bg-secondary font-medium' : 'text-muted-foreground'}`}>
                    <input type="radio" name="idtype" value={kind} checked={idType === kind} onChange={() => setIdType(kind)} className="sr-only" />
                    {kind === 'npwp' ? t('contactsContactForm.npwp16Digits') : t('contactsContactForm.nikIndividual')}
                  </label>
                ))}
              </div>
            </fieldset>
            {idType === 'npwp' ? (
              <>
                <Field label="NPWP" htmlFor="npwp">
                  <Input id="npwp" inputMode="numeric" value={npwp} onChange={(e) => setNpwp(e.target.value)} placeholder="0000 0000 0000 0000" aria-invalid={show('npwp') ? true : undefined} className="num h-9 bg-card" />
                  {show('npwp') && <p className="text-xs text-destructive">{errors.npwp}</p>}
                </Field>
                <Field label="NITKU" htmlFor="nitku" hint={t('contactsContactForm.storedExactlyTypedNitkuFormat')}>
                  <Input id="nitku" defaultValue={party && party.nitku !== '—' ? party.nitku : ''} className="num h-9 bg-card" />
                </Field>
              </>
            ) : (
              <Field label="NIK" htmlFor="nik" hint={t('contactsContactForm.forIndividualBuyerWithoutNpwp')}>
                <Input id="nik" inputMode="numeric" value={nik} onChange={(e) => setNik(e.target.value)} aria-invalid={show('nik') ? true : undefined} className="num h-9 bg-card" />
                {show('nik') && <p className="text-xs text-destructive">{errors.nik}</p>}
              </Field>
            )}
          </div>
        </Panel>
        <Panel title={t('contactsContactForm.addressAndContact')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('contactsContactForm.addressOnTheNpwp')} htmlFor="address" className="sm:col-span-2">
              <Textarea id="address" rows={2} defaultValue={party?.address === '—' ? '' : party?.address} className="bg-card" />
            </Field>
            <Field label={t('contactsContactForm.billingEmail')} htmlFor="email">
              <Input id="email" type="email" defaultValue={party?.email} className="h-9 bg-card" />
            </Field>
          </div>
        </Panel>
        <div className="flex flex-wrap items-start gap-3">
          <GuardedButton type="submit" allowed={can('draft')}>{party ? t('contactsContactForm.saveChanges') : t('contactsContactForm.saveContact')}</GuardedButton>
          <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>{t('contactsContactForm.cancel')}</Button>
        </div>
      </form>
    </>
  );
}
