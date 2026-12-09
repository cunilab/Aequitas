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
import { actorById, LOGIN_REQUEST_LABEL, loginRequests, roleLabel, roles, simpleHistory, type Member, type RoleId } from '@/lib/demo-data';
import { appendTrail, revokeContext, seatFree, seatsUsed, setMember, useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';
import { settingsNav } from '../nav';
import { LiveUsers } from './live';

const WRITE_ROLES: RoleId[] = ['preparer', 'reviewer', 'closer', 'manager'];

/** D-12: compatible roles combine in one membership; Auditor stands alone. */
function roleProblem(sel: RoleId[]) {
  if (!sel.length) return 'Pilih minimal satu peran.';
  if (sel.includes('auditor') && sel.some((r) => WRITE_ROLES.includes(r))) return 'Auditor hanya membaca dan tidak bisa digabung dengan peran lain.';
  return null;
}

function RolePicker({ value, onChange, idPrefix, locked }: { value: RoleId[]; onChange: (v: RoleId[]) => void; idPrefix: string; locked?: { role: RoleId; reason: string } }) {
  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-2 text-sm font-medium">Peran (boleh lebih dari satu, kecuali Auditor)</legend>
      {roles.map((r) => {
        const isLocked = locked?.role === r.id;
        return (
          <label key={r.id} htmlFor={`${idPrefix}-${r.id}`} className="flex items-start gap-3 text-sm">
            <Checkbox id={`${idPrefix}-${r.id}`} disabled={isLocked} checked={value.includes(r.id)} onCheckedChange={(c) => onChange(c ? [...value, r.id] : value.filter((x) => x !== r.id))} className="mt-0.5" />
            <span>
              <span className="font-medium">{r.label}</span>
              <span className="block text-xs text-muted-foreground">{isLocked ? locked.reason : r.can}</span>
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
      ? 'Sudah ada permintaan yang menunggu untuk email ini.'
      : roleProblem(reqRoles) ?? (purpose.trim().length < 5 ? 'Tulis tujuan akun minimal 5 karakter.' : null);
  const editProblem = edit ? roleProblem(edit.roles) : null;
  const ownerId = company.owner;
  const list = company.hasData ? store.members : store.members.filter((m) => m.actor === ownerId);
  const membershipOp = opAllowed('membership');

  /** Owner safeguards (D-26): nobody demotes or deactivates the owner outside transfer; other Admins never touch the owner or themselves. */
  const guard = (m: Member, kind: 'roles' | 'status' | 'session'): { ok: boolean; reason?: string } => {
    // Restricted subscription: membership changes stop; security revocation stays open (D-28 allowlist).
    const op = opAllowed(kind === 'session' ? 'revoke-session' : 'membership');
    if (!op.ok) return op;
    if (m.actor === ownerId) {
      if (!isOwner) return { ok: false, reason: 'Hanya pemilik bisnis yang dapat mengubah akun pemilik.' };
      if (kind === 'roles') return { ok: false, reason: 'Peran pemilik hanya berubah lewat Alihkan kepemilikan.' };
      if (kind === 'status') return { ok: false, reason: 'Pemilik tidak bisa dinonaktifkan di luar alih kepemilikan.' };
      return { ok: true };
    }
    if (m.actor === actorId && !isOwner) return { ok: false, reason: 'Anda tidak bisa mengubah keanggotaan sendiri.' };
    if (kind === 'session' && !isOwner) return { ok: false, reason: 'Hanya pemilik bisnis yang dapat mencabut sesi.' };
    return { ok: true };
  };

  const missing = reason.trim().length < 5;
  const reProblem = act?.kind === 'reactivate' ? (!seatFree(store, company.id) ? `Kursi penuh: ${used} dari ${company.seats} kursi terpakai. Nonaktifkan akun lain atau minta tim Aequitas menaikkan batas.` : roleProblem(reRoles)) : null;

  if (live) return <LiveUsers />;

  return (
    <>
      <PageHeader title="Pengaturan" description="Anggota, peran dan aturan persetujuan perusahaan ini. Setiap perubahan dicatat di jejak audit." />
      <SubNav items={settingsNav} />
      {role !== 'manager' ? (
        <Denied reason="Hanya Manajer yang dapat melihat dan mengelola pengguna.">Ganti peran demo ke Manajer untuk mencoba.</Denied>
      ) : (
        <div className="space-y-6">
          <Panel
            title="Anggota"
            description="Akun dibuat oleh tim Aequitas. Satu keanggotaan per orang per perusahaan; peran efektif adalah gabungan perannya. Setiap akun hanya bisa masuk di satu perangkat."
            action={<SeatCount used={used} limit={company.seats} />}
            flush
          >
            {!isOwner && (
              <p className="border-b px-5 py-3 text-sm text-muted-foreground">
                Anda masuk sebagai Manajer, bukan pemilik bisnis. Anda bisa mengubah peran dan status anggota biasa. Akun pemilik, keanggotaan Anda sendiri, daftar sesi dan permintaan akun hanya dikelola pemilik.
              </p>
            )}
            <div className="relative overflow-x-auto">
              <Table className="min-w-[860px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Nama</TableHead>
                    <TableHead>Peran</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Sesi di perusahaan ini</TableHead>
                    <TableHead className="pr-5 text-right"><span className="sr-only">Tindakan</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((m) => {
                    const name = actorById(m.actor).name;
                    const roleGuard = guard(m, 'roles');
                    const statusGuard = guard(m, 'status');
                    const sessionGuard = !m.session ? { ok: false, reason: 'Tidak ada sesi aktif.' } : guard(m, 'session');
                    return (
                      <TableRow key={m.actor} className="align-top">
                        <TableCell className="pl-5">
                          <span className="flex flex-wrap items-center gap-2 font-medium">
                            {name}
                            {m.actor === ownerId && <Pill tone="accent"><Crown className="size-3" aria-hidden /> Pemilik bisnis</Pill>}
                          </span>
                          <span className="block text-xs text-muted-foreground">{m.email}</span>
                        </TableCell>
                        <TableCell><span className="flex flex-wrap gap-1.5">{m.roles.map((r) => <Pill key={r} tone={m.active ? 'neutral' : 'muted'}>{roleLabel(r)}</Pill>)}</span></TableCell>
                        <TableCell>{m.active ? <Pill tone="accent">Aktif</Pill> : <Pill tone="muted">Nonaktif</Pill>}</TableCell>
                        <TableCell className="text-sm">
                          {!isOwner ? (
                            <span className="text-xs text-muted-foreground">Hanya untuk pemilik</span>
                          ) : m.session ? (
                            <>
                              <span className="block">{m.session.device}, {m.session.place}</span>
                              <span className="num block text-xs text-muted-foreground">Masuk {dateTime(m.session.since)}</span>
                            </>
                          ) : (
                            <span className="text-xs text-muted-foreground">Tidak ada sesi. Terakhir {dateTime(m.lastSeen)}</span>
                          )}
                        </TableCell>
                        <TableCell className="pr-5">
                          <div className="flex items-start justify-end gap-2">
                            <HistoryButton
                              record={`Keanggotaan ${name}`}
                              versions={simpleHistory(
                                `member:${m.actor}`,
                                { Email: m.email, Peran: (m.actor === 'budi' ? ['reviewer'] as RoleId[] : m.roles).map(roleLabel).join(', '), Status: 'Aktif' },
                                { at: '2026-12-01T09:00', by: m.actor === ownerId ? 'Tim Aequitas' : 'Tim Aequitas, atas permintaan Andi Pratama', action: 'Akun dibuat' },
                                [
                                  ...(m.actor === 'budi' ? [{ at: '2026-12-10T09:00', by: 'Andi Pratama', action: 'Peran diubah', reason: 'Membantu menyusun saat akhir bulan', set: { Peran: 'Peninjau, Penyusun' } }] : []),
                                  ...(!m.active ? [{ at: '2026-12-30T08:40', by: 'Andi Pratama', action: 'Dinonaktifkan', reason: 'Kontrak magang selesai', set: { Status: 'Nonaktif' } }] : []),
                                ],
                              )}
                              restore={{ ok: false, reason: 'Akses tidak dipulihkan dari riwayat; gunakan Aktifkan kembali atau Ubah peran.' }}
                              onRestore={(msg) => fakeSave(undefined, msg)}
                            />
                            <DropdownMenu>
                              <DropdownMenuTrigger render={<Button variant="outline" className="h-9 px-3.5" />}>
                                Kelola <ChevronDown aria-hidden />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-72">
                                <DropdownMenuGroup>
                                  <ActionItem allowed={roleGuard} onClick={() => { setTried(false); setEdit({ actor: m.actor, roles: [...m.roles] }); }}>Ubah peran</ActionItem>
                                  {m.active ? (
                                    <ActionItem allowed={statusGuard} onClick={() => { setReason(''); setTried(false); setAct({ kind: 'deactivate', member: m }); }}>Nonaktifkan</ActionItem>
                                  ) : (
                                    <ActionItem allowed={statusGuard} onClick={() => { setReason(''); setTried(false); setReRoles([...m.roles]); setAct({ kind: 'reactivate', member: m }); }}>Aktifkan kembali</ActionItem>
                                  )}
                                  <ActionItem allowed={sessionGuard} onClick={() => { setReason(''); setTried(false); setAct({ kind: 'revoke', member: m }); }}>Cabut sesi</ActionItem>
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
            <Panel title="Minta akun baru" description="Tim Aequitas memeriksa permintaan lalu mengirim tautan aktivasi ke email itu.">
              {!isOwner ? (
                <p className="text-sm text-muted-foreground">Hanya pemilik bisnis yang dapat meminta akun baru. Minta Andi Pratama bila perlu anggota baru.</p>
              ) : (
                <form
                  noValidate
                  className="space-y-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setReqTried(true);
                    if (reqProblem) return;
                    fakeSave(undefined, `Permintaan akun untuk ${email} akan dikirim ke tim Aequitas.`);
                    setEmail(''); setPurpose(''); setReqTried(false);
                  }}
                >
                  <Field label="Email kerja" htmlFor="request-email">
                    <Input id="request-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={reqTried && reqProblem?.includes('email') ? true : undefined} className="h-9 bg-card" />
                  </Field>
                  <RolePicker value={reqRoles} onChange={setReqRoles} idPrefix="request" />
                  <Field label="Tujuan" htmlFor="request-purpose">
                    <Textarea id="request-purpose" rows={2} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Contoh: staf keuangan baru mulai Januari" className="bg-card" />
                  </Field>
                  <Notice tone="info">
                    Setiap akun aktif memakai satu kursi, termasuk Auditor. Saat ini {used} dari {company.seats} kursi terpakai. Undangan hanya bisa diterima bila ada kursi kosong.
                  </Notice>
                  {reqTried && reqProblem && <p className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{reqProblem}</p>}
                  <GuardedButton type="submit" allowed={membershipOp}><Send aria-hidden /> Kirim permintaan</GuardedButton>
                </form>
              )}
            </Panel>

            <Panel title="Status permintaan" description="Satu permintaan menunggu per email. Status pengiriman tautan ditampilkan terpisah." flush>
              <ul className="divide-y">
                {requests.map((r) => (
                  <li key={r.email} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-all">{r.email}</p>
                      <p className="text-xs text-muted-foreground">{r.roles.map(roleLabel).join(', ')}. {r.purpose}</p>
                      <p className="num text-xs text-muted-foreground">Diminta {dateTime(r.at)}{r.note && `. ${r.note}`}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Pill tone={REQUEST_TONE[r.status]}>{LOGIN_REQUEST_LABEL[r.status]}</Pill>
                      {r.status === 'pending' && isOwner && (
                        <ConfirmAction
                          variant="outline"
                          className="h-8"
                          allowed={membershipOp}
                          label="Tarik"
                          title={`Tarik permintaan untuk ${r.email}?`}
                          description="Permintaan berstatus Ditarik dan tetap tercatat. Anda bisa membuat permintaan baru nanti."
                          confirmLabel="Tarik permintaan"
                          needReason
                          onConfirm={() => fakeSave(undefined, 'Permintaan akan ditarik.')}
                        />
                      )}
                    </div>
                  </li>
                ))}
                {!requests.length && <li className="px-5 py-8 text-center text-sm text-muted-foreground">Belum ada permintaan akun.</li>}
              </ul>
            </Panel>
          </div>

          <Panel title="Persetujuan sendiri">
            <div className="flex items-start justify-between gap-6">
              <div className="max-w-[60ch] text-sm">
                <label htmlFor="self" className="font-medium">Izinkan Peninjau memposting draf yang ia susun sendiri</label>
                <p className="mt-1 text-muted-foreground">
                  Nonaktif secara bawaan: setiap draf disusun satu orang dan diposting orang lain. Aktifkan hanya bila perusahaan punya satu staf keuangan. Setiap posting oleh penyusunnya sendiri diberi tanda di jejak audit.
                </p>
              </div>
              <Switch id="self" disabled={!can('settings').ok} checked={selfApproval} onCheckedChange={(v) => (v ? (setReason(''), setTried(false), setConfirmSelf(true)) : setSelfApproval(false))} />
            </div>
          </Panel>
        </div>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Peran {edit && actorById(edit.actor).name}</DialogTitle>
            <DialogDescription>Perubahan peran dicatat di jejak audit beserta alasannya, dan sesi orang itu dicabut agar peran baru berlaku.</DialogDescription>
          </DialogHeader>
          {edit && (
            <RolePicker
              value={edit.roles}
              onChange={(r) => setEdit({ ...edit, roles: r })}
              idPrefix="edit"
              locked={!isOwner && !edit.roles.includes('manager') ? { role: 'manager', reason: 'Hanya pemilik bisnis yang dapat memberi peran Manajer.' } : undefined}
            />
          )}
          <div className="space-y-1.5">
            <label htmlFor="role-reason" className="text-sm font-medium">Alasan (dicatat di jejak audit)</label>
            <Textarea id="role-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className="bg-card" />
          </div>
          {tried && (editProblem || missing) && <p className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{editProblem ?? 'Tulis alasan minimal 5 karakter.'}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Batal</Button>
            <Button
              onClick={() => {
                setTried(true);
                if (editProblem || missing) return;
                const n = actorById(edit!.actor).name;
                setMember(edit!.actor, { roles: edit!.roles, session: undefined });
                appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: n, summary: `Peran diubah menjadi ${edit!.roles.map(roleLabel).join(', ')}; sesi di perusahaan ini dicabut`, reason: reason.trim() });
                setEdit(null);
                setReason('');
                fakeSave(undefined, `Peran ${n} diperbarui.`);
              }}
            >
              Simpan peran
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!act} onOpenChange={(o) => !o && setAct(null)}>
        <AlertDialogContent>
          {act && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {{ deactivate: 'Nonaktifkan', reactivate: 'Aktifkan kembali', revoke: 'Cabut sesi' }[act.kind]} {actorById(act.member.actor).name}?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {{
                    deactivate: 'Sesi dicabut seketika dan orang ini tidak bisa masuk ke perusahaan ini. ID anggota dan semua catatannya tetap utuh; kursinya dibebaskan. Perusahaan lain tidak terpengaruh.',
                    reactivate: `Konfirmasi peran yang diberikan lagi. Orang ini harus masuk dan memakai MFA lagi. Satu kursi akan terpakai (${used} dari ${company.seats} terpakai sekarang).`,
                    revoke: `Sesi ${actorById(act.member.actor).name} di perusahaan ini (${act.member.session?.device ?? 'perangkat itu'}) berakhir pada permintaan berikutnya. Perusahaan lain tidak terpengaruh. Orang ini bisa masuk lagi.`,
                  }[act.kind]}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {act.kind === 'reactivate' && <RolePicker value={reRoles} onChange={setReRoles} idPrefix="reactivate" />}
              {tried && reProblem && <p id="member-problem" className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{reProblem}</p>}
              <div className="space-y-1.5">
                <label htmlFor="member-reason" className="text-sm font-medium">Alasan (dicatat di jejak audit)</label>
                <Textarea id="member-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={tried && missing ? true : undefined} aria-describedby={tried && missing ? 'member-reason-error' : undefined} className="bg-card" />
                {tried && missing && <p id="member-reason-error" className="text-xs text-destructive">Tulis alasan minimal 5 karakter.</p>}
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel>Batal</AlertDialogCancel>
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
                      appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: n, summary: act.kind === 'deactivate' ? 'Keanggotaan dinonaktifkan; sesi di perusahaan ini dicabut; kursi dibebaskan' : `Keanggotaan diaktifkan kembali sebagai ${reRoles.map(roleLabel).join(', ')}; satu kursi terpakai`, reason: why });
                    }
                    setAct(null);
                    fakeSave(undefined, { deactivate: `${n} dinonaktifkan.`, reactivate: `${n} diaktifkan kembali.`, revoke: `Sesi ${n} di perusahaan ini dicabut.` }[act.kind]);
                  }}
                >
                  {{ deactivate: 'Nonaktifkan', reactivate: 'Aktifkan kembali', revoke: 'Cabut sesi' }[act.kind]}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmSelf} onOpenChange={setConfirmSelf}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aktifkan persetujuan sendiri?</AlertDialogTitle>
            <AlertDialogDescription>Peninjau akan bisa memposting draf buatannya sendiri. Setiap posting seperti itu ditandai di jejak audit.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="self-approval-reason" className="text-sm font-medium">Alasan (dicatat di jejak audit)</label>
            <Textarea id="self-approval-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: hanya satu staf keuangan sejak Januari" className="bg-card" />
            {tried && missing && <p className="text-xs text-destructive">Tulis alasan minimal 5 karakter.</p>}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <Button onClick={() => { setTried(true); if (missing) return; setSelfApproval(true); setConfirmSelf(false); fakeSave(undefined, 'Persetujuan sendiri aktif untuk sesi demo ini.'); }}>Aktifkan</Button>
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
