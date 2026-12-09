'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useDemo } from '@/components/demo-context';
import { Denied, Field, Notice, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { roles, type RoleId } from '@/lib/demo-data';
import { roleLabel } from '@/i18n/labels';
import { api, ApiError, type SessionMember } from '@/lib/api';
import { apiErrorText } from '@/lib/api-errors';
import { settingsNav } from '../nav';
import { useTranslations } from 'next-intl';

const BOOK: RoleId[] = ['owner', 'preparer', 'reviewer', 'closer', 'manager', 'auditor'];

type CompanySession = { id: string; started_at: string; user_agent: string | null; place: string | null };

function message(error: unknown) {
  return error instanceof ApiError ? error.message : apiErrorText('unavailable');
}

export function LiveUsers() {
  const t = useTranslations();

  const { session, isOwner, role, refreshSession, company } = useDemo();
  const companyId = session?.company?.id;
  const canManage = isOwner || session?.company?.roles.includes('manager');
  const members = session?.members ?? [];
  const [email, setEmail] = useState('');
  const [purpose, setPurpose] = useState('');
  const [reqRoles, setReqRoles] = useState<RoleId[]>(['preparer']);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<CompanySession[]>([]);
  const [successor, setSuccessor] = useState('');
  const [reason, setReason] = useState('');
  const [stepPassword, setStepPassword] = useState('');
  const [acceptPassword, setAcceptPassword] = useState('');
  const [edit, setEdit] = useState<SessionMember | null>(null);
  const [editRoles, setEditRoles] = useState<RoleId[]>([]);

  useEffect(() => {
    if (!companyId || !isOwner) return;
    let cancel = false;
    api<{ sessions: CompanySession[] }>(`/api/companies/${companyId}/sessions`)
      .then((body) => {
        if (!cancel) setSessions(body.sessions ?? []);
      })
      .catch(() => {
        if (!cancel) setSessions([]);
      });
    return () => {
      cancel = true;
    };
  }, [companyId, isOwner]);

  if (!canManage) {
    return (
      <>
        <PageHeader title={t('settingsUsersLive.pengaturan')} description={t('settingsUsersLive.anggota-peran-dan-sesi-perusahaan-ini')} />
        <SubNav items={settingsNav} />
        <Denied reason={t('settingsUsersLive.hanya-manajer-atau-pemilik')}>{t('settingsUsersLive.peran-anda-di-perusahaan-ini-adalah')} {roleLabel(t, role)}.</Denied>
      </>
    );
  }

  const toggle = (current: RoleId[], id: RoleId, on: boolean) => (on ? [...current, id] : current.filter((item) => item !== id));

  return (
    <>
      <PageHeader title={t('settingsUsersLive.pengaturan')} description={t('settingsUsersLive.anggota-p0-perubahan-peran-sesi-dan-perm', { p0: company.name })} />
      <SubNav items={settingsNav} />
      <div className="space-y-6">
        {error && <p role="alert" className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{error}</p>}
        {notice && <Notice>{notice}</Notice>}
        <Panel title={t('settingsUsersLive.anggota')} description={t('settingsUsersLive.pemilik-tidak-bisa-diubah-di-sini-alih-kep')} flush>
          <ul className="divide-y text-sm">
            {members.map((member) => {
              const owner = member.roles.includes('owner');
              const seated = member.status === 'active';
              return (
                <li key={member.membership_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="font-medium">{member.name} {owner && <Pill tone="accent">{t('settingsUsersLive.pemilik-bisnis')}</Pill>} {!seated && <Pill tone="warning">{member.status === 'pending' ? t('settingsUsersLive.menunggu-kursi') : t('settingsUsersLive.nonaktif')}</Pill>}</p>
                    <p className="text-xs text-muted-foreground">{member.email}</p>
                    <p className="mt-1 flex flex-wrap gap-1">{member.roles.map((item) => <Pill key={item}>{BOOK.includes(item as RoleId) ? roleLabel(t, item as RoleId) : item}</Pill>)}</p>
                  </div>
                  <Button
                    variant="outline"
                    className="h-8"
                    disabled={owner || !seated}
                    onClick={() => {
                      setEdit(member);
                      setEditRoles(member.roles.filter((item): item is RoleId => BOOK.includes(item as RoleId) && item !== 'owner'));
                    }}
                  >
                    {t('settingsUsersLive.ubah-peran')} </Button>
                </li>
              );
            })}
          </ul>
        </Panel>

        {edit && companyId && (
          <Panel title={t('settingsUsersLive.peran-p0', { p0: edit.name })}>
            <fieldset className="space-y-2">
              {roles.map((item) => (
                <label key={item.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={editRoles.includes(item.id)}
                    onChange={(event) => setEditRoles(toggle(editRoles, item.id, event.target.checked))}
                  />
                  {roleLabel(t, item.id)}
                </label>
              ))}
            </fieldset>
            <div className="mt-4 flex gap-2">
              <Button
                className="h-9"
                onClick={() => {
                  const before = new Set(edit.roles);
                  const after = new Set(editRoles);
                  const calls: Promise<unknown>[] = [];
                  for (const item of editRoles) {
                    if (!before.has(item)) {
                      calls.push(api(`/api/companies/${companyId}/members/${edit.membership_id}`, {
                        method: 'POST',
                        body: JSON.stringify({ assign: item }),
                      }));
                    }
                  }
                  for (const item of edit.roles) {
                    if (BOOK.includes(item as RoleId) && item !== 'owner' && !after.has(item as RoleId)) {
                      calls.push(api(`/api/companies/${companyId}/members/${edit.membership_id}`, {
                        method: 'POST',
                        body: JSON.stringify({ remove: item }),
                      }));
                    }
                  }
                  setError(null);
                  void Promise.all(calls)
                    .then(async () => {
                      setNotice(t('settingsUsersLive.peran-p0-diperbarui', { p0: edit.name }));
                      setEdit(null);
                      await refreshSession();
                    })
                    .catch((err: unknown) => setError(message(err)));
                }}
              >
                {t('settingsUsersLive.simpan-peran')} </Button>
              <Button variant="ghost" className="h-9" onClick={() => setEdit(null)}>{t('settingsUsersLive.batal')}</Button>
            </div>
          </Panel>
        )}

        {isOwner && companyId && (
          <Panel title={t('settingsUsersLive.minta-akun-baru')} description={t('settingsUsersLive.tim-aequitas-memeriksa-permintaan-lalu-men')}>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                setError(null);
                void api(`/api/companies/${companyId}/login-requests`, {
                  method: 'POST',
                  body: JSON.stringify({ email, roles: reqRoles, purpose }),
                })
                  .then(() => {
                    setNotice(t('settingsUsersLive.permintaan-akun-terkirim'));
                    setEmail('');
                    setPurpose('');
                  })
                  .catch((err: unknown) => setError(message(err)));
              }}
            >
              <Field label={t('settingsUsersLive.email-kerja')} htmlFor="request-email">
                <Input id="request-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="h-9 bg-card" />
              </Field>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{t('settingsUsersLive.peran')}</legend>
                {roles.map((item) => (
                  <label key={item.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={reqRoles.includes(item.id)} onChange={(event) => setReqRoles(toggle(reqRoles, item.id, event.target.checked))} />
                    {roleLabel(t, item.id)}
                  </label>
                ))}
              </fieldset>
              <Field label={t('settingsUsersLive.tujuan')} htmlFor="request-purpose">
                <Textarea id="request-purpose" rows={2} value={purpose} onChange={(event) => setPurpose(event.target.value)} className="bg-card" />
              </Field>
              <Button type="submit" className="h-9"><Send aria-hidden /> {t('settingsUsersLive.kirim-permintaan')}</Button>
            </form>
          </Panel>
        )}

        {isOwner && companyId && (
          <Panel title={t('settingsUsersLive.sesi-di-perusahaan-ini')} description={t('settingsUsersLive.mencabut-sesi-hanya-menutup-akses-ke-perus')} flush>
            <ul className="divide-y text-sm">
              {sessions.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <span>{item.user_agent || t('settingsUsersLive.perangkat')}{item.place ? `, ${item.place}` : ''}</span>
                  <Button
                    variant="outline"
                    className="h-8"
                    onClick={() => {
                      void api(`/api/companies/${companyId}/sessions/${item.id}/revoke`, { method: 'POST' })
                        .then(async () => {
                          setNotice('Sesi di perusahaan ini dicabut.');
                          setSessions((list) => list.filter((row) => row.id !== item.id));
                          await refreshSession();
                        })
                        .catch((err: unknown) => setError(message(err)));
                    }}
                  >
                    {t('settingsUsersLive.cabut')} </Button>
                </li>
              ))}
              {!sessions.length && <li className="px-5 py-6 text-sm text-muted-foreground">{t('settingsUsersLive.tidak-ada-sesi-terbuka-di-perusahaan-ini')}</li>}
            </ul>
          </Panel>
        )}

        {isOwner && companyId && (
          <Panel title={t('settingsUsersLive.alihkan-kepemilikan')} description={t('settingsUsersLive.konfirmasi-kata-sandi-lalu-penerus-menerim')}>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                setError(null);
                void api('/api/step-up', { method: 'POST', body: JSON.stringify({ password: stepPassword }) })
                  .then(() => api(`/api/companies/${companyId}/transfer`, {
                    method: 'POST',
                    body: JSON.stringify({ successor_membership_id: successor, reason, keep_outgoing: false }),
                  }))
                  .then(() => setNotice('Alih kepemilikan menunggu penerus.'))
                  .catch((err: unknown) => setError(message(err)));
              }}
            >
              <Field label={t('settingsUsersLive.penerus')} htmlFor="successor">
                <select id="successor" className="h-9 w-full rounded-md border bg-card px-2 text-sm" value={successor} onChange={(event) => setSuccessor(event.target.value)}>
                  <option value="">{t('settingsUsersLive.pilih-anggota')}</option>
                  {members.filter((member) => member.membership_id !== session?.company?.membership_id && member.status === 'active').map((member) => (
                    <option key={member.membership_id} value={member.membership_id}>{member.name}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('settingsUsersLive.alasan')} htmlFor="transfer-reason">
                <Textarea id="transfer-reason" rows={2} value={reason} onChange={(event) => setReason(event.target.value)} className="bg-card" />
              </Field>
              <Field label={t('settingsUsersLive.kata-sandi-anda')} htmlFor="step-password">
                <Input id="step-password" type="password" value={stepPassword} onChange={(event) => setStepPassword(event.target.value)} className="h-9 bg-card" />
              </Field>
              <Button type="submit" className="h-9">{t('settingsUsersLive.mulai-alih-kepemilikan')}</Button>
            </form>
            <form
              className="mt-6 space-y-3 border-t pt-4"
              onSubmit={(event) => {
                event.preventDefault();
                void api(`/api/companies/${companyId}/transfer/accept`, { method: 'POST', body: JSON.stringify({ password: acceptPassword }) })
                  .then(async () => {
                    setNotice('Kepemilikan diterima.');
                    await refreshSession();
                  })
                  .catch((err: unknown) => setError(message(err)));
              }}
            >
              <Field label={t('settingsUsersLive.terima-sebagai-penerus')} htmlFor="accept-password" hint={t('settingsUsersLive.isi-kata-sandi-bila-alih-ini-ditujukan-kep')}>
                <Input id="accept-password" type="password" value={acceptPassword} onChange={(event) => setAcceptPassword(event.target.value)} className="h-9 bg-card" />
              </Field>
              <Button type="submit" variant="outline" className="h-9">{t('settingsUsersLive.terima-kepemilikan')}</Button>
            </form>
          </Panel>
        )}
      </div>
    </>
  );
}
