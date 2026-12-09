'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Crown, Eye, FileDown, KeyRound, ShieldCheck, UserRoundCog } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { areaLabel, grantScope, SeatCount, SubscriptionPill } from '@/components/account-views';
import { Choice } from '@/components/choice';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { Facts, GuardedButton, Notice, PageHeader, Panel, Segmented } from '@/components/kit';
import { actorById, companies, operators, SUPPORT_AREAS } from '@/lib/demo-data';
import {
  acceptTransfer,
  appendTrail,
  areaRecords,
  demoGrant,
  demoIso,
  grantNow,
  operatorName,
  plusHours,
  seatsUsed,
  setGrantStatus,
  update,
  useGrant,
  useStore,
  type Grant,
  type GrantForm,
} from '@/lib/demo-store';
import { date, dateTime } from '@/lib/format';

const SUB_NOTE = {
  active: 'Dibayar sampai 31 Des 2026. Tagihan berikutnya jatuh tempo 1 Jan 2027.',
  past_due: 'Jatuh tempo 28 Des 2026. Masa tenggang 7 hari sampai 4 Jan 2027; pekerjaan tetap normal sampai saat itu.',
  suspended: 'Buku hanya bisa dibaca. Hanya pemilik bisnis dan Auditor yang dapat masuk; pemilik dapat membuat ekspor lengkap.',
  ended: 'Tidak ada yang bisa memposting. Pemilik bisnis memakai portal ekspor selama masa retensi.',
};

const LIMITS = 'Baca saja, satu area. NPWP dan nomor rekening disamarkan. Tanpa unduhan, ekspor, lampiran, administrasi pengguna, tagihan atau penulisan.';

/**
 * "Beri akses dukungan" (proactive: operator, one area, optional records, reason, 1 to 24 hours) or
 * "Persempit" a request: same operator and area, records a subset, hours at most as requested. Then MFA.
 */
