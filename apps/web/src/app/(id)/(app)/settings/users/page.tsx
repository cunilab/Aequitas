'use client';

import { useState } from 'react';
import { AlertCircle, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
import { useDemo } from '@/components/demo-context';
import { Denied, Field, PageHeader, Panel, Pill, SubNav } from '@/components/kit';
import { actorById, invites, members, roleLabel, roles, type RoleId } from '@/lib/demo-data';
import { dateTime } from '@/lib/format';
import { settingsNav } from '../nav';

const WRITE_ROLES: RoleId[] = ['preparer', 'reviewer', 'closer', 'admin'];

function roleProblem(sel: RoleId[]) {
  if (!sel.length) return 'Pilih minimal satu peran.';
  if (sel.includes('auditor') && sel.some((r) => WRITE_ROLES.includes(r))) return 'Auditor hanya membaca dan tidak bisa digabung dengan peran lain.';
  return null;
}

function RolePicker({ value, onChange, idPrefix }: { value: RoleId[]; onChange: (v: RoleId[]) => void; idPrefix: string }) {
  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-2 text-sm font-medium">Peran (boleh lebih dari satu)</legend>
      {roles.map((r) => (
        <label key={r.id} htmlFor={`${idPrefix}-${r.id}`} className="flex items-start gap-3 text-sm">
          <Checkbox id={`${idPrefix}-${r.id}`} checked={value.includes(r.id)} onCheckedChange={(c) => onChange(c ? [...value, r.id] : value.filter((x) => x !== r.id))} className="mt-0.5" />
          <span><span className="font-medium">{r.label}</span><span className="block text-xs text-muted-foreground">{r.can}</span></span>
        </label>
      ))}
    </fieldset>
  );
}

