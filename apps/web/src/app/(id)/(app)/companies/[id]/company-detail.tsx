'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Crown, Eye, FileDown, KeyRound, ShieldCheck, UserRoundCog } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { areaLabel, GRANT_EXPIRES, SeatCount, seatsUsed, SubscriptionPill, useCountdown } from '@/components/account-views';
import { Choice } from '@/components/choice';
import { ConfirmAction } from '@/components/confirm';
import { useDemo } from '@/components/demo-context';
import { Facts, GuardedButton, Notice, PageHeader, Panel, Segmented } from '@/components/kit';
import { actorById, companies, members, operators, SUPPORT_AREAS, supportReceipts, supportRequest } from '@/lib/demo-data';
import { dateTime } from '@/lib/format';

const SUB_NOTE = {
  active: 'Dibayar sampai 31 Des 2026. Tagihan berikutnya jatuh tempo 1 Jan 2027.',
  past_due: 'Jatuh tempo 28 Des 2026. Masa tenggang 7 hari sampai 4 Jan 2027; pekerjaan tetap normal sampai saat itu.',
  suspended: 'Buku hanya bisa dibaca. Hanya pemilik bisnis dan Auditor yang dapat masuk; pemilik dapat membuat ekspor lengkap.',
  ended: 'Tidak ada yang bisa memposting. Pemilik bisnis memakai portal ekspor selama masa retensi.',
};

const LIMITS = 'Baca saja, satu area. NPWP dan nomor rekening disamarkan. Tanpa unduhan, ekspor, lampiran, administrasi pengguna, tagihan atau penulisan.';