function GrantDialog({ open, onOpenChange, request, companyId, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; request?: Grant; companyId: string; onDone: (g: GrantForm) => void }) {
  const [step, setStep] = useState<'form' | 'mfa'>('form');
  const [operator, setOperator] = useState<string | null>(request?.operator ?? null);
  const [area, setArea] = useState<string | null>(request?.area ?? null);
  const [records, setRecords] = useState<string[]>(request?.records ?? []);
  const [reason, setReason] = useState(request?.reason ?? '');
  const [hours, setHours] = useState(String(request?.hours ?? 1));
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const maxHours = request?.hours ?? 24;
  const h = Number(hours);
  const all = area ? areaRecords(companyId, area) : [];
  const choices = request?.records.length ? all.filter((r) => request.records.includes(r.id)) : all;
  const problem = !operator
    ? { field: 'operator', text: 'Pilih anggota tim Aequitas.' }
    : !area
      ? { field: 'area', text: 'Pilih satu area.' }
      : !Number.isInteger(h) || h < 1 || h > maxHours
        ? { field: 'hours', text: request ? `Durasi 1 sampai ${maxHours} jam, tidak lebih dari yang diminta.` : 'Durasi 1 sampai 24 jam.' }
        : reason.trim().length < 5
          ? { field: 'reason', text: 'Tulis alasan minimal 5 karakter.' }
          : null;
  const err = (field: string) => (tried && problem?.field === field ? { 'aria-invalid': true as const, 'aria-describedby': 'grant-error' } : {});
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setStep('form'); setTried(false); setCode(''); } };
  const form = { operator: operator!, area: area!, records, reason: reason.trim(), hours: h };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{request ? 'Persempit permintaan akses' : 'Beri akses dukungan'}</DialogTitle>
          <DialogDescription>
            {step === 'mfa'
              ? 'Konfirmasi dengan kode autentikator untuk memberi izin.'
              : request
                ? 'Anda hanya bisa mempersempit: anggota tim dan area tetap, catatan dan durasi tidak boleh melebihi permintaan.'
                : 'Akses berakhir otomatis pada waktunya dan bisa Anda cabut kapan saja. Setiap tampilan dicatat di jejak audit sebelum data ditampilkan.'}
          </DialogDescription>
        </DialogHeader>
        {step === 'form' ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="grant-operator" className="text-sm font-medium">Anggota tim Aequitas</label>
              <Choice id="grant-operator" value={operator} onChange={setOperator} options={operators.map((o) => ({ value: o.id, label: o.name, disabled: !!request && o.id !== request.operator }))} {...err('operator')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="grant-area" className="text-sm font-medium">Area (satu saja)</label>
              <Choice id="grant-area" value={area} onChange={(v) => { setArea(v); setRecords([]); }} options={SUPPORT_AREAS.map((a) => ({ ...a, disabled: !!request && a.value !== request.area }))} {...err('area')} />
            </div>
            {area && (
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Catatan tertentu (opsional)</legend>
                <p className="text-xs text-muted-foreground">{records.length ? `${records.length} catatan dipilih; hanya catatan ini yang bisa dibuka.` : `Tidak ada yang dipilih: ${request?.records.length ? 'catatan dalam permintaan' : `seluruh ${areaLabel(area)}`}.`}</p>
                {choices.length ? (
                  <div className="max-h-40 space-y-2 overflow-y-auto rounded-md border bg-card p-2.5">
                    {choices.map((r) => (
                      <label key={r.id} htmlFor={`grant-rec-${r.id}`} className="flex items-start gap-2.5 text-sm">
                        <Checkbox id={`grant-rec-${r.id}`} checked={records.includes(r.id)} onCheckedChange={(c) => setRecords(c ? [...records, r.id] : records.filter((x) => x !== r.id))} className="mt-0.5" />
                        <span><span className="num font-medium">{r.id}</span> <span className="text-muted-foreground">{r.label}</span></span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Belum ada catatan di area ini.</p>
                )}
              </fieldset>
            )}
            <div className="space-y-1.5">
              <label htmlFor="grant-hours" className="text-sm font-medium">Durasi (jam)</label>
              <Input id="grant-hours" type="number" min={1} max={maxHours} step={1} value={hours} onChange={(e) => setHours(e.target.value)} className="num block h-9 w-28 bg-card" {...err('hours')} />
              <p className="text-xs text-muted-foreground">{request ? `Paling lama ${maxHours} jam, sesuai permintaan.` : 'Bawaan 1 jam, paling lama 24 jam. Tidak bisa diperpanjang tanpa izin baru.'}</p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="grant-reason" className="text-sm font-medium">Alasan (dicatat di jejak audit)</label>
              {request ? (
                <p id="grant-reason" className="rounded-md border bg-background px-3 py-2 text-sm">{request.reason}</p>
              ) : (
                <Textarea id="grant-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: minta bantuan memeriksa selisih kas" className="bg-card" {...err('reason')} />
              )}
            </div>
            <Notice tone="info" icon={Eye}>{LIMITS}</Notice>
            {tried && problem && <p id="grant-error" className="text-sm text-destructive">{problem.text}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm">
              {operatorName(operator!)} dapat membaca <span className="font-medium">{grantScope(form)}</span> selama <span className="num font-medium">{h} jam</span>.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="grant-code" className="text-sm font-medium">Kode autentikator (6 digit)</label>
              <Input id="grant-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={tried && code.length !== 6 ? true : undefined} aria-describedby={tried && code.length !== 6 ? 'grant-code-error' : undefined} className="num block h-9 w-40 bg-card tracking-[0.3em]" />
              {tried && code.length !== 6 && <p id="grant-code-error" className="text-xs text-destructive">Masukkan 6 digit dari aplikasi autentikator.</p>}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => (step === 'mfa' ? (setStep('form'), setTried(false)) : close(false))}>{step === 'mfa' ? 'Kembali' : 'Batal'}</Button>
          {step === 'form' ? (
            <Button
              onClick={() => {
                setTried(true);
                if (problem) return document.getElementById(`grant-${problem.field}`)?.focus();
                setTried(false);
                setStep('mfa');
              }}
            >
              Lanjut ke konfirmasi MFA
            </Button>
          ) : (
            <Button onClick={() => { setTried(true); if (code.length !== 6) return document.getElementById('grant-code')?.focus(); close(false); onDone(form); }}>
              <ShieldCheck aria-hidden /> Beri akses
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SupportPanel() {
  const { company, isOwner, actorId, fakeSave, opAllowed } = useDemo();
  const { grant, clock, until, entitled } = useGrant(company.id);
  const trail = useStore().trail[company.id] ?? [];
  const receipts = trail.filter((e) => e.receipt).reverse();
  const [grantOpen, setGrantOpen] = useState(false);
  const [narrowing, setNarrowing] = useState(false);
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: 'Hanya pemilik bisnis yang dapat memberi, menjawab atau mencabut akses dukungan.' };
  const restricted = opAllowed('support');
  const grantAllowed = !ownerOnly.ok ? ownerOnly : !restricted.ok ? restricted : { ok: true };
  const shown = grant.status === 'revoked' ? 'none' : grant.status;
  const log = (summary: string, reason?: string) => appendTrail(company.id, { actor: actorId, role: 'manager', action: 'ACCESS', target: 'Akses dukungan', summary, reason });
  const give = (g: GrantForm, how: string) => {
    grantNow(company.id, g);
    log(`${how} dengan MFA: ${operatorName(g.operator)}, ${grantScope(g)}, baca saja, ${g.hours} jam`, g.reason);
    fakeSave(undefined, `Akses ${grantScope(g)} selama ${g.hours} jam diberikan.`);
  };

  return (
    <Panel
      title="Akses dukungan"
      description="Tim Aequitas hanya bisa membaca buku Anda dengan izin pemilik bisnis: satu area, baca saja, dengan batas waktu."
      action={
        entitled && (
          <div className="flex items-center gap-2">
            <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">Demo</span>
            <Segmented
              label="Kontrol demo: keadaan akses dukungan"
              value={shown}
              onChange={(v) => demoGrant(company.id, v)}
              options={[{ id: 'none', label: 'Tanpa permintaan' }, { id: 'pending', label: 'Menunggu' }, { id: 'active', label: 'Aktif' }, { id: 'expired', label: 'Kedaluwarsa' }]}
            />
          </div>
        )
      }
    >
      {!entitled && (
        <p className="text-sm text-muted-foreground">Akses dukungan tidak tersedia saat langganan ditangguhkan atau berakhir. Permintaan dan izin yang ada sudah diakhiri; setelah diaktifkan kembali, tim Aequitas perlu izin baru.</p>
      )}

      {entitled && shown === 'none' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {grant.status === 'revoked' ? 'Akses terakhir sudah dicabut dan sesi dukungan ditutup. ' : ''}Tidak ada permintaan atau akses aktif. Tanpa izin Anda, tim Aequitas hanya melihat data layanan (nama perusahaan, langganan dan daftar akun), bukan isi buku.
          </p>
          <GuardedButton allowed={grantAllowed} onClick={() => { setNarrowing(false); setGrantOpen(true); }}><KeyRound /> Beri akses dukungan</GuardedButton>
        </div>
      )}

      {entitled && shown === 'pending' && (
        <div className="space-y-4">
          <Notice icon={Eye}>
            <span className="font-medium">{operatorName(grant.operator)} meminta akses dukungan.</span> Tanpa jawaban, permintaan berakhir {dateTime(plusHours(grant.requestedAt, 48))} (48 jam).
          </Notice>
          <Facts
            items={[
              { label: 'Area', value: grantScope(grant) },
              { label: 'Durasi', value: `${grant.hours} jam sejak disetujui` },
              { label: 'Diminta', value: <span className="num">{dateTime(grant.requestedAt)}</span> },
              { label: 'Alasan', value: grant.reason },
              { label: 'Yang boleh dilakukan', value: LIMITS },
            ]}
          />
          <div className="flex flex-wrap items-start gap-2">
            <ConfirmAction
              allowed={grantAllowed}
              label="Setujui"
              title="Setujui akses dukungan?"
              description={`${operatorName(grant.operator)} dapat membaca ${grantScope(grant)} selama ${grant.hours} jam. ${LIMITS}`}
              confirmLabel="Setujui akses"
              stepUp
              onConfirm={() => give(grant, 'Disetujui')}
            />
            <GuardedButton variant="outline" allowed={grantAllowed} onClick={() => { setNarrowing(true); setGrantOpen(true); }}>Persempit</GuardedButton>
            <ConfirmAction
              variant="outline"
              allowed={grantAllowed}
              label="Tolak"
              title="Tolak permintaan akses?"
              description="Tim Aequitas mendapat pemberitahuan. Permintaan dan penolakannya tercatat di jejak audit."
              confirmLabel="Tolak permintaan"
              needReason
              onConfirm={(reason) => { setGrantStatus(company.id, 'none'); log(`Permintaan ${operatorName(grant.operator)} ditolak`, reason); fakeSave(undefined, 'Permintaan ditolak.'); }}
            />
          </div>
        </div>
      )}

      {entitled && shown === 'active' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-md border border-primary/20 bg-accent px-4 py-3 text-sm text-accent-foreground">
            <div>
              <p className="font-medium">Akses dukungan aktif</p>
              <p>{operatorName(grant.operator)} membaca {grantScope(grant)} sampai <span className="num">{until && dateTime(until)}</span>.</p>
              <p className="mt-1 text-xs">Alasan: {grant.reason}</p>
            </div>
            <p className="num text-2xl font-semibold tracking-tight"><span className="sr-only">Sisa waktu </span>{clock}</p>
          </div>
          <ConfirmAction
            variant="destructive"
            allowed={ownerOnly}
            label="Cabut akses"
            title="Cabut akses dukungan sekarang?"
            description="Sesi dukungan ditutup dan permintaan berikutnya perlu izin baru. Data yang sudah dilihat tidak bisa ditarik kembali; tanda terimanya tetap di jejak audit."
            confirmLabel="Cabut akses"
            onConfirm={() => { setGrantStatus(company.id, 'revoked'); log(`Akses ${operatorName(grant.operator)} dicabut oleh pemilik; sesi dukungan ditutup`); fakeSave(undefined, 'Akses dukungan dicabut.'); }}
          />
        </div>
      )}

      {entitled && shown === 'expired' && (
        <div className="space-y-4">
          <Notice icon={Eye}>
            <span className="font-medium">Akses dukungan berakhir{until ? ` ${dateTime(until)}` : ''}.</span> Waktu izin {operatorName(grant.operator)} untuk {grantScope(grant)} habis dan sesi dukungan ditutup. Tim Aequitas perlu izin baru untuk membaca lagi.
          </Notice>
          <GuardedButton allowed={grantAllowed} onClick={() => { setNarrowing(false); setGrantOpen(true); }}><KeyRound /> Beri akses dukungan</GuardedButton>
        </div>
      )}

      {(shown === 'active' || shown === 'expired' || receipts.length > 0) && (
        <div className="mt-5">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">Tanda terima tampilan</h3>
            <Link href="/audit" className="text-sm text-primary hover:underline">Lihat di Jejak Audit</Link>
          </div>
          {receipts.length ? (
            <ul className="divide-y rounded-md border text-sm">
              {receipts.map((r) => (
                <li key={r.seq} className="flex flex-wrap justify-between gap-x-4 px-3 py-2">
                  <span className="min-w-0">{r.target}<span className="block text-xs break-words text-muted-foreground">{r.summary}</span></span>
                  <span className="num text-xs text-muted-foreground">{dateTime(r.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-md border px-3 py-3 text-sm text-muted-foreground">Belum ada tampilan. Tanda terima ditulis setiap kali tim Aequitas membuka daftar atau catatan, sebelum datanya ditampilkan.</p>
          )}
        </div>
      )}

      <GrantDialog
        key={`${narrowing}-${grantOpen}`}
        open={grantOpen}
        onOpenChange={setGrantOpen}
        request={narrowing ? grant : undefined}
        companyId={company.id}
        onDone={(g) => give(g, narrowing ? 'Disetujui setelah dipersempit' : 'Diberikan tanpa permintaan')}
      />
    </Panel>
  );
}

function TransferPanel() {
  const { company, isOwner, actorId, fakeSave, opAllowed } = useDemo();
  const s = useStore();
  const t = s.transfer[company.id];
  const [successor, setSuccessor] = useState<string | null>(null);
  const [deactivateMe, setDeactivateMe] = useState(true);
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: 'Hanya pemilik bisnis yang dapat melakukan ini.' };
  const restricted = opAllowed('transfer');
  const allowed = !ownerOnly.ok ? ownerOnly : !restricted.ok ? restricted : { ok: true };
  const candidates = (company.hasData ? s.members : []).filter((m) => m.active && m.actor !== company.owner && !m.roles.includes('auditor'));

  return (
    <Panel title="Alihkan kepemilikan">
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">Pemilik memulai dengan MFA, lalu penerus menerima dengan MFA. Penerus menjadi Admin, semua akses dukungan dicabut.</p>
        {t ? (
          <>
            <Notice icon={UserRoundCog}>
              <span className="font-medium">Menunggu {actorById(t.to).name} menerima.</span> Dimulai {dateTime(t.at)}. Sampai diterima, {actorById(t.from).name} tetap pemilik bisnis. {t.deactivate ? 'Keanggotaan pemilik lama dinonaktifkan setelah alih selesai.' : 'Pemilik lama tetap Admin.'}
            </Notice>
            {actorId === t.to ? (
              <ConfirmAction
                allowed={restricted}
                label={<><Crown /> Terima kepemilikan</>}
                title={`Terima kepemilikan ${company.name}?`}
                description={`Anda menjadi pemilik bisnis dan Admin. ${actorById(t.from).name} ${t.deactivate ? 'dinonaktifkan' : 'tetap Admin'}. Semua akses dukungan dicabut.`}
                confirmLabel="Terima kepemilikan"
                stepUp
                onConfirm={() => { acceptTransfer(company.id); fakeSave(undefined, 'Kepemilikan diterima. Anda sekarang pemilik bisnis.'); }}
              />
            ) : (
              <p className="text-xs text-muted-foreground">Hanya {actorById(t.to).name} yang bisa menerima, dari akunnya sendiri. Demo: ganti peran ke {actorById(t.to).name} untuk mencoba.</p>
            )}
            {isOwner && (
              <ConfirmAction
                variant="outline"
                allowed={{ ok: true }}
                label="Batalkan alih"
                title="Batalkan alih kepemilikan?"
                description="Permintaan ke penerus dibatalkan dan tetap tercatat di jejak audit."
                confirmLabel="Batalkan alih"
                needReason
                onConfirm={(reason) => {
                  update((x) => ({ transfer: { ...x.transfer, [company.id]: undefined } }));
                  appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: 'Pemilik bisnis', summary: `Alih kepemilikan ke ${actorById(t.to).name} dibatalkan`, reason });
                }}
              />
            )}
          </>
        ) : (
          <>
            {candidates.length ? (
              <div className="space-y-1.5">
                <label htmlFor="successor" className="font-medium">Penerus</label>
                <Choice id="successor" value={successor} onChange={setSuccessor} placeholder="Pilih anggota aktif" options={candidates.map((m) => ({ value: m.actor, label: actorById(m.actor).name }))} />
              </div>
            ) : (
              <p className="text-muted-foreground">Belum ada anggota aktif lain yang bisa menjadi penerus.</p>
            )}
            <label htmlFor="deactivate-me" className="flex items-start gap-2.5">
              <Checkbox id="deactivate-me" checked={deactivateMe} onCheckedChange={(v) => setDeactivateMe(!!v)} className="mt-0.5" />
              <span>Nonaktifkan keanggotaan saya setelah alih selesai</span>
            </label>
            <ConfirmAction
              variant="outline"
              allowed={!allowed.ok ? allowed : !successor ? { ok: false, reason: 'Pilih penerus dulu.' } : { ok: true }}
              label={<><UserRoundCog /> Alihkan kepemilikan</>}
              title="Mulai alih kepemilikan?"
              description={`${successor ? actorById(successor).name : 'Penerus'} harus menerima dengan MFA. Sampai diterima, Anda tetap pemilik. ${deactivateMe ? 'Keanggotaan Anda dinonaktifkan setelah alih selesai.' : 'Keanggotaan Anda tetap aktif sebagai Admin.'}`}
              confirmLabel="Kirim ke penerus"
              needReason
              stepUp
              onConfirm={(reason) => {
                update((x) => ({ transfer: { ...x.transfer, [company.id]: { from: company.owner, to: successor!, deactivate: deactivateMe, reason, at: demoIso() } } }));
                appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: 'Pemilik bisnis', summary: `Alih kepemilikan dimulai dengan MFA; menunggu ${actorById(successor!).name} menerima`, reason });
                fakeSave(undefined, 'Permintaan alih kepemilikan dikirim ke penerus.');
              }}
            />
          </>
        )}
        <Notice tone="info">Alih kepemilikan hanya dengan persetujuan pemilik saat ini. Pemulihan oleh tim Aequitas bila pemilik tidak bisa dihubungi belum didukung; sengketa ditangani di luar aplikasi.</Notice>
      </div>
    </Panel>
  );
}

export function CompanyDetail({ id }: { id: string }) {
  const { company, setCompanyId, subscription, isOwner, actorId, fakeSave, opAllowed } = useDemo();
  const s = useStore();
  const c = companies.find((x) => x.id === id)!;
  const cancelAt = s.cancelAt[c.id];
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: 'Hanya pemilik bisnis yang dapat melakukan ini.' };
  const exportAllowed = !ownerOnly.ok ? ownerOnly : opAllowed('export');

  if (c.id !== company.id)
    return (
      <>
        <PageHeader back={{ href: '/companies', label: 'Perusahaan' }} title={c.name} description={`NPWP ${c.npwp}`} actions={<SubscriptionPill state={s.sub[c.id]} />} />
        <Panel>
          <p className="mb-4 text-sm text-muted-foreground">Anda sedang membuka {company.name}. Beralih ke perusahaan ini untuk melihat langganan, akses dukungan dan kepemilikannya.</p>
          <Button className="h-9" onClick={() => setCompanyId(c.id)}>Beralih ke {c.name}</Button>
        </Panel>
      </>
    );

  return (
    <>
      <PageHeader back={{ href: '/companies', label: 'Perusahaan' }} title={c.name} description={`NPWP ${c.npwp}`} actions={<SubscriptionPill state={subscription} />} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Panel title="Langganan dan kepemilikan" description="Status langganan diubah oleh tim Aequitas; setiap perubahan tercatat di jejak audit perusahaan ini.">
            <Facts
              items={[
                {
                  label: 'Status langganan',
                  value: (
                    <span className="flex flex-col items-start gap-1">
                      <SubscriptionPill state={subscription} />
                      <span className="text-xs text-muted-foreground">{SUB_NOTE[subscription]}</span>
                      {cancelAt && <span className="text-xs font-medium text-warning">Pembatalan terjadwal: berlaku {date(cancelAt)}.</span>}
                    </span>
                  ),
                },
                { label: 'Pemilik bisnis', value: <span className="flex items-center gap-1.5"><Crown className="size-3.5 text-primary" aria-hidden />{actorById(company.owner).name}</span> },
                { label: 'Akun aktif', value: <SeatCount used={seatsUsed(s, c.id)} limit={company.seats} /> },
              ]}
            />
            <p className="mt-4 text-xs text-muted-foreground">Kursi dihitung dari akun aktif, termasuk Auditor. Akun yang dinonaktifkan membebaskan kursinya. Harga segera hadir.</p>
          </Panel>
          <SupportPanel />
        </div>

        <aside className="space-y-6">
          <TransferPanel />

          <Panel title="Ekspor lengkap">
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">Seluruh buku pada satu titik waktu: laporan dan CSV, catatan berversi, tanda terima audit, dokumen asli dan manifest checksum. Tanpa rahasia autentikasi.</p>
              <ConfirmAction
                variant="outline"
                allowed={exportAllowed}
                label={<><FileDown /> Ekspor lengkap</>}
                title="Buat ekspor lengkap?"
                description="Pembuatan dan pengunduhan dicatat di jejak audit dan pemilik mendapat notifikasi. Tautan unduh berlaku 24 jam."
                confirmLabel="Buat ekspor"
                stepUp
                onConfirm={() => {
                  appendTrail(company.id, { actor: actorId, role: 'manager', action: 'EXPORT', target: 'Ekspor lengkap', summary: 'Ekspor lengkap dibuat dengan MFA; tautan unduh berlaku 24 jam' });
                  fakeSave(undefined, 'Ekspor lengkap akan dibuat (simulasi). Tautan unduh berlaku 24 jam.');
                }}
              />
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