export default function UsersPage() {
  const { can, fakeSave, selfApproval, setSelfApproval } = useDemo();
  const allowed = can('settings');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [inviteRoles, setInviteRoles] = useState<RoleId[]>(['preparer']);
  const [edit, setEdit] = useState<{ actor: string; roles: RoleId[] } | null>(null);
  const [tried, setTried] = useState(false);
  const [confirmSelf, setConfirmSelf] = useState(false);
  const [reason, setReason] = useState('');

  const inviteProblem = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? 'Masukkan alamat email yang valid.' : roleProblem(inviteRoles);
  const editProblem = edit ? roleProblem(edit.roles) : null;

  return (
    <>
      <PageHeader
        title="Pengaturan"
        description="Pengguna, peran dan aturan persetujuan perusahaan ini. Setiap perubahan dicatat di jejak audit."
        actions={allowed.ok ? <Button className="h-9" onClick={() => { setEmail(''); setInviteRoles(['preparer']); setTried(false); setInviteOpen(true); }}><UserPlus /> Undang pengguna</Button> : undefined}
      />
      <SubNav items={settingsNav} />
      {!allowed.ok ? (
        <Denied reason="Hanya Admin yang dapat melihat dan mengelola pengguna." >Ganti peran demo ke Admin untuk mencoba.</Denied>
      ) : (
        <div className="space-y-6">
          <Panel title="Anggota" description="Satu keanggotaan per orang per perusahaan. Peran efektif adalah gabungan semua perannya." flush>
            <div className="relative overflow-x-auto">
              <Table className="min-w-[640px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Nama</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Peran</TableHead>
                    <TableHead className="pr-5 text-right"><span className="sr-only">Tindakan</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((m) => (
                    <TableRow key={m.actor}>
                      <TableCell className="pl-5 font-medium">{actorById(m.actor).name}</TableCell>
                      <TableCell className="text-muted-foreground">{m.email}</TableCell>
                      <TableCell><span className="flex flex-wrap gap-1.5">{m.roles.map((r) => <Pill key={r}>{roleLabel(r)}</Pill>)}</span></TableCell>
                      <TableCell className="pr-5 text-right">
                        <Button variant="outline" className="h-8" onClick={() => { setTried(false); setEdit({ actor: m.actor, roles: [...m.roles] }); }}>Ubah peran</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {invites.map((i) => (
                    <TableRow key={i.email}>
                      <TableCell className="pl-5 text-muted-foreground italic">Menunggu diterima</TableCell>
                      <TableCell className="text-muted-foreground">{i.email}<span className="num block text-xs">Diundang {dateTime(i.sentAt)}</span></TableCell>
                      <TableCell><span className="flex flex-wrap gap-1.5">{i.roles.map((r) => <Pill key={r} tone="muted">{roleLabel(r)}</Pill>)}</span></TableCell>
                      <TableCell className="pr-5 text-right"><Button variant="ghost" className="h-8" onClick={() => fakeSave(undefined, 'Undangan akan dikirim ulang.')}>Kirim ulang</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Panel>

          <Panel title="Persetujuan sendiri">
            <div className="flex items-start justify-between gap-6">
              <div className="max-w-[60ch] text-sm">
                <label htmlFor="self" className="font-medium">Izinkan Peninjau memposting draf yang ia susun sendiri</label>
                <p className="mt-1 text-muted-foreground">
                  Nonaktif secara bawaan: setiap draf disusun satu orang dan diposting orang lain. Aktifkan hanya bila perusahaan punya satu staf keuangan. Setiap posting oleh penyusunnya sendiri diberi tanda di jejak audit.
                </p>
              </div>
              <Switch id="self" checked={selfApproval} onCheckedChange={(v) => (v ? (setReason(''), setTried(false), setConfirmSelf(true)) : setSelfApproval(false))} />
            </div>
          </Panel>
        </div>
      )}

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Undang pengguna</DialogTitle>
            <DialogDescription>Undangan berlaku 7 hari. Peran bisa diubah setelah undangan diterima.</DialogDescription>
          </DialogHeader>
          <form id="invite" noValidate className="space-y-5" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!inviteProblem) { setInviteOpen(false); fakeSave(undefined, `Undangan akan dikirim ke ${email}.`); } }}>
            <Field label="Email" htmlFor="invite-email">
              <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={tried && inviteProblem?.includes('email') ? true : undefined} className="h-9 bg-card" />
            </Field>
            <RolePicker value={inviteRoles} onChange={setInviteRoles} idPrefix="invite" />
            {tried && inviteProblem && <p className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{inviteProblem}</p>}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>Batal</Button>
            <Button type="submit" form="invite">Kirim undangan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Peran {edit && actorById(edit.actor).name}</DialogTitle>
            <DialogDescription>Perubahan peran dicatat di jejak audit dan berlaku pada permintaan berikutnya.</DialogDescription>
          </DialogHeader>
          {edit && <RolePicker value={edit.roles} onChange={(r) => setEdit({ ...edit, roles: r })} idPrefix="ubah" />}
          {tried && editProblem && <p className="flex items-center gap-2 text-sm text-destructive"><AlertCircle className="size-4" aria-hidden />{editProblem}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Batal</Button>
            <Button onClick={() => { setTried(true); if (!editProblem) { setEdit(null); fakeSave(undefined, 'Peran akan diperbarui.'); } }}>Simpan peran</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmSelf} onOpenChange={setConfirmSelf}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aktifkan persetujuan sendiri?</AlertDialogTitle>
            <AlertDialogDescription>Peninjau akan bisa memposting draf buatannya sendiri. Setiap posting seperti itu ditandai di jejak audit.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="self-approval-reason" className="text-sm font-medium">Alasan (dicatat di jejak audit)</label>
            <Textarea id="self-approval-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: hanya satu staf keuangan sejak Januari" className="bg-card" />
            {tried && reason.trim().length < 5 && <p className="text-xs text-destructive">Tulis alasan minimal 5 karakter.</p>}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <Button onClick={() => { setTried(true); if (reason.trim().length < 5) return; setSelfApproval(true); setConfirmSelf(false); fakeSave(undefined, 'Persetujuan sendiri aktif untuk sesi demo ini.'); }}>Aktifkan</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
