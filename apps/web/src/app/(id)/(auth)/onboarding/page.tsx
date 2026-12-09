'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { AlertCircle, Check, CheckCircle2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Choice } from '@/components/choice';
import { Field, Notice, Pill } from '@/components/kit';
import { accounts } from '@/lib/demo-data';
import { num, rp } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

const parse = (s: string) => Number(s.replace(/\D/g, '')) || 0;
const digits = (s: string) => s.replace(/\D/g, '');

function Radio({ name, checked, onChange, title, children, disabled, badge }: { name: string; checked: boolean; onChange: () => void; title: string; children?: ReactNode; disabled?: boolean; badge?: ReactNode }) {
  return (
    <label className={cn('flex items-start gap-3 rounded-md border bg-card p-4', checked && 'border-primary/50 bg-accent/60', disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer')}>
      <input type="radio" name={name} checked={checked} onChange={onChange} disabled={disabled} className="mt-1 accent-[var(--primary)]" />
      <span>
        <span className="flex items-center gap-2 text-sm font-medium">{title}{badge}</span>
        {children && <span className="block text-sm text-muted-foreground">{children}</span>}
      </span>
    </label>
  );
}

export default function CompanySetupPage() {
  const t = useTranslations();
const TEMPLATES = [
  { id: 'trading', label: t('onboarding.dagang-dan-jasa-umum'), count: accounts.length, desc: 'Kas, piutang, persediaan, PPN, utang pajak, pendapatan dan beban usaha.' },
  { id: 'services', label: t('onboarding.jasa'), count: accounts.filter((a) => a.code !== '1-1030').length, desc: 'Tanpa akun persediaan.' },
  { id: 'empty', label: t('onboarding.mulai-kosong'), count: 0, desc: 'Saya membuat atau mengimpor bagan akun sendiri.' },
];
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', t('appShell.desember')].map((m) => ({ value: m, label: m }));
const FORMS = [
  { value: 'pt', label: t('settings.perseroan-terbatas-pt') },
  { value: 'cv', label: t('settings.persekutuan-komanditer-cv') },
  { value: 'firma', label: t('onboarding.firma') },
  { value: 'perorangan', label: t('onboarding.perseroan-perorangan') },
  { value: 'koperasi', label: t('onboarding.koperasi') },
  { value: 'op', label: t('onboarding.orang-pribadi') },
];
const STEPS = ['Profil', t('onboarding.status-pkp'), t('companies.kerangka'), t('onboarding.tahun-buku'), t('onboarding.bagan-akun'), t('onboarding.saldo-awal')];

  const router = useRouter();
  const [step, setStep] = useState(0);
  const [tried, setTried] = useState(false);
  const [p, setP] = useState({ name: 'PT Nusantara Solusi Persada', form: 'pt' as string | null, npwp: '0123 4567 8901 2345', nitku: '', address: '' });
  const [pkp, setPkp] = useState<'pkp' | 'non' | null>(null);
  const [pkpPeriod, setPkpPeriod] = useState('2026-12');
  const [sppkp, setSppkp] = useState('');
  const [eligible, setEligible] = useState(false);
  const [fyStart, setFyStart] = useState<string | null>('Januari');
  const [startPeriod, setStartPeriod] = useState('2026-12');
  const [template, setTemplate] = useState('trading');
  const [opening, setOpening] = useState<Record<string, { d: number; c: number }>>({ '1-1010': { d: 20_000_000, c: 0 }, '3-1010': { d: 0, c: 20_000_000 } });

  const debit = Object.values(opening).reduce((s, v) => s + v.d, 0);
  const credit = Object.values(opening).reduce((s, v) => s + v.c, 0);
  const problems: (string | null)[] = [
    !p.name.trim() ? 'Nama perusahaan wajib diisi.' : digits(p.npwp).length !== 16 ? t('onboarding.npwp-harus-16-digit-sekarang-p0-digit', { p0: digits(p.npwp).length }) : null,
    !pkp ? 'Pilih status PKP. Aequitas tidak menebak status ini.' : pkp === 'pkp' && sppkp.trim().length < 5 ? 'Isi nomor SPPKP dari surat pengukuhan.' : null,
    !eligible ? 'Centang pernyataan bahwa perusahaan memenuhi kriteria SAK EMKM.' : null,
    !fyStart ? 'Pilih bulan awal tahun buku.' : null,
    null,
    debit !== credit ? t('onboarding.saldo-awal-belum-seimbang-selisih-p0', { p0: rp(Math.abs(debit - credit)) }) : null,
  ];
  const problem = problems[step];
  const last = step === STEPS.length - 1;

  const next = () => {
    setTried(true);
    if (problem) return;
    setTried(false);
    if (!last) return setStep(step + 1);
    toast(t('periodClose.prototipe-data-tidak-disimpan'), { description: t('onboarding.pengaturan-pembukuan-akan-disimpan-dan-sal') });
    router.push('/dashboard');
  };

  return (
    <div className="w-full max-w-3xl">
      <p className="text-sm text-muted-foreground">{t('onboarding.langkah')} {step + 1} {t('onboarding.dari')} {STEPS.length}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t('onboarding.siapkan-pembukuan')}</h1>
      <p className="mt-1.5 max-w-[70ch] text-sm text-muted-foreground">{t('onboarding.tim-aequitas-sudah-membuat-pt-nusantara-so')}</p>
      <ol className="mt-6 flex flex-wrap gap-x-1 gap-y-2" aria-label={t('onboarding.langkah-penyiapan')}>
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => i < step && setStep(i)}
              disabled={i > step}
              aria-current={i === step ? 'step' : undefined}
              className={cn('flex items-center gap-2 rounded-md px-2 py-1 text-sm', i === step ? 'bg-accent font-medium text-accent-foreground' : i < step ? 'text-foreground hover:bg-muted' : 'text-muted-foreground')}
            >
              <span className={cn('num grid size-5 place-items-center rounded-full border text-[11px]', i < step && 'border-primary bg-primary text-primary-foreground', i === step && 'border-primary text-primary')}>
                {i < step ? <Check className="size-3" aria-hidden /> : i + 1}
              </span>
              {s}
            </button>
            {i < STEPS.length - 1 && <span className="text-muted-foreground/50" aria-hidden>›</span>}
          </li>
        ))}
      </ol>

      <form noValidate className="mt-6 rounded-lg border bg-card" onSubmit={(e) => { e.preventDefault(); next(); }}>
        <div className="space-y-5 p-5 sm:p-6">
          {step === 0 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.profil-perusahaan')}</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t('onboarding.nama-sesuai-akta')} htmlFor="name" className="sm:col-span-2"><Input id="name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className="h-9 bg-card" /></Field>
                <Field label={t('onboarding.bentuk-usaha')} htmlFor="legal-form"><Choice id="legal-form" value={p.form} onChange={(v) => setP({ ...p, form: v })} options={FORMS} /></Field>
                <Field label={t('onboarding.npwp-badan-16-digit')} htmlFor="npwp"><Input id="npwp" inputMode="numeric" value={p.npwp} onChange={(e) => setP({ ...p, npwp: e.target.value })} aria-invalid={tried && problem?.includes('NPWP') ? true : undefined} className="num h-9 bg-card" /></Field>
                <Field label={t('onboarding.nitku-pusat')} htmlFor="nitku" hint={t('onboarding.disimpan-persis-seperti-diketik')}><Input id="nitku" value={p.nitku} onChange={(e) => setP({ ...p, nitku: e.target.value })} className="num h-9 bg-card" /></Field>
                <Field label={t('onboarding.alamat-sesuai-npwp')} htmlFor="address" className="sm:col-span-2"><Textarea id="address" rows={2} value={p.address} onChange={(e) => setP({ ...p, address: e.target.value })} className="bg-card" /></Field>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.status-pkp')}</h2>
              <p className="text-sm text-muted-foreground">{t('onboarding.isi-dari-surat-pengukuhan-pkp-sppkp-status')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Radio name="pkp" checked={pkp === 'pkp'} onChange={() => setPkp('pkp')} title={t('onboarding.sudah-pkp')}>{t('onboarding.memungut-ppn-sejak-masa-pengukuhan')}</Radio>
                <Radio name="pkp" checked={pkp === 'non'} onChange={() => setPkp('non')} title={t('onboarding.belum-pkp')}>{t('onboarding.tidak-memungut-ppn-bisa-diubah-nanti')}</Radio>
              </div>
              {pkp === 'pkp' && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label={t('onboarding.berlaku-sejak-masa')} htmlFor="vat-registration-period"><Input id="vat-registration-period" type="month" value={pkpPeriod} onChange={(e) => setPkpPeriod(e.target.value)} className="num h-9 bg-card" /></Field>
                  <Field label={t('onboarding.nomor-sppkp')} htmlFor="sppkp"><Input id="sppkp" value={sppkp} onChange={(e) => setSppkp(e.target.value)} placeholder="S-0000/PKP/WPJ.00/KP.0000/2026" aria-invalid={tried && problem?.includes('SPPKP') ? true : undefined} className="num h-9 bg-card" /></Field>
                </div>
              )}
            </>
          )}
          {step === 2 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.kerangka-pelaporan')}</h2>
              <div className="space-y-3">
                <Radio name="fw" checked onChange={() => {}} title={t('onboarding.sak-emkm')}>{t('onboarding.posisi-keuangan-laba-rugi-dan-catatan-atas')}</Radio>
                <Radio name="fw" checked={false} onChange={() => {}} disabled title={t('onboarding.sak-ep')} badge={<Pill tone="muted">{t('onboarding.segera-hadir')}</Pill>}>{t('onboarding.belum-tersedia')}</Radio>
              </div>
              <Notice tone="info">
                {t('onboarding.sak-emkm-ditujukan-bagi-entitas-yang-memen')} </Notice>
              <label htmlFor="eligible" className="flex items-start gap-3 text-sm">
                <Checkbox id="eligible" checked={eligible} onCheckedChange={(c) => setEligible(!!c)} className="mt-0.5" />
                {t('onboarding.perusahaan-memenuhi-kriteria-sak-emkm-seja')} </label>
            </>
          )}
          {step === 3 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.tahun-buku')}</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t('onboarding.awal-tahun-buku')} htmlFor="fy" hint={t('onboarding.laba-sebelum-bulan-ini-masuk-saldo-laba-se')}><Choice id="fy" value={fyStart} onChange={setFyStart} options={MONTHS} /></Field>
                <Field label={t('onboarding.mulai-pembukuan-di-aequitas')} htmlFor="start"><Input id="start" type="month" value={startPeriod} onChange={(e) => setStartPeriod(e.target.value)} className="num h-9 bg-card" /></Field>
              </div>
              <p className="text-sm text-muted-foreground">{t('onboarding.buku-diselenggarakan-dalam-rupiah-dan-baha')}</p>
            </>
          )}
          {step === 4 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.bagan-akun')}</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {TEMPLATES.map((item) => (
                  <Radio key={item.id} name="tpl" checked={template === item.id} onChange={() => setTemplate(item.id)} title={item.label} badge={<span className="num text-xs text-muted-foreground">{item.count} {t('onboarding.akun')}</span>}>{item.desc}</Radio>
                ))}
              </div>
              {template !== 'empty' && (
                <div className="max-h-64 overflow-y-auto rounded-md border">
                  <table className="w-full text-sm">
                    <tbody>
                      {accounts.filter((a) => template === 'trading' || a.code !== '1-1030').map((a) => (
                        <tr key={a.code} className="border-b last:border-b-0">
                          <td className="num w-24 py-2 pl-4 text-muted-foreground">{a.code}</td>
                          <td className="py-2">{a.name}</td>
                          <td className="py-2 pr-4 text-right text-xs text-muted-foreground">{a.group}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-sm text-muted-foreground">{t('onboarding.akun-bisa-ditambah-atau-dinonaktifkan-nant')}</p>
            </>
          )}
          {step === 5 && (
            <>
              <h2 className="text-lg font-semibold">{t('onboarding.saldo-awal')}</h2>
              <p className="text-sm text-muted-foreground">{t('onboarding.saldo-per-awal-pembukuan-disimpan-sebagai-')}</p>
              <Tabs defaultValue="manual" className="gap-4">
                <TabsList className="h-9">
                  <TabsTrigger value="manual" className="px-3">{t('onboarding.isi-manual')}</TabsTrigger>
                  <TabsTrigger value="csv" className="px-3">{t('onboarding.unggah-csv')}</TabsTrigger>
                </TabsList>
                <TabsContent value="manual" className="min-w-0">
                  <div className="relative max-h-80 overflow-auto rounded-md border">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead className="sticky top-0 bg-card">
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th scope="col" className="py-2 pl-4 font-medium">{t('onboarding.akun-2')}</th>
                          <th scope="col" className="w-40 px-2 py-2 text-right font-medium">{t('onboarding.debit-rp')}</th>
                          <th scope="col" className="w-40 py-2 pr-4 text-right font-medium">{t('onboarding.kredit-rp')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {accounts.filter((a) => a.active && ['asset', 'liability', 'equity'].includes(a.kind)).map((a) => (
                          <tr key={a.code} className="border-b last:border-b-0">
                            <td className="py-1.5 pl-4"><span className="num mr-2 text-muted-foreground">{a.code}</span>{a.name}</td>
                            {(['d', 'c'] as const).map((side) => (
                              <td key={side} className={side === 'd' ? 'px-2 py-1.5' : 'py-1.5 pr-4'}>
                                <Input
                                  aria-label={`${side === 'd' ? t('onboarding.debit') : t('onboarding.kredit')} ${a.name}`}
                                  inputMode="numeric"
                                  value={opening[a.code]?.[side] ? num(opening[a.code][side]) : ''}
                                  onChange={(e) => setOpening({ ...opening, [a.code]: { ...(opening[a.code] ?? { d: 0, c: 0 }), [side]: parse(e.target.value) } })}
                                  className="num h-8 bg-card text-right"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div role="status" className={cn('mt-3 flex items-center gap-2 rounded-md px-3 py-2 text-sm', debit === credit ? 'bg-accent text-accent-foreground' : tried ? 'bg-danger-soft text-destructive' : 'bg-muted text-muted-foreground')}>
                    {debit === credit ? <CheckCircle2 className="size-4" aria-hidden /> : <AlertCircle className="size-4" aria-hidden />}
                    {t('onboarding.debit')} {rp(debit)}{t('onboarding.kredit-2')} {rp(credit)}{debit === credit ? t('onboarding.seimbang') : '.'}
                  </div>
                </TabsContent>
                <TabsContent value="csv" className="min-w-0 space-y-3">
                  <div className="flex flex-col items-center rounded-md border border-dashed bg-background px-6 py-10 text-center">
                    <Upload className="size-5 text-muted-foreground" aria-hidden />
                    <p className="mt-2 text-sm font-medium">{t('onboarding.seret-file-csv-ke-sini-atau-pilih-file')}</p>
                    <p className="text-xs text-muted-foreground">{t('onboarding.kolom-kode-akun-debit-kredit-satu-baris-pe')}</p>
                    <Button type="button" variant="outline" className="mt-4 h-8" onClick={() => toast(t('periodClose.prototipe-data-tidak-disimpan'), { description: t('onboarding.templat-csv-akan-diunduh') })}>{t('onboarding.unduh-templat')}</Button>
                  </div>
                  <Notice tone="danger" icon={AlertCircle}>{t('onboarding.contoh-galat-baris-4-memakai-kode-akun-1-9')}</Notice>
                </TabsContent>
              </Tabs>
            </>
          )}
          {tried && problem && <Notice tone="danger" icon={AlertCircle}>{problem}</Notice>}
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-5 py-4 sm:px-6">
          <Button type="button" variant="ghost" className="h-9" onClick={() => (step ? (setTried(false), setStep(step - 1)) : router.push('/companies'))}>
            {step ? t('onboarding.kembali') : t('onboarding.batal')}
          </Button>
          <Button type="submit" className="h-9">{last ? t('onboarding.buat-perusahaan') : t('onboarding.lanjut')}</Button>
        </div>
      </form>
    </div>
  );
}