/** "Beri akses dukungan" / narrow a request: one operator, one area, 1 to 24 hours, then an MFA step. */
function GrantDialog({ open, onOpenChange, narrowing, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; narrowing: boolean; onDone: (msg: string) => void }) {
  const [step, setStep] = useState<'form' | 'mfa'>('form');
  const [operator, setOperator] = useState<string | null>(narrowing ? 'rizky' : null);
  const [area, setArea] = useState<string | null>(supportRequest.area);
  const [hours, setHours] = useState('1');
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const h = Number(hours);
  const problem = !operator ? 'Pilih anggota tim Aequitas.' : !area ? 'Pilih satu area.' : !Number.isInteger(h) || h < 1 || h > 24 ? 'Durasi 1 sampai 24 jam.' : null;
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setStep('form'); setTried(false); setCode(''); } };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{narrowing ? 'Persempit permintaan akses' : 'Beri akses dukungan'}</DialogTitle>
          <DialogDescription>
            {step === 'form' ? 'Akses berakhir otomatis pada waktunya dan bisa Anda cabut kapan saja. Setiap tampilan dicatat di jejak audit sebelum data ditampilkan.' : 'Konfirmasi dengan kode autentikator untuk memberi izin.'}
          </DialogDescription>
        </DialogHeader>
        {step === 'form' ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="grant-operator" className="text-sm font-medium">Anggota tim Aequitas</label>
              <Choice id="grant-operator" value={operator} onChange={setOperator} options={operators.map((o) => ({ value: o.id, label: o.name, disabled: narrowing && o.id !== 'rizky' }))} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="grant-area" className="text-sm font-medium">Area (satu saja)</label>
              <Choice id="grant-area" value={area} onChange={setArea} options={SUPPORT_AREAS} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="grant-hours" className="text-sm font-medium">Durasi (jam)</label>
              <Input id="grant-hours" type="number" min={1} max={24} value={hours} onChange={(e) => setHours(e.target.value)} className="num block h-9 w-28 bg-card" />
              <p className="text-xs text-muted-foreground">Bawaan 1 jam, paling lama 24 jam. Tidak bisa diperpanjang tanpa izin baru.</p>
            </div>
            <Notice tone="info" icon={Eye}>{LIMITS}</Notice>
            {tried && problem && <p className="text-sm text-destructive">{problem}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm">
              {operators.find((o) => o.id === operator)?.name} dapat membaca <span className="font-medium">{areaLabel(area!)}</span> selama <span className="num font-medium">{h} jam</span>.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="grant-code" className="text-sm font-medium">Kode autentikator (6 digit)</label>
              <Input id="grant-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={tried && code.length !== 6 ? true : undefined} className="num block h-9 w-40 bg-card tracking-[0.3em]" />
              {tried && code.length !== 6 && <p className="text-xs text-destructive">Masukkan 6 digit dari aplikasi autentikator.</p>}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => (step === 'mfa' ? (setStep('form'), setTried(false)) : close(false))}>{step === 'mfa' ? 'Kembali' : 'Batal'}</Button>
          {step === 'form' ? (
            <Button onClick={() => { setTried(true); if (!problem) { setTried(false); setStep('mfa'); } }}>Lanjut ke konfirmasi MFA</Button>
          ) : (
            <Button onClick={() => { setTried(true); if (code.length === 6) { close(false); onDone(`Akses ${areaLabel(area!)} selama ${h} jam akan diberikan.`); } }}>
              <ShieldCheck aria-hidden /> Beri akses
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SupportPanel() {
  const { support, setSupport, isOwner, fakeSave, subscription } = useDemo();
  const [grantOpen, setGrantOpen] = useState(false);
  const [narrowing, setNarrowing] = useState(false);
  const left = useCountdown();
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: 'Hanya pemilik bisnis yang dapat memberi, menjawab atau mencabut akses dukungan.' };
  const grantAllowed = !ownerOnly.ok ? ownerOnly : subscription === 'suspended' || subscription === 'ended' ? { ok: false, reason: 'Akses dukungan berakhir saat langganan ditangguhkan atau berakhir.' } : { ok: true };

  return (
    <Panel
      title="Akses dukungan"
      description="Tim Aequitas hanya bisa membaca buku Anda dengan izin pemilik bisnis: satu area, baca saja, dengan batas waktu."
      action={
        <div className="flex items-center gap-2">
          <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">Demo</span>
          <Segmented
            label="Kontrol demo: keadaan akses dukungan"
            value={support}
            onChange={setSupport}
            options={[{ id: 'none', label: 'Tanpa permintaan' }, { id: 'pending', label: 'Menunggu' }, { id: 'active', label: 'Aktif' }]}
          />
        </div>
      }
    >
      {support === 'none' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Tidak ada permintaan atau akses aktif. Tanpa izin Anda, tim Aequitas hanya melihat data layanan (nama perusahaan, langganan dan daftar akun), bukan isi buku.</p>
          <GuardedButton allowed={grantAllowed} onClick={() => { setNarrowing(false); setGrantOpen(true); }}><KeyRound /> Beri akses dukungan</GuardedButton>
        </div>
      )}

      {support === 'pending' && (
        <div className="space-y-4">
          <Notice icon={Eye}>
            <span className="font-medium">{supportRequest.operator} meminta akses dukungan.</span> Tanpa jawaban, permintaan berakhir {dateTime(supportRequest.expiresAt)} (48 jam).
          </Notice>
          <Facts
            items={[
              { label: 'Area', value: areaLabel(supportRequest.area) },
              { label: 'Durasi', value: `${supportRequest.hours} jam sejak disetujui` },
              { label: 'Diminta', value: <span className="num">{dateTime(supportRequest.requestedAt)}</span> },
              { label: 'Alasan', value: supportRequest.reason },
              { label: 'Yang boleh dilakukan', value: LIMITS },
            ]}
          />
          <div className="flex flex-wrap items-start gap-2">
            <ConfirmAction
              allowed={grantAllowed}
              label="Setujui"
              title="Setujui akses dukungan?"
              description={`${supportRequest.operator} dapat membaca ${areaLabel(supportRequest.area)} selama ${supportRequest.hours} jam. ${LIMITS}`}
              confirmLabel="Setujui akses"
              stepUp
              onConfirm={() => { setSupport('active'); fakeSave(undefined, 'Akses dukungan akan diberikan.'); }}
            />
            <GuardedButton variant="outline" allowed={grantAllowed} onClick={() => { setNarrowing(true); setGrantOpen(true); }}>Persempit</GuardedButton>
            <ConfirmAction
              variant="outline"
              allowed={ownerOnly}
              label="Tolak"
              title="Tolak permintaan akses?"
              description="Tim Aequitas mendapat pemberitahuan. Permintaan dan penolakannya tercatat di jejak audit."
              confirmLabel="Tolak permintaan"
              needReason
              onConfirm={() => { setSupport('none'); fakeSave(undefined, 'Permintaan akan ditolak.'); }}
            />
          </div>
        </div>
      )}

      {support === 'active' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-md border border-primary/20 bg-accent px-4 py-3 text-sm text-accent-foreground">
            <div>
              <p className="font-medium">Akses dukungan aktif</p>
              <p>{supportRequest.operator} membaca {areaLabel(supportRequest.area)} sampai <span className="num">{GRANT_EXPIRES}</span>.</p>
            </div>
            <p className="num text-2xl font-semibold tracking-tight" aria-label={`Sisa waktu ${left}`}>{left}</p>
          </div>
          <ConfirmAction
            variant="destructive"
            allowed={ownerOnly}
            label="Cabut akses"
            title="Cabut akses dukungan sekarang?"
            description="Sesi dukungan ditutup dan permintaan berikutnya ditolak. Data yang sudah dilihat tidak bisa ditarik kembali; tanda terimanya tetap di jejak audit."
            confirmLabel="Cabut akses"
            onConfirm={() => { setSupport('none'); fakeSave(undefined, 'Akses dukungan akan dicabut.'); }}
          />
          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-medium">Tanda terima tampilan</h3>
              <Link href="/audit" className="text-sm text-primary hover:underline">Lihat di Jejak Audit</Link>
            </div>
            <ul className="divide-y rounded-md border text-sm">
              {supportReceipts.map((r) => (
                <li key={r.at} className="flex flex-wrap justify-between gap-x-4 px-3 py-2">
                  <span>{r.what}<span className="block text-xs text-muted-foreground">{r.detail}</span></span>
                  <span className="num text-xs text-muted-foreground">{dateTime(r.at)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <GrantDialog
        key={String(narrowing)}
        open={grantOpen}
        onOpenChange={setGrantOpen}
        narrowing={narrowing}
        onDone={(m) => { setSupport('active'); fakeSave(undefined, m); }}
      />
    </Panel>
  );
}

export function CompanyDetail({ id }: { id: string }) {
  const { company, setCompanyId, subscription, isOwner, fakeSave } = useDemo();
  const c = companies.find((x) => x.id === id)!;
  const [successor, setSuccessor] = useState<string | null>(null);
  const [deactivateMe, setDeactivateMe] = useState(true);
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: 'Hanya pemilik bisnis yang dapat melakukan ini.' };
  const candidates = (c.hasData ? members : []).filter((m) => m.active && m.actor !== c.owner && !m.roles.includes('auditor'));

  if (c.id !== company.id)
    return (
      <>
        <PageHeader back={{ href: '/companies', label: 'Perusahaan' }} title={c.name} description={`NPWP ${c.npwp}`} actions={<SubscriptionPill state={c.subscription} />} />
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
                { label: 'Status langganan', value: <span className="flex flex-col items-start gap-1"><SubscriptionPill state={subscription} /><span className="text-xs text-muted-foreground">{SUB_NOTE[subscription]}</span></span> },
                { label: 'Pemilik bisnis', value: <span className="flex items-center gap-1.5"><Crown className="size-3.5 text-primary" aria-hidden />{actorById(c.owner).name}</span> },
                { label: 'Akun aktif', value: <SeatCount used={seatsUsed(c.id)} limit={c.seats} /> },
              ]}
            />
            <p className="mt-4 text-xs text-muted-foreground">Kursi dihitung dari akun aktif, termasuk Auditor. Akun yang dinonaktifkan membebaskan kursinya. Harga segera hadir.</p>
          </Panel>
          <SupportPanel />
        </div>

        <aside className="space-y-6">
          <Panel title="Alihkan kepemilikan">
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">Pemilik memulai dengan MFA, lalu penerus menerima dengan MFA. Penerus menjadi Admin, semua akses dukungan dicabut.</p>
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
                allowed={!ownerOnly.ok ? ownerOnly : !successor ? { ok: false, reason: 'Pilih penerus dulu.' } : { ok: true }}
                label={<><UserRoundCog /> Alihkan kepemilikan</>}
                title="Mulai alih kepemilikan?"
                description={`${successor ? actorById(successor).name : 'Penerus'} harus menerima dengan MFA. Sampai diterima, Anda tetap pemilik. ${deactivateMe ? 'Keanggotaan Anda dinonaktifkan setelah alih selesai.' : 'Keanggotaan Anda tetap aktif sebagai Admin.'}`}
                confirmLabel="Kirim ke penerus"
                needReason
                stepUp
                onConfirm={() => fakeSave(undefined, 'Permintaan alih kepemilikan akan dikirim ke penerus.')}
              />
              <Notice tone="info">Alih kepemilikan hanya dengan persetujuan pemilik saat ini. Pemulihan oleh tim Aequitas bila pemilik tidak bisa dihubungi belum didukung; sengketa ditangani di luar aplikasi.</Notice>
            </div>
          </Panel>

          <Panel title="Ekspor lengkap">
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">Seluruh buku pada satu titik waktu: laporan dan CSV, catatan berversi, tanda terima audit, dokumen asli dan manifest checksum. Tanpa rahasia autentikasi.</p>
              <ConfirmAction
                variant="outline"
                allowed={ownerOnly}
                label={<><FileDown /> Ekspor lengkap</>}
                title="Buat ekspor lengkap?"
                description="Pembuatan dan pengunduhan dicatat di jejak audit dan pemilik mendapat notifikasi. Tautan unduh berlaku 24 jam."
                confirmLabel="Buat ekspor"
                stepUp
                onConfirm={() => fakeSave(undefined, 'Ekspor lengkap akan dibuat (simulasi). Tautan unduh berlaku 24 jam.')}
              />
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
