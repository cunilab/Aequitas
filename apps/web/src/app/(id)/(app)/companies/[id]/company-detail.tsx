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
import { supportAreaLabel } from '@/i18n/labels';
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
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

const SUB_NOTE = {
  active: 'Dibayar sampai 31 Des 2026. Tagihan berikutnya jatuh tempo 1 Jan 2027.',
  past_due: 'Jatuh tempo 28 Des 2026. Masa tenggang 7 hari sampai 4 Jan 2027; pekerjaan tetap normal sampai saat itu.',
  suspended: 'Buku hanya bisa dibaca. Hanya pemilik bisnis dan Auditor yang dapat masuk; pemilik dapat membuat ekspor lengkap.',
  ended: 'Tidak ada yang bisa memposting. Pemilik bisnis memakai portal ekspor selama masa retensi.',
};

const LIMITS_KEY = 'companiesIdCompanyDetail.batas-akses' as const;

/**
 * "Beri akses dukungan" (proactive: operator, one area, optional records, reason, 1 to 24 hours) or
 * "Persempit" a request: same operator and area, records a subset, hours at most as requested. Then MFA.
 */
function GrantDialog({ open, onOpenChange, request, companyId, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; request?: Grant; companyId: string; onDone: (g: GrantForm) => void }) {
  const t = useTranslations();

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
        ? { field: 'hours', text: request ? t('companiesIdCompanyDetail.durasi-1-sampai-p0-jam-tidak-lebih-dari', { p0: maxHours }) : 'Durasi 1 sampai 24 jam.' }
        : reason.trim().length < 5
          ? { field: 'reason', text: t('confirm.tulis-alasan-minimal-5-karakter') }
          : null;
  const err = (field: string) => (tried && problem?.field === field ? { 'aria-invalid': true as const, 'aria-describedby': 'grant-error' } : {});
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setStep('form'); setTried(false); setCode(''); } };
  const form = { operator: operator!, area: area!, records, reason: reason.trim(), hours: h };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{request ? t('companiesIdCompanyDetail.persempit-permintaan-akses') : t('companiesIdCompanyDetail.beri-akses-dukungan')}</DialogTitle>
          <DialogDescription>
            {step === 'mfa'
              ? t('companiesIdCompanyDetail.konfirmasi-dengan-kode-autentikator-untuk-')
              : request
                ? t('companiesIdCompanyDetail.anda-hanya-bisa-mempersempit-anggota-tim-d')
                : t('companiesIdCompanyDetail.akses-berakhir-otomatis-pada-waktunya-dan-')}
          </DialogDescription>
        </DialogHeader>
        {step === 'form' ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="grant-operator" className="text-sm font-medium">{t('companiesIdCompanyDetail.anggota-tim-aequitas')}</label>
              <Choice id="grant-operator" value={operator} onChange={setOperator} options={operators.map((o) => ({ value: o.id, label: o.name, disabled: !!request && o.id !== request.operator }))} {...err('operator')} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="grant-area" className="text-sm font-medium">{t('companiesIdCompanyDetail.area-satu-saja')}</label>
              <Choice id="grant-area" value={area} onChange={(v) => { setArea(v); setRecords([]); }} options={SUPPORT_AREAS.map((a) => ({ value: a.value, label: supportAreaLabel(t, a.value), disabled: !!request && a.value !== request.area }))} {...err('area')} />
            </div>
            {area && (
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">{t('companiesIdCompanyDetail.catatan-tertentu-opsional')}</legend>
                <p className="text-xs text-muted-foreground">{records.length ? t('companiesIdCompanyDetail.p0-catatan-dipilih-hanya-catatan-ini-yan', { p0: records.length }) : t('companiesIdCompanyDetail.tidak-ada-yang-dipilih', { p0: request?.records.length ? t('companiesIdCompanyDetail.catatan-dalam-permintaan') : t('companiesIdCompanyDetail.seluruh-area', { p0: areaLabel(t, area) }) })}</p>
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
                  <p className="text-xs text-muted-foreground">{t('companiesIdCompanyDetail.belum-ada-catatan-di-area-ini')}</p>
                )}
              </fieldset>
            )}
            <div className="space-y-1.5">
              <label htmlFor="grant-hours" className="text-sm font-medium">{t('companiesIdCompanyDetail.durasi-jam')}</label>
              <Input id="grant-hours" type="number" min={1} max={maxHours} step={1} value={hours} onChange={(e) => setHours(e.target.value)} className="num block h-9 w-28 bg-card" {...err('hours')} />
              <p className="text-xs text-muted-foreground">{request ? t('companiesIdCompanyDetail.paling-lama-maxhours-jam-sesuai-permintaan', { maxHours }) : t('companiesIdCompanyDetail.bawaan-1-jam-paling-lama-24-jam-tidak-bisa')}</p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="grant-reason" className="text-sm font-medium">{t('companiesIdCompanyDetail.alasan-dicatat-di-jejak-audit')}</label>
              {request ? (
                <p id="grant-reason" className="rounded-md border bg-background px-3 py-2 text-sm">{request.reason}</p>
              ) : (
                <Textarea id="grant-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('companiesIdCompanyDetail.contoh-minta-bantuan-memeriksa-selisih-kas')} className="bg-card" {...err('reason')} />
              )}
            </div>
            <Notice tone="info" icon={Eye}>{t(LIMITS_KEY)}</Notice>
            {tried && problem && <p id="grant-error" className="text-sm text-destructive">{problem.text}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm">
              {operatorName(operator!)} {t('companiesIdCompanyDetail.dapat-membaca')} <span className="font-medium">{grantScope(t, form)}</span> {t('companiesIdCompanyDetail.selama')} <span className="num font-medium">{h} {t('companiesIdCompanyDetail.jam')}</span>.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="grant-code" className="text-sm font-medium">{t('companiesIdCompanyDetail.kode-autentikator-6-digit')}</label>
              <Input id="grant-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={tried && code.length !== 6 ? true : undefined} aria-describedby={tried && code.length !== 6 ? 'grant-code-error' : undefined} className="num block h-9 w-40 bg-card tracking-[0.3em]" />
              {tried && code.length !== 6 && <p id="grant-code-error" className="text-xs text-destructive">{t('companiesIdCompanyDetail.masukkan-6-digit-dari-aplikasi-autentikato')}</p>}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => (step === 'mfa' ? (setStep('form'), setTried(false)) : close(false))}>{step === 'mfa' ? t('companiesIdCompanyDetail.kembali') : t('companiesIdCompanyDetail.batal')}</Button>
          {step === 'form' ? (
            <Button
              onClick={() => {
                setTried(true);
                if (problem) return document.getElementById(`grant-${problem.field}`)?.focus();
                setTried(false);
                setStep('mfa');
              }}
            >
              {t('companiesIdCompanyDetail.lanjut-ke-konfirmasi-mfa')} </Button>
          ) : (
            <Button onClick={() => { setTried(true); if (code.length !== 6) return document.getElementById('grant-code')?.focus(); close(false); onDone(form); }}>
              <ShieldCheck aria-hidden /> {t('companiesIdCompanyDetail.beri-akses')} </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SupportPanel() {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, isOwner, actorId, fakeSave, opAllowed } = useDemo();
  const { grant, clock, until, entitled } = useGrant(company.id);
  const trail = useStore().trail[company.id] ?? [];
  const receipts = trail.filter((e) => e.receipt).reverse();
  const [grantOpen, setGrantOpen] = useState(false);
  const [narrowing, setNarrowing] = useState(false);
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: t('companiesIdCompanyDetail.hanya-pemilik-akses') };
  const restricted = opAllowed('support');
  const grantAllowed = !ownerOnly.ok ? ownerOnly : !restricted.ok ? restricted : { ok: true };
  const shown = grant.status === 'revoked' ? 'none' : grant.status;
  const log = (summary: string, reason?: string) => appendTrail(company.id, { actor: actorId, role: 'manager', action: 'ACCESS', target: t('companiesIdCompanyDetail.akses-dukungan'), summary, reason });
  const give = (g: GrantForm, how: string) => {
    grantNow(company.id, g);
    log(t('companiesIdCompanyDetail.p0-dengan-mfa-p1-p2-baca-saja-p3-jam', { p0: how, p1: operatorName(g.operator), p2: grantScope(t, g), p3: g.hours }), g.reason);
    fakeSave(undefined, t('companiesIdCompanyDetail.akses-p0-selama-p1-jam-diberikan', { p0: grantScope(t, g), p1: g.hours }));
  };

  return (
    <Panel
      title={t('companiesIdCompanyDetail.akses-dukungan')}
      description={t('companiesIdCompanyDetail.tim-aequitas-hanya-bisa-membaca-buku-anda-')}
      action={
        entitled && (
          <div className="flex items-center gap-2">
            <span className="rounded-sm bg-warning px-1.5 py-px text-[11px] font-semibold text-white">{t('companiesIdCompanyDetail.demo')}</span>
            <Segmented
              label={t('companiesIdCompanyDetail.kontrol-demo-keadaan-akses-dukungan')}
              value={shown}
              onChange={(v) => demoGrant(company.id, v)}
              options={[{ id: 'none', label: t('companiesIdCompanyDetail.tanpa-permintaan') }, { id: 'pending', label: t('companiesIdCompanyDetail.menunggu') }, { id: 'active', label: t('profile.aktif') }, { id: 'expired', label: t('companiesIdCompanyDetail.kedaluwarsa') }]}
            />
          </div>
        )
      }
    >
      {!entitled && (
        <p className="text-sm text-muted-foreground">{t('companiesIdCompanyDetail.akses-dukungan-tidak-tersedia-saat-langgan')}</p>
      )}

      {entitled && shown === 'none' && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {grant.status === 'revoked' ? t('companiesIdCompanyDetail.akses-terakhir-sudah-dicabut-dan-sesi-duku') : ''}{t('companiesIdCompanyDetail.tidak-ada-permintaan-atau-akses-aktif-tanp')} </p>
          <GuardedButton allowed={grantAllowed} onClick={() => { setNarrowing(false); setGrantOpen(true); }}><KeyRound /> {t('companiesIdCompanyDetail.beri-akses-dukungan')}</GuardedButton>
        </div>
      )}

      {entitled && shown === 'pending' && (
        <div className="space-y-4">
          <Notice icon={Eye}>
            <span className="font-medium">{operatorName(grant.operator)} {t('companiesIdCompanyDetail.meminta-akses-dukungan')}</span> {t('companiesIdCompanyDetail.tanpa-jawaban-permintaan-berakhir')} {fmt.dateTime(plusHours(grant.requestedAt, 48))} {t('companiesIdCompanyDetail.48-jam')} </Notice>
          <Facts
            items={[
              { label: t('companiesIdCompanyDetail.area'), value: grantScope(t, grant) },
              { label: t('companiesIdCompanyDetail.durasi'), value: t('companiesIdCompanyDetail.p0-jam-sejak-disetujui', { p0: grant.hours }) },
              { label: t('settingsUsers.diminta'), value: <span className="num">{fmt.dateTime(grant.requestedAt)}</span> },
              { label: t('adminTaxRulesCalendar.alasan'), value: grant.reason },
              { label: t('companiesIdCompanyDetail.yang-boleh-dilakukan'), value: t(LIMITS_KEY) },
            ]}
          />
          <div className="flex flex-wrap items-start gap-2">
            <ConfirmAction
              allowed={grantAllowed}
              label={t('companiesIdCompanyDetail.setujui')}
              title={t('companiesIdCompanyDetail.setujui-akses-dukungan')}
              description={t('companiesIdCompanyDetail.p0-dapat-membaca-p1-selama-p2-jam-p3', { p0: operatorName(grant.operator), p1: grantScope(t, grant), p2: grant.hours, p3: t(LIMITS_KEY) })}
              confirmLabel={t('companiesIdCompanyDetail.setujui-akses')}
              stepUp
              onConfirm={() => give(grant, 'Disetujui')}
            />
            <GuardedButton variant="outline" allowed={grantAllowed} onClick={() => { setNarrowing(true); setGrantOpen(true); }}>{t('companiesIdCompanyDetail.persempit')}</GuardedButton>
            <ConfirmAction
              variant="outline"
              allowed={grantAllowed}
              label={t('companiesIdCompanyDetail.tolak')}
              title={t('companiesIdCompanyDetail.tolak-permintaan-akses')}
              description={t('companiesIdCompanyDetail.tim-aequitas-mendapat-pemberitahuan-permin')}
              confirmLabel={t('companiesIdCompanyDetail.tolak-permintaan')}
              needReason
              onConfirm={(reason) => { setGrantStatus(company.id, 'none'); log(t('companiesIdCompanyDetail.permintaan-p0-ditolak', { p0: operatorName(grant.operator) }), reason); fakeSave(undefined, t('errors.origin')); }}
            />
          </div>
        </div>
      )}

      {entitled && shown === 'active' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 rounded-md border border-primary/20 bg-accent px-4 py-3 text-sm text-accent-foreground">
            <div>
              <p className="font-medium">{t('companiesIdCompanyDetail.akses-dukungan-aktif')}</p>
              <p>{operatorName(grant.operator)} {t('companiesIdCompanyDetail.membaca')} {grantScope(t, grant)} {t('companiesIdCompanyDetail.sampai')} <span className="num">{until && fmt.dateTime(until)}</span>.</p>
              <p className="mt-1 text-xs">{t('companiesIdCompanyDetail.alasan')} {grant.reason}</p>
            </div>
            <p className="num text-2xl font-semibold tracking-tight"><span className="sr-only">{t('companiesIdCompanyDetail.sisa-waktu')} </span>{clock}</p>
          </div>
          <ConfirmAction
            variant="destructive"
            allowed={ownerOnly}
            label={t('companiesIdCompanyDetail.cabut-akses')}
            title={t('companiesIdCompanyDetail.cabut-akses-dukungan-sekarang')}
            description={t('companiesIdCompanyDetail.sesi-dukungan-ditutup-dan-permintaan-berik')}
            confirmLabel={t('companiesIdCompanyDetail.cabut-akses')}
            onConfirm={() => { setGrantStatus(company.id, 'revoked'); log(t('companiesIdCompanyDetail.akses-p0-dicabut-oleh-pemilik-sesi-dukun', { p0: operatorName(grant.operator) })); fakeSave(undefined, t('companiesIdCompanyDetail.akses-dukungan-dicabut')); }}
          />
        </div>
      )}

      {entitled && shown === 'expired' && (
        <div className="space-y-4">
          <Notice icon={Eye}>
            <span className="font-medium">{t('companiesIdCompanyDetail.akses-dukungan-berakhir')}{until ? ` ${fmt.dateTime(until)}` : ''}.</span> {t('companiesIdCompanyDetail.waktu-izin')} {operatorName(grant.operator)} {t('companiesIdCompanyDetail.untuk')} {grantScope(t, grant)} {t('companiesIdCompanyDetail.habis-dan-sesi-dukungan-ditutup-tim-aequit')} </Notice>
          <GuardedButton allowed={grantAllowed} onClick={() => { setNarrowing(false); setGrantOpen(true); }}><KeyRound /> {t('companiesIdCompanyDetail.beri-akses-dukungan')}</GuardedButton>
        </div>
      )}

      {(shown === 'active' || shown === 'expired' || receipts.length > 0) && (
        <div className="mt-5">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">{t('companiesIdCompanyDetail.tanda-terima-tampilan')}</h3>
            <Link href="/audit" className="text-sm text-primary hover:underline">{t('companiesIdCompanyDetail.lihat-di-jejak-audit')}</Link>
          </div>
          {receipts.length ? (
            <ul className="divide-y rounded-md border text-sm">
              {receipts.map((r) => (
                <li key={r.seq} className="flex flex-wrap justify-between gap-x-4 px-3 py-2">
                  <span className="min-w-0">{r.target}<span className="block text-xs break-words text-muted-foreground">{r.summary}</span></span>
                  <span className="num text-xs text-muted-foreground">{fmt.dateTime(r.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-md border px-3 py-3 text-sm text-muted-foreground">{t('companiesIdCompanyDetail.belum-ada-tampilan-tanda-terima-ditulis-se')}</p>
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
  const t = useTranslations();
  const fmt = useFormat();

  const { company, isOwner, actorId, fakeSave, opAllowed } = useDemo();
  const s = useStore();
  const transfer = s.transfer[company.id];
  const [successor, setSuccessor] = useState<string | null>(null);
  const [deactivateMe, setDeactivateMe] = useState(true);
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: t('companiesIdCompanyDetail.hanya-pemilik') };
  const restricted = opAllowed('transfer');
  const allowed = !ownerOnly.ok ? ownerOnly : !restricted.ok ? restricted : { ok: true };
  const candidates = (company.hasData ? s.members : []).filter((m) => m.active && m.actor !== company.owner && !m.roles.includes('auditor'));

  return (
    <Panel title={t('companiesIdCompanyDetail.alihkan-kepemilikan')}>
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">{t('companiesIdCompanyDetail.pemilik-memulai-dengan-mfa-lalu-penerus-me')}</p>
        {transfer ? (
          <>
            <Notice icon={UserRoundCog}>
              <span className="font-medium">{t('companiesIdCompanyDetail.menunggu')} {actorById(transfer.to).name} {t('companiesIdCompanyDetail.menerima')}</span> {t('companiesIdCompanyDetail.dimulai')} {fmt.dateTime(transfer.at)}{t('companiesIdCompanyDetail.sampai-diterima')} {actorById(transfer.from).name} {t('companiesIdCompanyDetail.tetap-pemilik-bisnis')} {transfer.deactivate ? t('companiesIdCompanyDetail.keanggotaan-pemilik-lama-dinonaktifkan-set') : t('companiesIdCompanyDetail.pemilik-lama-tetap-admin')}
            </Notice>
            {actorId === transfer.to ? (
              <ConfirmAction
                allowed={restricted}
                label={<><Crown /> {t('companiesIdCompanyDetail.terima-kepemilikan')}</>}
                title={t('companiesIdCompanyDetail.terima-kepemilikan-p0', { p0: company.name })}
                description={t('companiesIdCompanyDetail.anda-menjadi-pemilik-bisnis-dan-admin-p0', { p0: actorById(transfer.from).name, p1: transfer.deactivate ? t('companiesIdCompanyDetail.dinonaktifkan') : t('companiesIdCompanyDetail.tetap-admin') })}
                confirmLabel={t('companiesIdCompanyDetail.terima-kepemilikan')}
                stepUp
                onConfirm={() => { acceptTransfer(company.id); fakeSave(undefined, t('companiesIdCompanyDetail.kepemilikan-diterima-anda-sekarang-pemilik')); }}
              />
            ) : (
              <p className="text-xs text-muted-foreground">{t('companiesIdCompanyDetail.hanya')} {actorById(transfer.to).name} {t('companiesIdCompanyDetail.yang-bisa-menerima-dari-akunnya-sendiri-de')} {actorById(transfer.to).name} {t('companiesIdCompanyDetail.untuk-mencoba')}</p>
            )}
            {isOwner && (
              <ConfirmAction
                variant="outline"
                allowed={{ ok: true }}
                label={t('companiesIdCompanyDetail.batalkan-alih')}
                title={t('companiesIdCompanyDetail.batalkan-alih-kepemilikan')}
                description={t('companiesIdCompanyDetail.permintaan-ke-penerus-dibatalkan-dan-tetap')}
                confirmLabel={t('companiesIdCompanyDetail.batalkan-alih')}
                needReason
                onConfirm={(reason) => {
                  update((x) => ({ transfer: { ...x.transfer, [company.id]: undefined } }));
                  appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: t('admin.pemilik-bisnis'), summary: t('companiesIdCompanyDetail.alih-kepemilikan-ke-p0-dibatalkan', { p0: actorById(transfer.to).name }), reason });
                }}
              />
            )}
          </>
        ) : (
          <>
            {candidates.length ? (
              <div className="space-y-1.5">
                <label htmlFor="successor" className="font-medium">{t('companiesIdCompanyDetail.penerus')}</label>
                <Choice id="successor" value={successor} onChange={setSuccessor} placeholder={t('companiesIdCompanyDetail.pilih-anggota-aktif')} options={candidates.map((m) => ({ value: m.actor, label: actorById(m.actor).name }))} />
              </div>
            ) : (
              <p className="text-muted-foreground">{t('companiesIdCompanyDetail.belum-ada-anggota-aktif-lain-yang-bisa-men')}</p>
            )}
            <label htmlFor="deactivate-me" className="flex items-start gap-2.5">
              <Checkbox id="deactivate-me" checked={deactivateMe} onCheckedChange={(v) => setDeactivateMe(!!v)} className="mt-0.5" />
              <span>{t('companiesIdCompanyDetail.nonaktifkan-keanggotaan-saya-setelah-alih-')}</span>
            </label>
            <ConfirmAction
              variant="outline"
              allowed={!allowed.ok ? allowed : !successor ? { ok: false, reason: 'Pilih penerus dulu.' } : { ok: true }}
              label={<><UserRoundCog /> {t('companiesIdCompanyDetail.alihkan-kepemilikan')}</>}
              title={t('companiesIdCompanyDetail.mulai-alih-kepemilikan')}
              description={t('companiesIdCompanyDetail.p0-harus-menerima-dengan-mfa-sampai-dite', { p0: successor ? actorById(successor).name : t('companiesIdCompanyDetail.penerus'), p1: deactivateMe ? t('companiesIdCompanyDetail.keanggotaan-anda-dinonaktifkan-setelah-ali') : t('companiesIdCompanyDetail.keanggotaan-anda-tetap-aktif-sebagai-admin') })}
              confirmLabel={t('companiesIdCompanyDetail.kirim-ke-penerus')}
              needReason
              stepUp
              onConfirm={(reason) => {
                update((x) => ({ transfer: { ...x.transfer, [company.id]: { from: company.owner, to: successor!, deactivate: deactivateMe, reason, at: demoIso() } } }));
                appendTrail(company.id, { actor: actorId, role: 'manager', action: 'MEMBERSHIP', target: t('admin.pemilik-bisnis'), summary: t('companiesIdCompanyDetail.alih-kepemilikan-dimulai-dengan-mfa-menu', { p0: actorById(successor!).name }), reason });
                fakeSave(undefined, t('companiesIdCompanyDetail.permintaan-alih-kepemilikan-dikirim-ke-pen'));
              }}
            />
          </>
        )}
        <Notice tone="info">{t('companiesIdCompanyDetail.alih-kepemilikan-hanya-dengan-persetujuan-')}</Notice>
      </div>
    </Panel>
  );
}

export function CompanyDetail({ id }: { id: string }) {
  const t = useTranslations();
  const fmt = useFormat();

  const { company, setCompanyId, subscription, isOwner, actorId, fakeSave, opAllowed } = useDemo();
  const s = useStore();
  const c = companies.find((x) => x.id === id)!;
  const cancelAt = s.cancelAt[c.id];
  const ownerOnly = isOwner ? { ok: true } : { ok: false, reason: t('companiesIdCompanyDetail.hanya-pemilik') };
  const exportAllowed = !ownerOnly.ok ? ownerOnly : opAllowed('export');

  if (c.id !== company.id)
    return (
      <>
        <PageHeader back={{ href: '/companies', label: t('admin.perusahaan') }} title={c.name} description={`NPWP ${c.npwp}`} actions={<SubscriptionPill state={s.sub[c.id]} />} />
        <Panel>
          <p className="mb-4 text-sm text-muted-foreground">{t('companiesIdCompanyDetail.anda-sedang-membuka')} {company.name}{t('companiesIdCompanyDetail.beralih-ke-perusahaan-ini-untuk-melihat-la')}</p>
          <Button className="h-9" onClick={() => setCompanyId(c.id)}>{t('companiesIdCompanyDetail.beralih-ke')} {c.name}</Button>
        </Panel>
      </>
    );

  return (
    <>
      <PageHeader back={{ href: '/companies', label: t('admin.perusahaan') }} title={c.name} description={`NPWP ${c.npwp}`} actions={<SubscriptionPill state={subscription} />} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Panel title={t('companiesIdCompanyDetail.langganan-dan-kepemilikan')} description={t('companiesIdCompanyDetail.status-langganan-diubah-oleh-tim-aequitas-')}>
            <Facts
              items={[
                {
                  label: t('companiesIdCompanyDetail.status-langganan'),
                  value: (
                    <span className="flex flex-col items-start gap-1">
                      <SubscriptionPill state={subscription} />
                      <span className="text-xs text-muted-foreground">{SUB_NOTE[subscription]}</span>
                      {cancelAt && <span className="text-xs font-medium text-warning">{t('companiesIdCompanyDetail.pembatalan-terjadwal-berlaku')} {fmt.date(cancelAt)}.</span>}
                    </span>
                  ),
                },
                { label: t('admin.pemilik-bisnis'), value: <span className="flex items-center gap-1.5"><Crown className="size-3.5 text-primary" aria-hidden />{actorById(company.owner).name}</span> },
                { label: t('companiesIdCompanyDetail.akun-aktif'), value: <SeatCount used={seatsUsed(s, c.id)} limit={company.seats} /> },
              ]}
            />
            <p className="mt-4 text-xs text-muted-foreground">{t('companiesIdCompanyDetail.kursi-dihitung-dari-akun-aktif-termasuk-au')}</p>
          </Panel>
          <SupportPanel />
        </div>

        <aside className="space-y-6">
          <TransferPanel />

          <Panel title={t('companiesIdCompanyDetail.ekspor-lengkap')}>
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">{t('companiesIdCompanyDetail.seluruh-buku-pada-satu-titik-waktu-laporan')}</p>
              <ConfirmAction
                variant="outline"
                allowed={exportAllowed}
                label={<><FileDown /> {t('companiesIdCompanyDetail.ekspor-lengkap')}</>}
                title={t('companiesIdCompanyDetail.buat-ekspor-lengkap')}
                description={t('companiesIdCompanyDetail.pembuatan-dan-pengunduhan-dicatat-di-jejak')}
                confirmLabel={t('companiesIdCompanyDetail.buat-ekspor')}
                stepUp
                onConfirm={() => {
                  appendTrail(company.id, { actor: actorId, role: 'manager', action: 'EXPORT', target: t('companiesIdCompanyDetail.ekspor-lengkap'), summary: 'Ekspor lengkap dibuat dengan MFA; tautan unduh berlaku 24 jam' });
                  fakeSave(undefined, t('companiesIdCompanyDetail.ekspor-lengkap-akan-dibuat-simulasi-tautan'));
                }}
              />
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
