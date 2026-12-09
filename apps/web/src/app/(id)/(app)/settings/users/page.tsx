'use client';

import { useState } from 'react';
import { AlertCircle, ChevronDown, Crown, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Textarea } from '@/components/ui/textarea';
import { SeatCount } from '@/components/account-views';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { HistoryButton } from '@/components/history';
import { Denied, Field, GuardedButton, Notice, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { actorById, loginRequests, roles, simpleHistory, type Member, type RoleId } from '@/lib/demo-data';
import { loginRequestLabel, roleCan, roleLabel, uiText } from '@/i18n/labels';
import { appendTrail, revokeContext, seatFree, seatsUsed, setMember, useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';
import { settingsNav } from '../nav';
import { LiveUsers } from './live';
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const WRITE_ROLES: RoleId[] = ['preparer', 'reviewer', 'closer', 'manager'];

/** D-12: compatible roles combine in one membership; Auditor stands alone. */
function roleProblem(sel: RoleId[], t: (key: 'settingsUsers.pilih-minimal-satu-peran' | 'settingsUsers.auditor-hanya-membaca') => string) {
  if (!sel.length) return t('settingsUsers.pilih-minimal-satu-peran');
  if (sel.includes('auditor') && sel.some((r) => WRITE_ROLES.includes(r))) return t('settingsUsers.auditor-hanya-membaca');
  return null;
}

function RolePicker({ value, onChange, idPrefix, locked }: { value: RoleId[]; onChange: (v: RoleId[]) => void; idPrefix: string; locked?: { role: RoleId; reason: string } }) {
  const t = useTranslations();

  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-2 text-sm font-medium">{t('settingsUsers.peran-boleh-lebih-dari-satu-kecuali-audito')}</legend>
      {roles.map((r) => {
        const isLocked = locked?.role === r.id;
        return (
          <label key={r.id} htmlFor={`${idPrefix}-${r.id}`} className="flex items-start gap-3 text-sm">
            <Checkbox id={`${idPrefix}-${r.id}`} disabled={isLocked} checked={value.includes(r.id)} onCheckedChange={(c) => onChange(c ? [...value, r.id] : value.filter((x) => x !== r.id))} className="mt-0.5" />
            <span>
              <span className="font-medium">{roleLabel(t, r.id)}</span>
              <span className="block text-xs text-muted-foreground">{isLocked ? locked.reason : roleCan(t, r.id)}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

const REQUEST_TONE = { pending: 'warning', fulfilled: 'accent', declined: 'danger', withdrawn: 'muted' } as const;
type MemberAction = { kind: 'deactivate' | 'reactivate' | 'revoke'; member: Member };

export default function UsersPage() {
  const t = useTranslations();
  const fmt = useFormat();

  const { role, actorId, company, isOwner, fakeSave, selfApproval, setSelfApproval, opAllowed, can, live } = useDemo();
  const store = useStore();
  const used = seatsUsed(store, company.id);
  const [reRoles, setReRoles] = useState<RoleId[]>([]);
  const [email, setEmail] = useState('');
  const [reqRoles, setReqRoles] = useState<RoleId[]>(['preparer']);
  const [purpose, setPurpose] = useState('');
  const [reqTried, setReqTried] = useState(false);
  const [edit, setEdit] = useState<{ actor: string; roles: RoleId[] } | null>(null);
  const [act, setAct] = useState<MemberAction | null>(null);
  const [tried, setTried] = useState(false);
  const [confirmSelf, setConfirmSelf] = useState(false);
  const [reason, setReason] = useState('');

  const requests = loginRequests.filter((r) => r.company === company.id);
  const normalize = (e: string) => e.trim().toLowerCase();
  const pendingEmails = requests.filter((r) => r.status === 'pending').map((r) => normalize(r.email));
  const reqProblem = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
    ? 'Masukkan alamat email kerja yang valid.'
    : pendingEmails.includes(normalize(email))
      ? t('errors.already_pending')
      : roleProblem(reqRoles, t) ?? (purpose.trim().length < 5 ? t('settingsUsers.tulis-tujuan-akun-minimal-5-karakter') : null);
  const editProblem = edit ? roleProblem(edit.roles, t) : null;
  const ownerId = company.owner;
  const list = company.hasData ? store.members : store.members.filter((m) => m.actor === ownerId);
  const membershipOp = opAllowed('membership');

  /** Owner safeguards (D-26): nobody demotes or deactivates the owner outside transfer; other Admins never touch the owner or themselves. */
  const guard = (m: Member, kind: 'roles' | 'status' | 'session'): { ok: boolean; reason?: string } => {
    // Restricted subscription: membership changes stop; security revocation stays open (D-28 allowlist).
    const op = opAllowed(kind === 'session' ? 'revoke-session' : 'membership');
    if (!op.ok) return op;
    if (m.actor === ownerId) {
      if (!isOwner) return { ok: false, reason: t('settingsUsers.hanya-pemilik-ubah-akun') };
      if (kind === 'roles') return { ok: false, reason: t('settingsUsers.peran-pemilik-hanya-berubah-lewat-alihkan') };
      if (kind === 'status') return { ok: false, reason: t('settingsUsers.pemilik-tidak-bisa-dinonaktifkan-di-luar-a') };
      return { ok: true };
    }
    if (m.actor === actorId && !isOwner) return { ok: false, reason: t('settingsUsers.anda-tidak-bisa-mengubah-keanggotaan-sendi') };
    if (kind === 'session' && !isOwner) return { ok: false, reason: t('settingsUsers.hanya-pemilik-cabut-sesi') };
    return { ok: true };
  };

  const missing = reason.trim().length < 5;
  const reProblem = act?.kind === 'reactivate' ? (!seatFree(store, company.id) ? t('settingsUsers.kursi-penuh-p0-dari-p1-kursi-terpakai-no', { p0: used, p1: company.seats }) : roleProblem(reRoles, t)) : null;

  if (live) return <LiveUsers />;

  return (
    <>
      <PageHeader title={t('settingsUsers.pengaturan')} description={t('settingsUsers.anggota-peran-dan-aturan-persetujuan-perus')} />
      <SubNav items={settingsNav} />
      {role !== 'manager' ? (
        <Denied reason={t('settingsUsers.hanya-manajer-melihat')}>{t('settingsUsers.ganti-peran-demo-ke-manajer-untuk-mencoba')}</Denied>
      ) : (
        <div className="space-y-6">
          <Panel
            title={t('settingsUsers.anggota')}
            description={t('settingsUsers.akun-dibuat-oleh-tim-aequitas-satu-keanggo')}
            action={<SeatCount used={used} limit={company.seats} />}
            flush
          >
            {!isOwner && (
              <p className="border-b px-5 py-3 text-sm text-muted-foreground">
                {t('settingsUsers.anda-masuk-sebagai-manajer-bukan-pemilik-b')} </p>
            )}
            <div className="relative overflow-x-auto">
              <Table className="min-w-[860px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">{t('settingsUsers.nama')}</TableHead>
                    <TableHead>{t('settingsUsers.peran')}</TableHead>
                    <TableHead>{t('settingsUsers.status')}</TableHead>
                    <TableHead>{t('settingsUsers.sesi-di-perusahaan-ini')}</TableHead>
                    <TableHead className="pr-5 text-right"><span className="sr-only">{t('settingsUsers.tindakan')}</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((m) => {
                    const name = actorById(m.actor).name;
                    const roleGuard = guard(m, 'roles');
                    const statusGuard = guard(m, 'status');
                    const sessionGuard = !m.session ? { ok: false, reason: t('settingsUsers.tidak-ada-sesi-aktif') } : guard(m, 'session');
                    return (
                      <TableRow key={m.actor} className="align-top">
                        <TableCell className="pl-5">
                          <span className="flex flex-wrap items-center gap-2 font-medium">
                            {name}
                            {m.actor === ownerId && <Pill tone="accent"><Crown className="size-3" aria-hidden /> {t('settingsUsers.pemilik-bisnis')}</Pill>}
                          </span>
                          <span className="block text-xs text-muted-foreground">{m.email}</span>
                        </TableCell>
                        <TableCell><span className="flex flex-wrap gap-1.5">{m.roles.map((r) => <Pill key={r} tone={m.active ? 'neutral' : 'muted'}>{roleLabel(t, r)}</Pill>)}</span></TableCell>
                        <TableCell>{m.active ? <Pill tone="accent">{t('settingsUsers.aktif')}</Pill> : <Pill tone="muted">{t('settingsUsers.nonaktif')}</Pill>}</TableCell>
                        <TableCell className="text-sm">
                          {!isOwner ? (
                            <span className="text-xs text-muted-foreground">{t('settingsUsers.hanya-untuk-pemilik')}</span>
                          ) : m.session ? (
                            <>
                              <span className="block">{m.session.device}, {m.session.place}</span>
                              <span className="num block text-xs text-muted-foreground">{t('settingsUsers.masuk')} {fmt.dateTime(m.session.since)}</span>
                            </>
                          ) : (
                            <span className="text-xs text-muted-foreground">{t('settingsUsers.tidak-ada-sesi-terakhir')} {fmt.dateTime(m.lastSeen)}</span>
                          )}
                        </TableCell>
                        <TableCell className="pr-5">
                          <div className="flex items-start justify-end gap-2">
                            <HistoryButton
                              record={`Keanggotaan ${name}`}
                              versions={simpleHistory(
                                `member:${m.actor}`,
                                { Email: m.email, Peran: (m.actor === 'budi' ? ['reviewer'] as RoleId[] : m.roles).map((id) => roleLabel(t, id)).join(', '), Status: t('settingsUsers.aktif') },
                                { at: '2026-12-01T09:00', by: m.actor === ownerId ? t('audit.tim-aequitas') : 'Tim Aequitas, atas permintaan Andi Pratama', action: 'Akun dibuat' },
                                [
                                  ...(m.actor === 'budi' ? [{ at: '2026-12-10T09:00', by: 'Andi Pratama', action: 'Peran diubah', reason: 'Membantu menyusun saat akhir bulan', set: { Peran: 'Peninjau, Penyusun' } }] : []),
                                  ...(!m.active ? [{ at: '2026-12-30T08:40', by: 'Andi Pratama', action: 'Dinonaktifkan', reason: 'Kontrak magang selesai', set: { Status: t('settingsUsers.nonaktif') } }] : []),
                                ],
                              )}
                              restore={{ ok: false, reason: t('settingsUsers.akses-tidak-dipulihkan-dari-riwayat-gunaka') }}
                              onRestore={(msg) => fakeSave(undefined, msg)}
                            />
                            <DropdownMenu>
                              <DropdownMenuTrigger render={<Button variant="outline" className="h-9 px-3.5" />}>
                                {t('settingsUsers.kelola')} <ChevronDown aria-hidden />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-72">
                                <DropdownMenuGroup>
                                  <ActionItem allowed={roleGuard} onClick={() => { setTried(false); setEdit({ actor: m.actor, roles: [...m.roles] }); }}>{t('settingsUsers.ubah-peran')}</ActionItem>
                                  {m.active ? (
                                    <ActionItem allowed={statusGuard} onClick={() => { setReason(''); setTried(false); setAct({ kind: 'deactivate', member: m }); }}>{t('settingsUsers.nonaktifkan')}</ActionItem>
                                  ) : (
                                    <ActionItem allowed={statusGuard} onClick={() => { setReason(''); setTried(false); setReRoles([...m.roles]); setAct({ kind: 'reactivate', member: m }); }}>{t('settingsUsers.aktifkan-kembali')}</ActionItem>
                                  )}
                                  <ActionItem allowed={sessionGuard} onClick={() => { setReason(''); setTried(false); setAct({ kind: 'revoke', member: m }); }}>{t('settingsUsers.cabut-sesi')}</ActionItem>
                                </DropdownMenuGroup>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </Panel>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <Panel title={t('settingsUsers.minta-akun-baru')} description={t('settingsUsers.tim-aequitas-memeriksa-permintaan-lalu-men')}>
              {!isOwner ? (
                <p className="text-sm text-muted-foreground">{t('settingsUsers.hanya-pemilik-bisnis-yang-dapat-meminta-ak')}</p>
              ) : (
                <form
                  noValidate
                  className="space-y-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setReqTried(true);
                    if (reqProblem) return;
                    fakeSave(undefined, t('settingsUsers.permintaan-akun-untuk-p0-akan-dikirim-ke', { p0: email }));
                    setEmail(''); setPurpose(''); setReqTried(false);
                  }}
                >
                  <Field label={t('settingsUsers.email-kerja')} htmlFor="request-email">
                    <Input id="request-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={reqTried && reqProblem?.includes('email') ? true : undefined} className="h-9 bg-card" />
                  </Field>
                  <RolePicker value={reqRoles} onChange={setReqRoles} idPrefix="request" />
                  <Field label={t('settingsUsers.tujuan')} htmlFor="request-purpose">
                    <Textarea id="request-purpose" rows={2} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder={t('settingsUsers.contoh-staf-keuangan-baru-mulai-januari')} className="bg-card" />
                  </Field>
                  <Notice tone="info">
                    {t('settingsUsers.setiap-akun-aktif-memakai-satu-kursi-terma')} {used} {t('settingsUsers.dari')} {company.seats} {t('settingsUsers.kursi-terpakai-undangan-hanya-bisa-diterim')} </Notice>
                  {reqTried && reqProblem && <p className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{reqProblem}</p>}
                  <GuardedButton type="submit" allowed={membershipOp}><Send aria-hidden /> {t('settingsUsers.kirim-permintaan')}</GuardedButton>
                </form>
              )}
            </Panel>

            <Panel title={t('settingsUsers.status-permintaan')} description={t('settingsUsers.satu-permintaan-menunggu-per-email-status-')} flush>
              <ul className="divide-y">
                {requests.map((r) => (
                  <li key={r.email} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-all">{r.email}</p>
                      <p className="text-xs text-muted-foreground">{r.roles.map((id) => roleLabel(t, id)).join(', ')}. {uiText(t, r.purpose)}</p>
                      <p className="num text-xs text-muted-foreground">{t('settingsUsers.diminta')} {fmt.dateTime(r.at)}{r.note && `. ${uiText(t, r.note)}`}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Pill tone={REQUEST_TONE[r.status]}>{loginRequestLabel(t, r.status)}</Pill>
                      {r.status === 'pending' && isOwner && (
                        <ConfirmAction
                          variant="outline"
                          className="h-8"
                          allowed={membershipOp}
                          label={t('settingsUsers.tarik')}
                          title={t('settingsUsers.tarik-permintaan-untuk-p0', { p0: r.email })}
                          description={t('settingsUsers.permintaan-berstatus-ditarik-dan-tetap-ter')}
                          confirmLabel={t('settingsUsers.tarik-permintaan')}
                          needReason
                          onConfirm={() => fakeSave(undefined, t('settingsUsers.permintaan-akan-ditarik'))}
                        />
                      )}
                    </div>
                  </li>
                ))}
                {!requests.length && <li className="px-5 py-8 text-center text-sm text-muted-foreground">{t('settingsUsers.belum-ada-permintaan-akun')}</li>}
              </ul>
            </Panel>
          </div>

          <Panel title={t('settingsUsers.persetujuan-sendiri')}>
            <div className="flex items-start justify-between gap-6">
              <div className="max-w-[60ch] text-sm">
                <label htmlFor="self" className="font-medium">{t('settingsUsers.izinkan-peninjau-memposting-draf-yang-ia-s')}</label>
                <p className="mt-1 text-muted-foreground">
                  {t('settingsUsers.nonaktif-secara-bawaan-setiap-draf-disusun')} </p>
              </div>
              <Switch id="self" disabled={!can('settings').ok} checked={selfApproval} onCheckedChange={(v) => (v ? (setReason(''), setTried(false), setConfirmSelf(true)) : setSelfApproval(false))} />
            </div>
          </Panel>
        </div>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settingsUsers.peran')} {edit && actorById(edit.actor).name}</DialogTitle>
            <DialogDescription>{t('settingsUsers.perubahan-peran-dicatat-di-jejak-audit-bes')}</DialogDescription>
          </DialogHeader>
          {edit && (
            <RolePicker
              value={edit.roles}
              onChange={(r) => setEdit({ ...edit, roles: r })}
              idPrefix="edit"
              locked={!isOwner && !edit.roles.includes('manager') ? { role: 'manager', reason: t('settingsUsers.hanya-pemilik-peran-manajer') } : undefined}
            />
          )}
          <div className="space-y-1.5">
            <label htmlFor="role-reason" className="text-sm font-medium">{t('settingsUsers.alasan-dicatat-di-jejak-audit')}</label>
            <Textarea id="role-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className="bg-card" />
          </div>
          {tried && (editProblem || missing) && <p className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{editProblem ?? t('settingsUsers.tulis-alasan-minimal-5-karakter')}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>{t('settingsUsers.batal')}</Button>
            <Button
              onClick={() => {
                setTried(true);
                if (editProblem || missing) return;
                const n = actorById(edit!.actor).name;
                setMember(edit!.actor, { roles: edit!.roles, session: undefined });
                appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: n, summary: t('settingsUsers.peran-diubah-menjadi-p0-sesi-di-perusaha', { p0: edit!.roles.map((id) => roleLabel(t, id)).join(', ') }), reason: reason.trim() });
                setEdit(null);
                setReason('');
                fakeSave(undefined, t('settingsUsers.peran-p0-diperbarui', { p0: n }));
              }}
            >
              {t('settingsUsers.simpan-peran')} </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!act} onOpenChange={(o) => !o && setAct(null)}>
        <AlertDialogContent>
          {act && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {{ deactivate: t('settingsUsers.nonaktifkan'), reactivate: t('settingsUsers.aktifkan-kembali'), revoke: t('settingsUsers.cabut-sesi') }[act.kind]} {actorById(act.member.actor).name}?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {{
                    deactivate: t('settingsUsers.sesi-dicabut-seketika-dan-orang-ini-tidak-'),
                    reactivate: t('settingsUsers.konfirmasi-peran-yang-diberikan-lagi-ora', { p0: used, p1: company.seats }),
                    revoke: t('settingsUsers.sesi-p0-di-perusahaan-ini-p1-berakhir-pa', { p0: actorById(act.member.actor).name, p1: act.member.session?.device ?? t('settingsUsers.perangkat-itu') }),
                  }[act.kind]}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {act.kind === 'reactivate' && <RolePicker value={reRoles} onChange={setReRoles} idPrefix="reactivate" />}
              {tried && reProblem && <p id="member-problem" className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{reProblem}</p>}
              <div className="space-y-1.5">
                <label htmlFor="member-reason" className="text-sm font-medium">{t('settingsUsers.alasan-dicatat-di-jejak-audit')}</label>
                <Textarea id="member-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={tried && missing ? true : undefined} aria-describedby={tried && missing ? 'member-reason-error' : undefined} className="bg-card" />
                {tried && missing && <p id="member-reason-error" className="text-xs text-destructive">{t('settingsUsers.tulis-alasan-minimal-5-karakter')}</p>}
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('settingsUsers.batal')}</AlertDialogCancel>
                <Button
                  variant={act.kind === 'reactivate' ? 'default' : 'destructive'}
                  onClick={() => {
                    setTried(true);
                    if (reProblem || missing) return (reProblem ? null : document.getElementById('member-reason')?.focus());
                    const m = act.member;
                    const n = actorById(m.actor).name;
                    const why = reason.trim();
                    if (act.kind === 'revoke') revokeContext(company.id, m.actor, actorId, why);
                    else {
                      setMember(m.actor, act.kind === 'deactivate' ? { active: false, session: undefined } : { active: true, roles: reRoles });
                      appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: n, summary: act.kind === 'deactivate' ? t('settingsUsers.keanggotaan-dinonaktifkan') : t('settingsUsers.keanggotaan-diaktifkan-kembali-sebagai-p', { p0: reRoles.map((id) => roleLabel(t, id)).join(', ') }), reason: why });
                    }
                    setAct(null);
                    fakeSave(undefined, { deactivate: t('settingsUsers.p0-dinonaktifkan', { p0: n }), reactivate: t('settingsUsers.p0-diaktifkan-kembali', { p0: n }), revoke: t('settingsUsers.sesi-p0-di-perusahaan-ini-dicabut', { p0: n }) }[act.kind]);
                  }}
                >
                  {{ deactivate: t('settingsUsers.nonaktifkan'), reactivate: t('settingsUsers.aktifkan-kembali'), revoke: t('settingsUsers.cabut-sesi') }[act.kind]}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmSelf} onOpenChange={setConfirmSelf}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settingsUsers.aktifkan-persetujuan-sendiri')}</AlertDialogTitle>
            <AlertDialogDescription>{t('settingsUsers.peninjau-akan-bisa-memposting-draf-buatann')}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="self-approval-reason" className="text-sm font-medium">{t('settingsUsers.alasan-dicatat-di-jejak-audit')}</label>
            <Textarea id="self-approval-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('settingsUsers.contoh-hanya-satu-staf-keuangan-sejak-janu')} className="bg-card" />
            {tried && missing && <p className="text-xs text-destructive">{t('settingsUsers.tulis-alasan-minimal-5-karakter')}</p>}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('settingsUsers.batal')}</AlertDialogCancel>
            <Button onClick={() => { setTried(true); if (missing) return; setSelfApproval(true); setConfirmSelf(false); fakeSave(undefined, t('settingsUsers.persetujuan-sendiri-aktif-untuk-sesi-demo')); }}>{t('settingsUsers.aktifkan')}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Menu item that stays visible when refused, with the reason underneath. */
function ActionItem({ allowed, onClick, children }: { allowed: { ok: boolean; reason?: string }; onClick: () => void; children: string }) {
  return (
    <DropdownMenuItem disabled={!allowed.ok} onClick={onClick} className="flex-col items-start gap-0.5">
      <span>{children}</span>
      {!allowed.ok && <span className="text-xs text-muted-foreground">{allowed.reason}</span>}
    </DropdownMenuItem>
  );
}
