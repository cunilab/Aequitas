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
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const problem = f.name.trim().length < 3
    ? t('adminCustomersNew.isi-nama-perusahaan')
    : digits(f.npwp).length !== 16
      ? t('adminCustomersNew.npwp-harus-16-digit-sekarang-p0-digit', { p0: digits(f.npwp).length })
      : f.owner.trim().length < 3
        ? t('adminCustomersNew.isi-nama-pemilik')
        : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)
          ? t('adminCustomersNew.email-pemilik')
          : !(Number(f.seats) >= 1)
            ? t('adminCustomersNew.batas-kursi')
            : null;

  if (link)
    return (
      <>
        <PageHeader back={{ href: '/admin', label: t('admin.pelanggan') }} title={t('adminCustomersNew.pelanggan-dibuat')} description={t('adminCustomersNew.p0-berstatus-aktif-akun-pemilik-menunggu', { p0: f.name })} />
        <Panel title={t('adminCustomersNew.tautan-aktivasi-pemilik')} className="max-w-2xl">
          <p className="mb-3 text-sm text-muted-foreground">{t('adminCustomersNew.tautan-aktivasi-diminta-untuk')} {f.email}{t('adminCustomersNew.tautan-berlaku-4-jam-dan-hanya-sekali-meng')}</p>
          {link !== 'sent' && (
            <code className="num block rounded-md border bg-background px-3 py-2 text-sm break-all">{link}</code>
          )}
          <div className="mt-5 flex gap-2">
            <LinkButton href="/admin">{t('adminCustomersNew.kembali-ke-pelanggan')}</LinkButton>
          </div>
        </Panel>
      </>
    );

  return (
    <>
      <PageHeader back={{ href: '/admin', label: t('admin.pelanggan') }} title={t('adminCustomersNew.buat-pelanggan')} description={t('adminCustomersNew.buat-perusahaan-dan-akun-pemilik-bisnisnya')} />
      <Panel className="max-w-2xl">
        <form
          noValidate
          className="grid gap-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (problem) return;
            setError(null);
            void api('/api/admin/companies', {
              method: 'POST',
              body: JSON.stringify({
                name: f.name.trim(),
                owner_email: f.email.trim(),
                owner_name: f.owner.trim(),
                seat_limit: Number(f.seats),
              }),
            })
              .then(() => setLink('sent'))
              .catch((err: unknown) => setError(err instanceof ApiError ? err.message : t('errors.fallback')));
          }}
        >
          <Field label={t('adminCustomersNew.nama-perusahaan-sesuai-akta')} htmlFor="legal-name" className="sm:col-span-2"><Input id="legal-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="h-9 bg-card" /></Field>
          <Field label={t('adminCustomersNew.npwp-badan-16-digit')} htmlFor="npwp"><Input id="npwp" inputMode="numeric" value={f.npwp} onChange={(e) => setF({ ...f, npwp: e.target.value })} aria-invalid={tried && problem?.includes('NPWP') ? true : undefined} className="num h-9 bg-card" /></Field>
          <Field label={t('adminCustomersNew.batas-kursi')} htmlFor="seats" hint={t('adminCustomersNew.jumlah-akun-aktif-yang-termasuk-langganan')}><Input id="seats" type="number" min={1} value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} className="num block h-9 w-28 bg-card" /></Field>
          <Field label={t('adminCustomersNew.nama-pemilik-bisnis')} htmlFor="owner-name"><Input id="owner-name" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} className="h-9 bg-card" /></Field>
          <Field label={t('adminCustomersNew.email-pemilik-bisnis')} htmlFor="owner-email"><Input id="owner-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className="h-9 bg-card" /></Field>
          <Notice tone="info" icon={Link2} className="sm:col-span-2">{t('adminCustomersNew.pemilik-menerima-tautan-aktivasi-dan-membu')}</Notice>
          {tried && problem && <p className="flex items-center gap-2 text-sm text-destructive sm:col-span-2"><AlertCircle className="size-4" aria-hidden />{problem}</p>}
          {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2"><Button type="submit" className="h-9">{t('adminCustomersNew.buat-pelanggan')}</Button></div>
        </form>
      </Panel>
    </>
  );
}
