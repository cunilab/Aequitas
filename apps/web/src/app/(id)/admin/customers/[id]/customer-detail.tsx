'use client';

import { useState } from 'react';
import { Crown, Eye, KeyRound, LogIn, LogOut, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { fakeAdminSave } from '@/components/admin-shell';
import { areaLabel, GRANT_EXPIRES, SeatCount, SubscriptionPill, useCountdown } from '@/components/account-views';
import { Choice } from '@/components/choice';
import { ConfirmAction } from '@/components/confirm';
import { Facts, Field, Notice, PageHeader, Panel, Pill, Segmented } from '@/components/kit';
import { customerById, entryTotal, partyById, posted, SUBSCRIPTION_LABEL, SUPPORT_AREAS, supportRequest, type Subscription } from '@/lib/demo-data';
import { date, dateTime, num } from '@/lib/format';

const TRANSITIONS: Record<Subscription, { to: Subscription; label: string; note: string }[]> = {
  active: [
    { to: 'past_due', label: 'Tandai lewat jatuh tempo', note: 'Masa tenggang 7 hari dimulai; pemilik melihat peringatan bertanggal dan pekerjaan tetap normal.' },
    { to: 'suspended', label: 'Tangguhkan', note: 'Seketika: hanya pemilik dan Auditor yang bisa masuk, buku hanya bisa dibaca, akses dukungan berakhir.' },
    { to: 'ended', label: 'Catat pembatalan', note: 'Layanan berakhir pada tanggal berlaku. Pemilik mendapat portal ekspor selama masa retensi.' },
  ],
  past_due: [
    { to: 'active', label: 'Catat pelunasan', note: 'Status kembali Aktif dan peringatan hilang.' },
    { to: 'suspended', label: 'Tangguhkan', note: 'Hanya pemilik dan Auditor yang bisa masuk, buku hanya bisa dibaca.' },
    { to: 'ended', label: 'Catat pembatalan', note: 'Layanan berakhir pada tanggal berlaku.' },
  ],
  suspended: [
    { to: 'active', label: 'Aktifkan kembali', note: 'Hanya setelah pembayaran atau penyebab penangguhan diverifikasi.' },
    { to: 'ended', label: 'Catat pembatalan', note: 'Layanan berakhir pada tanggal berlaku.' },
  ],
  ended: [{ to: 'active', label: 'Kontrak ulang', note: 'Perusahaan yang masih disimpan aktif lagi dengan ID, riwayat dan kontrak lamanya.' }],
};

const mask = (npwp: string) => (/\d/.test(npwp) ? `${npwp.slice(0, 4)} •••• •••• ${npwp.slice(-4)}` : npwp);

/** Read-only, masked view of the granted area inside the separate support session. */
function SupportSession({ customer, onLeave }: { customer: string; onLeave: () => void }) {
  const left = useCountdown();
  return (
    <>
      <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-accent px-4 py-3 text-sm text-accent-foreground">
        <p className="flex items-start gap-2">
          <Eye className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span><span className="font-medium">Akses dukungan aktif.</span> Rizky Hidayat, {areaLabel(supportRequest.area)}, baca saja, sampai <span className="num">{GRANT_EXPIRES}</span> (sisa <span className="num">{left}</span>).</span>
        </p>
        <Button variant="outline" className="h-8 bg-card" onClick={onLeave}><LogOut aria-hidden /> Keluar sesi dukungan</Button>
      </div>
      <PageHeader title={`Jurnal ${customer}`} description="Tampilan dukungan: hanya baca, NPWP dan nomor rekening disamarkan. Tidak ada unduhan, ekspor, lampiran atau penulisan. Tanda terima tampilan ini sudah dicatat di jejak audit pelanggan sebelum data ditampilkan." />
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table className="min-w-[720px]">
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Entri</TableHead>
              <TableHead>Tanggal</TableHead>
              <TableHead>Uraian</TableHead>
              <TableHead>NPWP pihak</TableHead>
              <TableHead className="pr-5 text-right">Jumlah (Rp)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {posted.map((e) => {
              const p = partyById(e.partyId);
              return (
                <TableRow key={e.id}>
                  <TableCell className="num pl-5 font-medium">{e.id}</TableCell>
                  <TableCell className="num whitespace-nowrap">{date(e.date)}</TableCell>
                  <TableCell className="whitespace-normal">{e.memo}<span className="block text-xs text-muted-foreground">{p?.name ?? 'Tanpa pihak'}</span></TableCell>
                  <TableCell className="num text-muted-foreground">{p ? mask(p.npwp) : '—'}</TableCell>
                  <TableCell className="num pr-5 text-right">{num(entryTotal(e))}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

export function CustomerDetail({ id }: { id: string }) {
  const c = customerById(id)!;
  const [state, setState] = useState<Subscription>(c.state);
  const [support, setSupport] = useState(c.support);
  const [inSession, setInSession] = useState(false);
  const [seats, setSeats] = useState(String(c.seats));
  const [effective, setEffective] = useState('2027-01-31');
  const [reqOpen, setReqOpen] = useState(false);
  const [req, setReq] = useState<{ area: string | null; reason: string; hours: string }>({ area: 'journal', reason: '', hours: '1' });
  const [reqTried, setReqTried] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [login, setLogin] = useState({ name: '', email: '' });
  const [loginLink, setLoginLink] = useState<string | null>(null);
  const [loginTried, setLoginTried] = useState(false);
  const active = c.logins.filter((l) => l.status === 'Aktif').length;
  const h = Number(req.hours);
  const reqProblem = !req.area ? 'Pilih satu area.' : req.reason.trim().length < 5 ? 'Tulis alasan dan nomor tiket.' : !Number.isInteger(h) || h < 1 || h > 24 ? 'Durasi 1 sampai 24 jam.' : null;
  const loginProblem = login.name.trim().length < 3 ? 'Isi nama.' : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(login.email) ? 'Masukkan email yang valid.' : active >= Number(seats) ? `Semua ${seats} kursi terpakai. Naikkan batas kursi dulu.` : null;

  if (inSession) return <SupportSession customer={c.name} onLeave={() => { setInSession(false); fakeAdminSave('Sesi dukungan ditutup.'); }} />;

  return (
    <>
      <PageHeader back={{ href: '/admin', label: 'Pelanggan' }} title={c.name} description={`NPWP ${c.npwp}. Data layanan saja; isi buku hanya terbuka lewat akses dukungan.`} actions={<SubscriptionPill state={state} />} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Panel>
            <Facts
              items={[
                { label: 'Pemilik bisnis', value: <>{c.owner.name}<span className="block text-xs text-muted-foreground">{c.owner.email}</span></> },
                { label: 'Pelanggan sejak', value: <span className="num">{date(c.since)}</span> },
                { label: 'Status langganan', value: <span className="flex flex-col items-start gap-1"><SubscriptionPill state={state} /><span className="text-xs text-muted-foreground">{state === c.state ? c.dueNote : 'Diubah di sesi demo ini'}</span></span> },
              ]}
            />
          </Panel>

          <Panel
            title="Akun"
            description="Metadata akun saja. Tim Aequitas membuat akun; peran dan status diatur pemilik bisnis."
            action={<Button className="h-9" onClick={() => { setLogin({ name: '', email: '' }); setLoginLink(null); setLoginTried(false); setLoginOpen(true); }}><UserPlus aria-hidden /> Buat akun</Button>}
            flush
          >
            <div className="overflow-x-auto">
              <Table className="min-w-[560px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Nama</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="pr-5">Terakhir masuk</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {c.logins.map((l) => (
                    <TableRow key={l.email}>
                      <TableCell className="pl-5">
                        <span className="flex flex-wrap items-center gap-2 font-medium">{l.name}{l.owner && <Pill tone="accent"><Crown className="size-3" aria-hidden /> Pemilik bisnis</Pill>}</span>
                        <span className="block text-xs text-muted-foreground">{l.email}</span>
                      </TableCell>
                      <TableCell><Pill tone={l.status === 'Aktif' ? 'accent' : l.status === 'Nonaktif' ? 'muted' : 'warning'}>{l.status}</Pill></TableCell>
                      <TableCell className="num pr-5 text-muted-foreground">{l.lastSignIn ? dateTime(l.lastSignIn) : 'Belum pernah'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Panel>

          <Panel
            title="Akses dukungan"
            description="Meminta izin pemilik untuk membaca satu area. Tanpa izin aktif, isi buku tidak bisa dibuka."
            action={
              <div className="flex items-center gap-2">
                <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">Demo</span>
                <Segmented label="Kontrol demo: keadaan akses dukungan" value={support} onChange={setSupport} options={[{ id: 'none', label: 'Tanpa izin' }, { id: 'pending', label: 'Menunggu' }, { id: 'active', label: 'Aktif' }]} />
              </div>
            }
          >
            {support === 'none' && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">Tidak ada izin atau permintaan. Pemilik bisnis menerima notifikasi dan bisa menyetujui, mempersempit atau menolak.</p>
                <Button className="h-9" disabled={state === 'suspended' || state === 'ended'} onClick={() => { setReqTried(false); setReqOpen(true); }}><KeyRound aria-hidden /> Minta akses dukungan</Button>
                {(state === 'suspended' || state === 'ended') && <p className="text-xs text-muted-foreground">Akses dukungan tidak tersedia saat langganan {SUBSCRIPTION_LABEL[state].toLowerCase()}.</p>}
              </div>
            )}
            {support === 'pending' && (
              <div className="space-y-4">
                <Notice>Menunggu persetujuan {c.owner.name}. Permintaan berakhir {dateTime(supportRequest.expiresAt)} bila tidak dijawab.</Notice>
                <Facts items={[{ label: 'Area', value: areaLabel(supportRequest.area) }, { label: 'Durasi', value: `${supportRequest.hours} jam` }, { label: 'Alasan', value: supportRequest.reason }]} />
                <ConfirmAction variant="outline" allowed={{ ok: true }} label="Tarik permintaan" title="Tarik permintaan akses?" description="Permintaan berstatus ditarik dan tetap tercatat di audit platform dan jejak audit pelanggan." confirmLabel="Tarik permintaan" needReason onConfirm={() => { setSupport('none'); fakeAdminSave('Permintaan akan ditarik.'); }} />
              </div>
            )}
            {support === 'active' && (
              <div className="space-y-4">
                <p className="text-sm">Izin aktif: {areaLabel(supportRequest.area)}, baca saja, sampai <span className="num font-medium">{GRANT_EXPIRES}</span>. Pemilik bisa mencabutnya kapan saja.</p>
                <Button className="h-9" onClick={() => setInSession(true)}><LogIn aria-hidden /> Masuk sesi dukungan</Button>
                <p className="text-xs text-muted-foreground">Sesi terpisah dari sesi operator. Setiap tampilan menulis tanda terima ke jejak audit pelanggan sebelum data ditampilkan.</p>
              </div>
            )}
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel title="Ubah status langganan" description="Setiap perubahan menyimpan status lama dan baru, pelaku, alasan, waktu berlaku dan waktu dicatat, lalu dicerminkan ke jejak audit pelanggan.">
            <div className="space-y-4">
              {TRANSITIONS[state].map((t) => (
                <div key={t.to} className="space-y-1.5">
                  <ConfirmAction
                    variant={t.to === 'active' ? 'default' : 'outline'}
                    allowed={{ ok: true }}
                    label={t.label}
                    title={`${SUBSCRIPTION_LABEL[state]} → ${SUBSCRIPTION_LABEL[t.to]}?`}
                    description={t.note}
                    confirmLabel={t.label}
                    needReason
                    onConfirm={() => { setState(t.to); if (t.to !== 'active') setSupport('none'); fakeAdminSave(`Status akan menjadi ${SUBSCRIPTION_LABEL[t.to]}.`); }}
                  >
                    {t.to === 'ended' && (
                      <Field label="Tanggal berlaku" htmlFor="effective-date">
                        <Input id="effective-date" type="date" value={effective} onChange={(e) => setEffective(e.target.value)} className="num block h-9 w-44 bg-card" />
                      </Field>
                    )}
                  </ConfirmAction>
                  <p className="text-xs text-muted-foreground">{t.note}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Kursi">
            <div className="space-y-4">
              <SeatCount used={active} limit={c.seats} />
              <p className="text-xs text-muted-foreground">Akun aktif dihitung sebagai kursi, termasuk Auditor untuk sementara. Akun nonaktif membebaskan kursinya.</p>
              <Field label="Batas kursi" htmlFor="seat-limit">
                <Input id="seat-limit" type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} className="num block h-9 w-28 bg-card" />
              </Field>
              <ConfirmAction
                variant="outline"
                allowed={Number(seats) === c.seats ? { ok: false, reason: 'Ubah angkanya dulu.' } : Number(seats) < active ? { ok: false, reason: `Tidak boleh di bawah ${active} akun aktif.` } : { ok: true }}
                label="Simpan batas kursi"
                title={`Ubah batas kursi ${c.seats} → ${seats}?`}
                description="Perubahan dicatat di audit platform dan dicerminkan ke jejak audit pelanggan."
                confirmLabel="Simpan"
                needReason
                onConfirm={() => fakeAdminSave(`Batas kursi akan menjadi ${seats}.`)}
              />
            </div>
          </Panel>
        </aside>
      </div>

      <Dialog open={reqOpen} onOpenChange={setReqOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Minta akses dukungan</DialogTitle>
            <DialogDescription>Pemilik bisnis {c.owner.name} menerima permintaan ini. Akses baca saja untuk satu area; NPWP dan nomor rekening disamarkan.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label="Area" htmlFor="request-area"><Choice id="request-area" value={req.area} onChange={(v) => setReq({ ...req, area: v })} options={SUPPORT_AREAS} /></Field>
            <Field label="Alasan dan nomor tiket" htmlFor="request-reason"><Textarea id="request-reason" rows={3} value={req.reason} onChange={(e) => setReq({ ...req, reason: e.target.value })} className="bg-card" /></Field>
            <Field label="Durasi (jam)" htmlFor="request-hours" hint="Bawaan 1 jam, paling lama 24 jam."><Input id="request-hours" type="number" min={1} max={24} value={req.hours} onChange={(e) => setReq({ ...req, hours: e.target.value })} className="num block h-9 w-28 bg-card" /></Field>
            {reqTried && reqProblem && <p className="text-sm text-destructive">{reqProblem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReqOpen(false)}>Batal</Button>
            <Button onClick={() => { setReqTried(true); if (reqProblem) return; setReqOpen(false); setSupport('pending'); fakeAdminSave('Permintaan akses akan dikirim ke pemilik bisnis.'); }}>Kirim permintaan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={loginOpen} onOpenChange={setLoginOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buat akun</DialogTitle>
            <DialogDescription>Akun tambahan untuk {c.name}, biasanya dari permintaan pemilik bisnis. Peran diatur pemilik setelah akun aktif.</DialogDescription>
          </DialogHeader>
          {loginLink ? (
            <div className="space-y-2 text-sm">
              <p>Tautan aktivasi untuk {login.email} (sekali pakai, berlaku 7 hari):</p>
              <code className="num block rounded-md border bg-background px-3 py-2 break-all">{loginLink}</code>
            </div>
          ) : (
            <div className="space-y-4">
              <Field label="Nama" htmlFor="login-name"><Input id="login-name" value={login.name} onChange={(e) => setLogin({ ...login, name: e.target.value })} className="h-9 bg-card" /></Field>
              <Field label="Email kerja" htmlFor="login-email"><Input id="login-email" type="email" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} className="h-9 bg-card" /></Field>
              <p className="text-xs text-muted-foreground">Kursi: {active} dari {seats} terpakai.</p>
              {loginTried && loginProblem && <p className="text-sm text-destructive">{loginProblem}</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setLoginOpen(false)}>{loginLink ? 'Tutup' : 'Batal'}</Button>
            {!loginLink && (
              <Button onClick={() => { setLoginTried(true); if (loginProblem) return; fakeAdminSave('Akun akan dibuat.'); setLoginLink(`https://aequitas.andresholivin.tech/invitation?token=${id}-a91e-demo`); }}>Buat akun dan tautan</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
