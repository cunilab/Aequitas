'use client';

import { useState } from 'react';
import { Crown, Eye, KeyRound, LogIn, LogOut, ShieldOff, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { fakeAdminSave } from '@/components/admin-shell';
import { areaLabel, GrantAnnouncer, grantScope, SeatCount, SubscriptionPill } from '@/components/account-views';
import { Choice } from '@/components/choice';
import { ConfirmAction } from '@/components/confirm';
import { Facts, Field, Notice, PageHeader, Panel, Pill, Segmented } from '@/components/kit';
import { SubscriptionTerms } from './subscription-terms';
import { customerById, DEMO_NOW, partyById, SUBSCRIPTION_LABEL, SUPPORT_AREAS, type Subscription } from '@/lib/demo-data';
import {
  appendPlatform,
  appendTrail,
  areaRecords,
  demoGrant,
  getStore,
  operatorName,
  plusHours,
  requestAccess,
  seatFree,
  seatsUsed,
  setGrantStatus,
  setSubscription,
  tenantLogins,
  update,
  useGrant,
  useStore,
  type AreaRecord,
} from '@/lib/demo-store';
import { date, dateTime, num } from '@/lib/format';

const TRANSITIONS: Record<Subscription, { to: Subscription; label: string; note: string }[]> = {
  active: [
    { to: 'past_due', label: 'Tandai lewat jatuh tempo', note: 'Masa tenggang 7 hari dimulai; pemilik melihat peringatan bertanggal, pekerjaan dan akses dukungan tetap berjalan.' },
    { to: 'suspended', label: 'Tangguhkan', note: 'Seketika: hanya pemilik dan Auditor yang bisa masuk, buku hanya bisa dibaca, akses dukungan berakhir.' },
    { to: 'ended', label: 'Catat pembatalan', note: 'Layanan berakhir pada tanggal berlaku. Sampai saat itu pembatalan tampil terjadwal. Pemilik mendapat portal ekspor selama masa retensi.' },
  ],
  past_due: [
    { to: 'active', label: 'Catat pelunasan', note: 'Status kembali Aktif dan peringatan hilang.' },
    { to: 'suspended', label: 'Tangguhkan', note: 'Hanya pemilik dan Auditor yang bisa masuk, buku hanya bisa dibaca, akses dukungan berakhir.' },
    { to: 'ended', label: 'Catat pembatalan', note: 'Layanan berakhir pada tanggal berlaku; sampai saat itu pembatalan tampil terjadwal.' },
  ],
  suspended: [
    { to: 'active', label: 'Aktifkan kembali', note: 'Hanya setelah pembayaran atau penyebab penangguhan diverifikasi. Akses dukungan perlu izin baru.' },
    { to: 'ended', label: 'Catat pembatalan', note: 'Layanan berakhir pada tanggal berlaku; sampai saat itu pembatalan tampil terjadwal.' },
  ],
  ended: [{ to: 'active', label: 'Kontrak ulang', note: 'Perusahaan yang masih disimpan aktif lagi dengan ID, riwayat dan kontrak lamanya.' }],
};

const TODAY = DEMO_NOW.slice(0, 10);
const mask = (npwp: string) => (/\d/.test(npwp) ? `${npwp.slice(0, 4)} •••• •••• ${npwp.slice(-4)}` : npwp);

/** Records the active grant allows: the granted area, narrowed to the granted record IDs if any. */
function grantedRows(id: string) {
  const g = getStore().grant[id];
  const all = areaRecords(id, g.area);
  return g.records.length ? all.filter((r) => g.records.includes(r.id)) : all;
}

const CLOSED: Record<string, string> = {
  revoked: 'Akses dicabut oleh pemilik bisnis. Sesi dukungan ditutup.',
  expired: 'Waktu akses habis. Sesi dukungan ditutup.',
  none: 'Tidak ada izin aktif. Sesi dukungan ditutup.',
  pending: 'Tidak ada izin aktif. Sesi dukungan ditutup.',
};

/**
 * Read-only, masked view of the granted records inside the separate support session.
 * Rows come only from the grant's tenant, area and record IDs, and the entitlement is checked again on
 * every render, so revocation, expiry or suspension closes the view at once.
 */
function SupportSession({ id, customer, rows, onLeave }: { id: string; customer: string; rows: AreaRecord[]; onLeave: () => void }) {
  const { grant, clock, until, entitled } = useGrant(id);
  const open = entitled && grant.status === 'active';
  return (
    <>
      <GrantAnnouncer status={grant.status} />
      {open ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-accent px-4 py-3 text-sm text-accent-foreground">
          <p className="flex items-start gap-2">
            <Eye className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span><span className="font-medium">Akses dukungan aktif.</span> {operatorName(grant.operator)}, {grantScope(grant)}, baca saja, sampai <span className="num">{until && dateTime(until)}</span> (sisa <span className="num">{clock}</span>).</span>
          </p>
          <Button variant="outline" className="h-8 bg-card" onClick={onLeave}><LogOut aria-hidden /> Keluar sesi dukungan</Button>
        </div>
      ) : (
        <Notice tone="danger" icon={ShieldOff} className="mb-6">
          <span className="font-medium">{entitled ? CLOSED[grant.status] : 'Langganan pelanggan tidak aktif. Sesi dukungan ditutup.'}</span> Data tidak lagi ditampilkan.{' '}
          <button type="button" onClick={onLeave} className="font-medium underline underline-offset-2">Kembali ke pelanggan</button>
        </Notice>
      )}
      <PageHeader title={`${areaLabel(grant.area)} ${customer}`} description="Tampilan dukungan: hanya baca, NPWP dan nomor rekening disamarkan. Tidak ada unduhan, ekspor, lampiran atau penulisan. Tanda terima tampilan ini, dengan ID dan versi setiap catatan, sudah dicatat di jejak audit pelanggan sebelum data ditampilkan." />
      {!open ? null : rows.length === 0 ? (
        <div className="rounded-lg border bg-card px-5 py-10 text-center text-sm text-muted-foreground">Pelanggan ini belum punya catatan di {areaLabel(grant.area)} yang tercakup izin ini. Tidak ada data yang ditampilkan.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table className="min-w-[720px]">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Catatan</TableHead>
                <TableHead>Tanggal</TableHead>
                <TableHead>Uraian</TableHead>
                <TableHead>NPWP pihak</TableHead>
                <TableHead className="pr-5 text-right">Jumlah (Rp)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const p = partyById(r.partyId);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="num pl-5 font-medium">{r.id} <span className="font-normal text-muted-foreground">v{r.version}</span></TableCell>
                    <TableCell className="num whitespace-nowrap">{date(r.date)}</TableCell>
                    <TableCell className="whitespace-normal">{r.label}<span className="block text-xs text-muted-foreground">{p?.name ?? 'Tanpa pihak'}</span></TableCell>
                    <TableCell className="num text-muted-foreground">{p ? mask(p.npwp) : '—'}</TableCell>
                    <TableCell className="num pr-5 text-right">{num(r.amount)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

export function CustomerDetail({ id }: { id: string }) {
  const c = customerById(id)!;
  const s = useStore();
  const state = s.sub[id];
  const applied = s.seats[id];
  const cancelAt = s.cancelAt[id];
  const { grant, until, entitled } = useGrant(id);
  const [session, setSession] = useState<AreaRecord[] | null>(null);
  const [seats, setSeats] = useState(String(applied));
  const [effective, setEffective] = useState('2027-01-31');
  const [reqOpen, setReqOpen] = useState(false);
  const [req, setReq] = useState<{ area: string | null; reason: string; hours: string }>({ area: 'journal', reason: '', hours: '1' });
  const [reqTried, setReqTried] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [login, setLogin] = useState({ name: '', email: '' });
  const [loginLink, setLoginLink] = useState<string | null>(null);
  const [loginTried, setLoginTried] = useState(false);
  const logins = tenantLogins(s, id);
  const used = seatsUsed(s, id);
  const h = Number(req.hours);
  const reqProblem = !req.area ? 'Pilih satu area.' : req.reason.trim().length < 5 ? 'Tulis alasan dan nomor tiket.' : !Number.isInteger(h) || h < 1 || h > 24 ? 'Durasi 1 sampai 24 jam.' : null;
  const loginProblem = login.name.trim().length < 3 ? 'Isi nama.' : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(login.email) ? 'Masukkan email yang valid.' : logins.some((l) => l.email.toLowerCase() === login.email.trim().toLowerCase()) ? 'Email ini sudah punya akun atau undangan di pelanggan ini.' : null;
  const draft = Number(seats);
  const seatProblem = !/^\d+$/.test(seats.trim()) || draft < 1 ? 'Batas kursi harus bilangan bulat positif.' : draft < used ? `Tidak boleh di bawah ${used} akun aktif.` : null;
  const dateProblem = !/^\d{4}-\d{2}-\d{2}$/.test(effective) || Number.isNaN(new Date(effective).getTime()) ? 'Isi tanggal berlaku yang valid.' : effective < TODAY ? `Tanggal berlaku tidak boleh sebelum hari ini (${date(TODAY)}).` : null;
  const membershipBlocked = state === 'suspended' || state === 'ended' ? { ok: false, reason: `Akun tidak bisa dibuat saat langganan ${SUBSCRIPTION_LABEL[state].toLowerCase()}.` } : { ok: true };

  /** Entitlement and grant are checked, and the receipt written, before any row is shown. */
  const enter = () => {
    const st = getStore();
    const g = st.grant[id];
    if (!(st.sub[id] === 'active' || st.sub[id] === 'past_due') || g.status !== 'active' || !g.endsAt || Date.now() >= g.endsAt) {
      fakeAdminSave('Sesi dukungan ditolak: tidak ada izin aktif.');
      return;
    }
    const rows = grantedRows(id);
    const list = rows.map((r) => `${r.id} v${r.version}`).join(', ');
    appendTrail(id, { actor: 'operator', action: 'ACCESS', target: `Tanda terima tampilan: ${areaLabel(g.area)}`, summary: `${operatorName(g.operator)} melihat daftar ${grantScope(g)}: ${rows.length ? `${rows.length} catatan (${list})` : 'tidak ada catatan'}; NPWP dan nomor rekening disamarkan`, platform: true, receipt: true });
    appendPlatform({ operator: operatorName(g.operator), customer: id, kind: 'support', summary: `Masuk sesi dukungan; tanda terima tampilan ${rows.length} catatan ditulis ke jejak audit pelanggan` });
    setSession(rows);
  };

  if (session) return <SupportSession id={id} customer={c.name} rows={session} onLeave={() => { setSession(null); fakeAdminSave('Sesi dukungan ditutup.'); }} />;

  const transition = (to: Subscription, reason: string) => {
    if (to === 'ended' && effective > TODAY) {
      update((x) => ({ cancelAt: { ...x.cancelAt, [id]: effective } }));
      appendTrail(id, { actor: 'operator', action: 'SUBSCRIPTION', target: 'Langganan', summary: `Pembatalan dijadwalkan, berlaku ${date(effective)}; layanan tetap berjalan sampai saat itu`, reason, platform: true });
      appendPlatform({ operator: 'Rizky Hidayat', customer: id, kind: 'subscription', summary: `Pembatalan dijadwalkan, berlaku ${date(effective)}`, reason });
      fakeAdminSave(`Pembatalan terjadwal, berlaku ${date(effective)}.`);
      return;
    }
    setSubscription(id, to, reason);
    appendPlatform({ operator: 'Rizky Hidayat', customer: id, kind: 'subscription', summary: `${SUBSCRIPTION_LABEL[state]} → ${SUBSCRIPTION_LABEL[to]}`, reason });
    fakeAdminSave(`Status menjadi ${SUBSCRIPTION_LABEL[to]}.`);
  };

  return (
    <>
      <PageHeader back={{ href: '/admin', label: 'Pelanggan' }} title={c.name} description={`NPWP ${c.npwp}. Data layanan saja; isi buku hanya terbuka lewat akses dukungan.`} actions={<SubscriptionPill state={state} />} />
      <GrantAnnouncer status={grant.status} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Panel>
            <Facts
              items={[
                { label: 'Pemilik bisnis', value: <>{c.owner.name}<span className="block text-xs text-muted-foreground">{c.owner.email}</span></> },
                { label: 'Pelanggan sejak', value: <span className="num">{date(c.since)}</span> },
                {
                  label: 'Status langganan',
                  value: (
                    <span className="flex flex-col items-start gap-1">
                      <SubscriptionPill state={state} />
                      <span className="text-xs text-muted-foreground">{state === c.state ? c.dueNote : 'Diubah di sesi demo ini'}</span>
                      {cancelAt && <span className="text-xs font-medium text-warning">Pembatalan terjadwal: berlaku {date(cancelAt)}.</span>}
                    </span>
                  ),
                },
              ]}
            />
            {cancelAt && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
                <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">Demo</span>
                <Button variant="outline" className="h-8" onClick={() => { setSubscription(id, 'ended', `Pembatalan berlaku ${date(cancelAt)}`); fakeAdminSave('Tanggal berlaku tiba: status menjadi Berakhir.'); }}>Jadikan tanggal berlaku tiba</Button>
              </div>
            )}
          </Panel>

          <SubscriptionTerms id={id} />

          <Panel
            title="Akun"
            description="Metadata akun saja. Tim Aequitas membuat akun; peran dan status diatur pemilik bisnis."
            action={
              <Button className="h-9" disabled={!membershipBlocked.ok} title={membershipBlocked.reason} onClick={() => { setLogin({ name: '', email: '' }); setLoginLink(null); setLoginTried(false); setLoginOpen(true); }}>
                <UserPlus aria-hidden /> Buat akun
              </Button>
            }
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
                  {logins.map((l) => (
                    <TableRow key={l.id}>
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
              entitled && (
                <div className="flex items-center gap-2">
                  <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">Demo</span>
                  <Segmented
                    label="Kontrol demo: keadaan akses dukungan"
                    value={grant.status === 'revoked' ? 'none' : grant.status}
                    onChange={(v) => demoGrant(id, v)}
                    options={[{ id: 'none', label: 'Tanpa izin' }, { id: 'pending', label: 'Menunggu' }, { id: 'active', label: 'Aktif' }, { id: 'expired', label: 'Kedaluwarsa' }]}
                  />
                </div>
              )
            }
          >
            {!entitled ? (
              <p className="text-sm text-muted-foreground">Akses dukungan tidak tersedia saat langganan {SUBSCRIPTION_LABEL[state].toLowerCase()}: permintaan tidak bisa dibuat, izin yang ada sudah diakhiri dan sesi dukungan tidak bisa dibuka. Setelah diaktifkan kembali, perlu izin baru dari pemilik.</p>
            ) : grant.status === 'pending' ? (
              <div className="space-y-4">
                <Notice>Menunggu persetujuan {c.owner.name}. Permintaan berakhir {dateTime(plusHours(grant.requestedAt, 48))} bila tidak dijawab.</Notice>
                <Facts items={[{ label: 'Area', value: grantScope(grant) }, { label: 'Durasi', value: `${grant.hours} jam` }, { label: 'Alasan', value: grant.reason }]} />
                <ConfirmAction
                  variant="outline"
                  allowed={{ ok: true }}
                  label="Tarik permintaan"
                  title="Tarik permintaan akses?"
                  description="Permintaan berstatus ditarik dan tetap tercatat di audit platform dan jejak audit pelanggan."
                  confirmLabel="Tarik permintaan"
                  needReason
                  onConfirm={(reason) => {
                    setGrantStatus(id, 'none');
                    appendTrail(id, { actor: 'operator', action: 'ACCESS', target: 'Akses dukungan', summary: `${operatorName(grant.operator)} menarik permintaan akses`, reason, platform: true });
                    fakeAdminSave('Permintaan ditarik.');
                  }}
                />
              </div>
            ) : grant.status === 'active' ? (
              <div className="space-y-4">
                <p className="text-sm">Izin aktif: {operatorName(grant.operator)}, {grantScope(grant)}, baca saja, sampai <span className="num font-medium">{until && dateTime(until)}</span>. Pemilik bisa mencabutnya kapan saja.</p>
                <Button className="h-9" onClick={enter}><LogIn aria-hidden /> Masuk sesi dukungan</Button>
                <p className="text-xs text-muted-foreground">Sesi terpisah dari sesi operator. Setiap tampilan menulis tanda terima, dengan ID dan versi catatan, ke jejak audit pelanggan sebelum data ditampilkan.</p>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  {grant.status === 'expired' ? 'Izin terakhir sudah kedaluwarsa. ' : grant.status === 'revoked' ? 'Izin terakhir dicabut oleh pemilik. ' : ''}Tidak ada izin atau permintaan. Pemilik bisnis menerima notifikasi dan bisa menyetujui, mempersempit atau menolak.
                </p>
                <Button className="h-9" onClick={() => { setReqTried(false); setReqOpen(true); }}><KeyRound aria-hidden /> Minta akses dukungan</Button>
              </div>
            )}
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel title="Ubah status langganan" description="Setiap perubahan menyimpan status lama dan baru, pelaku, alasan, waktu berlaku dan waktu dicatat, lalu dicerminkan ke jejak audit pelanggan.">
            <div className="space-y-4">
              {TRANSITIONS[state].map((t) => (
                <div key={t.to} className="space-y-1.5">
                  {t.to === 'ended' && (
                    <Field label="Tanggal berlaku pembatalan" htmlFor="effective-date">
                      <Input id="effective-date" type="date" min={TODAY} value={effective} onChange={(e) => setEffective(e.target.value)} aria-invalid={dateProblem ? true : undefined} aria-describedby="effective-date-note" className="num block h-9 w-44 bg-card" />
                      <p id="effective-date-note" className={dateProblem ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{dateProblem ?? (effective > TODAY ? `Terjadwal: layanan berjalan sampai ${date(effective)}.` : 'Hari ini: layanan berakhir saat dikonfirmasi.')}</p>
                    </Field>
                  )}
                  <ConfirmAction
                    variant={t.to === 'active' ? 'default' : 'outline'}
                    allowed={t.to === 'ended' && dateProblem ? { ok: false, reason: dateProblem } : t.to === 'ended' && cancelAt ? { ok: false, reason: `Sudah terjadwal berlaku ${date(cancelAt)}.` } : { ok: true }}
                    label={t.label}
                    title={t.to === 'ended' && effective > TODAY ? `Jadwalkan pembatalan, berlaku ${date(effective)}?` : `${SUBSCRIPTION_LABEL[state]} → ${SUBSCRIPTION_LABEL[t.to]}?`}
                    description={t.note}
                    confirmLabel={t.label}
                    needReason
                    onConfirm={(reason) => transition(t.to, reason)}
                  />
                  <p className="text-xs text-muted-foreground">{t.note}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Kursi">
            <div className="space-y-4">
              <SeatCount used={used} limit={applied} />
              <p className="text-xs text-muted-foreground">Akun aktif dihitung sebagai kursi, termasuk Auditor untuk sementara. Akun nonaktif membebaskan kursinya. Kapasitas diperiksa saat undangan diterima dan saat akun diaktifkan kembali.</p>
              <Field label="Batas kursi baru" htmlFor="seat-limit">
                <Input id="seat-limit" type="number" min={1} step={1} value={seats} onChange={(e) => setSeats(e.target.value)} aria-invalid={seatProblem ? true : undefined} aria-describedby="seat-limit-note" className="num block h-9 w-28 bg-card" />
                <p id="seat-limit-note" className={seatProblem ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{seatProblem ?? `Berlaku sekarang: ${applied}. Angka baru dipakai setelah disimpan.`}</p>
              </Field>
              <ConfirmAction
                variant="outline"
                allowed={seatProblem ? { ok: false, reason: seatProblem } : draft === applied ? { ok: false, reason: 'Ubah angkanya dulu.' } : { ok: true }}
                label="Simpan batas kursi"
                title={`Ubah batas kursi ${applied} → ${draft}?`}
                description="Perubahan dicatat di audit platform dan dicerminkan ke jejak audit pelanggan."
                confirmLabel="Simpan"
                needReason
                onConfirm={(reason) => {
                  update((x) => ({ seats: { ...x.seats, [id]: draft } }));
                  appendTrail(id, { actor: 'operator', action: 'SUBSCRIPTION', target: 'Kursi', summary: `Batas kursi ${applied} → ${draft}`, reason, platform: true });
                  appendPlatform({ operator: 'Rizky Hidayat', customer: id, kind: 'customer', summary: `Batas kursi ${applied} → ${draft}`, reason });
                  fakeAdminSave(`Batas kursi menjadi ${draft}.`);
                }}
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
            <Field label="Alasan dan nomor tiket" htmlFor="request-reason"><Textarea id="request-reason" rows={3} value={req.reason} onChange={(e) => setReq({ ...req, reason: e.target.value })} aria-describedby={reqTried && reqProblem ? 'request-error' : undefined} className="bg-card" /></Field>
            <Field label="Durasi (jam)" htmlFor="request-hours" hint="Bawaan 1 jam, paling lama 24 jam."><Input id="request-hours" type="number" min={1} max={24} step={1} value={req.hours} onChange={(e) => setReq({ ...req, hours: e.target.value })} className="num block h-9 w-28 bg-card" /></Field>
            {reqTried && reqProblem && <p id="request-error" role="alert" className="text-sm text-destructive">{reqProblem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReqOpen(false)}>Batal</Button>
            <Button
              onClick={() => {
                setReqTried(true);
                if (reqProblem || !entitled) return;
                setReqOpen(false);
                requestAccess(id, { operator: 'rizky', area: req.area!, records: [], reason: req.reason.trim(), hours: h });
                appendTrail(id, { actor: 'operator', action: 'ACCESS', target: 'Akses dukungan', summary: `Rizky Hidayat meminta akses dukungan: ${areaLabel(req.area!)}, ${h} jam`, reason: req.reason.trim(), platform: true });
                appendPlatform({ operator: 'Rizky Hidayat', customer: id, kind: 'support', summary: `Minta akses dukungan: ${areaLabel(req.area!)}, ${h} jam`, reason: req.reason.trim() });
                fakeAdminSave('Permintaan akses dikirim ke pemilik bisnis.');
              }}
            >
              Kirim permintaan
            </Button>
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
              <Field label="Email kerja" htmlFor="login-email"><Input id="login-email" type="email" value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} aria-describedby={loginTried && loginProblem ? 'login-error' : undefined} className="h-9 bg-card" /></Field>
              <p className="text-xs text-muted-foreground">Kursi: {used} dari {applied} terpakai.{!seatFree(s, id) && ' Semua kursi terpakai: tautan tetap bisa dikirim, tetapi undangan baru bisa diterima setelah ada kursi kosong.'}</p>
              {loginTried && loginProblem && <p id="login-error" role="alert" className="text-sm text-destructive">{loginProblem}</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setLoginOpen(false)}>{loginLink ? 'Tutup' : 'Batal'}</Button>
            {!loginLink && (
              <Button
                onClick={() => {
                  setLoginTried(true);
                  if (loginProblem || !membershipBlocked.ok) return;
                  const email = login.email.trim().toLowerCase();
                  const token = `${id}-${email.split('@')[0].replace(/[^a-z0-9]/g, '')}-${String(getStore().invites.length).padStart(4, '0')}`;
                  update((x) => ({ invites: [...x.invites, { token, company: id, name: login.name.trim(), email, roles: ['preparer'], sentAt: DEMO_NOW, expiresAt: plusHours(DEMO_NOW, 7 * 24), status: 'pending' }] }));
                  appendPlatform({ operator: 'Rizky Hidayat', customer: id, kind: 'login', summary: `Akun dibuat untuk ${email}; tautan aktivasi dikirim` });
                  fakeAdminSave('Akun dibuat; tautan aktivasi dikirim.');
                  setLoginLink(`https://aequitas.andresholivin.tech/invitation?token=${token}`);
                }}
              >
                Buat akun dan tautan
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
