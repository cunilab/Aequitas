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

const STEPS = ['Profil', 'Status PKP', 'Kerangka', 'Tahun buku', 'Bagan akun', 'Saldo awal'];
const FORMS = [
  { value: 'pt', label: 'Perseroan terbatas (PT)' },
  { value: 'cv', label: 'Persekutuan komanditer (CV)' },
  { value: 'firma', label: 'Firma' },
  { value: 'perorangan', label: 'Perseroan perorangan' },
  { value: 'koperasi', label: 'Koperasi' },
  { value: 'op', label: 'Orang pribadi' },
];
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'].map((m) => ({ value: m, label: m }));
const TEMPLATES = [
  { id: 'trading', label: 'Dagang dan jasa umum', count: accounts.length, desc: 'Kas, piutang, persediaan, PPN, utang pajak, pendapatan dan beban usaha.' },
  { id: 'services', label: 'Jasa', count: accounts.filter((a) => a.code !== '1-1030').length, desc: 'Tanpa akun persediaan.' },
  { id: 'empty', label: 'Mulai kosong', count: 0, desc: 'Saya membuat atau mengimpor bagan akun sendiri.' },
];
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
    !p.name.trim() ? 'Nama perusahaan wajib diisi.' : digits(p.npwp).length !== 16 ? `NPWP harus 16 digit. Sekarang ${digits(p.npwp).length} digit.` : null,
    !pkp ? 'Pilih status PKP. Aequitas tidak menebak status ini.' : pkp === 'pkp' && sppkp.trim().length < 5 ? 'Isi nomor SPPKP dari surat pengukuhan.' : null,
    !eligible ? 'Centang pernyataan bahwa perusahaan memenuhi kriteria SAK EMKM.' : null,
    !fyStart ? 'Pilih bulan awal tahun buku.' : null,
    null,
    debit !== credit ? `Saldo awal belum seimbang. Selisih ${rp(Math.abs(debit - credit))}.` : null,
  ];
  const problem = problems[step];
  const last = step === STEPS.length - 1;

  const next = () => {
    setTried(true);
    if (problem) return;
    setTried(false);
    if (!last) return setStep(step + 1);
    toast('Prototipe: data tidak disimpan', { description: 'Pengaturan pembukuan akan disimpan dan saldo awal masuk sebagai draf jurnal untuk ditinjau.' });
    router.push('/dashboard');
  };

  return (
    <div className="w-full max-w-3xl">
      <p className="text-sm text-muted-foreground">Langkah {step + 1} dari {STEPS.length}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Siapkan pembukuan</h1>
      <p className="mt-1.5 max-w-[70ch] text-sm text-muted-foreground">Tim Aequitas sudah membuat PT Nusantara Solusi Persada dan akun pemiliknya. Langkah ini hanya menyiapkan pembukuannya: profil, status PKP, kerangka, tahun buku, bagan akun dan saldo awal.</p>
      <ol className="mt-6 flex flex-wrap gap-x-1 gap-y-2" aria-label="Langkah penyiapan">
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
              <h2 className="text-lg font-semibold">Profil perusahaan</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Nama sesuai akta" htmlFor="name" className="sm:col-span-2"><Input id="name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className="h-9 bg-card" /></Field>
                <Field label="Bentuk usaha" htmlFor="legal-form"><Choice id="legal-form" value={p.form} onChange={(v) => setP({ ...p, form: v })} options={FORMS} /></Field>
                <Field label="NPWP badan (16 digit)" htmlFor="npwp"><Input id="npwp" inputMode="numeric" value={p.npwp} onChange={(e) => setP({ ...p, npwp: e.target.value })} aria-invalid={tried && problem?.includes('NPWP') ? true : undefined} className="num h-9 bg-card" /></Field>
                <Field label="NITKU pusat" htmlFor="nitku" hint="Disimpan persis seperti diketik."><Input id="nitku" value={p.nitku} onChange={(e) => setP({ ...p, nitku: e.target.value })} className="num h-9 bg-card" /></Field>
                <Field label="Alamat sesuai NPWP" htmlFor="address" className="sm:col-span-2"><Textarea id="address" rows={2} value={p.address} onChange={(e) => setP({ ...p, address: e.target.value })} className="bg-card" /></Field>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h2 className="text-lg font-semibold">Status PKP</h2>
              <p className="text-sm text-muted-foreground">Isi dari surat pengukuhan PKP (SPPKP). Status menentukan apakah faktur penjualan memungut PPN sejak masa tertentu.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Radio name="pkp" checked={pkp === 'pkp'} onChange={() => setPkp('pkp')} title="Sudah PKP">Memungut PPN sejak masa pengukuhan.</Radio>
                <Radio name="pkp" checked={pkp === 'non'} onChange={() => setPkp('non')} title="Belum PKP">Tidak memungut PPN. Bisa diubah nanti.</Radio>
              </div>
              {pkp === 'pkp' && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Berlaku sejak masa" htmlFor="vat-registration-period"><Input id="vat-registration-period" type="month" value={pkpPeriod} onChange={(e) => setPkpPeriod(e.target.value)} className="num h-9 bg-card" /></Field>
                  <Field label="Nomor SPPKP" htmlFor="sppkp"><Input id="sppkp" value={sppkp} onChange={(e) => setSppkp(e.target.value)} placeholder="S-0000/PKP/WPJ.00/KP.0000/2026" aria-invalid={tried && problem?.includes('SPPKP') ? true : undefined} className="num h-9 bg-card" /></Field>
                </div>
              )}
            </>
          )}
          {step === 2 && (
            <>
              <h2 className="text-lg font-semibold">Kerangka pelaporan</h2>
              <div className="space-y-3">
                <Radio name="fw" checked onChange={() => {}} title="SAK EMKM">Posisi keuangan, laba rugi dan catatan atas laporan keuangan.</Radio>
                <Radio name="fw" checked={false} onChange={() => {}} disabled title="SAK EP" badge={<Pill tone="muted">Segera hadir</Pill>}>Belum tersedia.</Radio>
              </div>
              <Notice tone="info">
                SAK EMKM ditujukan bagi entitas yang memenuhi kriteria usaha mikro, kecil dan menengah. Kelayakan dan tanggal berlakunya dicatat; bila perusahaan tumbuh melewati kriteria, kerangka perlu diganti.
              </Notice>
              <label htmlFor="eligible" className="flex items-start gap-3 text-sm">
                <Checkbox id="eligible" checked={eligible} onCheckedChange={(c) => setEligible(!!c)} className="mt-0.5" />
                Perusahaan memenuhi kriteria SAK EMKM sejak awal pembukuan.
              </label>
            </>
          )}
          {step === 3 && (
            <>
              <h2 className="text-lg font-semibold">Tahun buku</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Awal tahun buku" htmlFor="fy" hint="Laba sebelum bulan ini masuk Saldo laba; sesudahnya Laba tahun berjalan."><Choice id="fy" value={fyStart} onChange={setFyStart} options={MONTHS} /></Field>
                <Field label="Mulai pembukuan di Aequitas" htmlFor="start"><Input id="start" type="month" value={startPeriod} onChange={(e) => setStartPeriod(e.target.value)} className="num h-9 bg-card" /></Field>
              </div>
              <p className="text-sm text-muted-foreground">Buku diselenggarakan dalam Rupiah dan Bahasa Indonesia. Pencatatan memakai dasar akrual.</p>
            </>
          )}
          {step === 4 && (
            <>
              <h2 className="text-lg font-semibold">Bagan akun</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {TEMPLATES.map((t) => (
                  <Radio key={t.id} name="tpl" checked={template === t.id} onChange={() => setTemplate(t.id)} title={t.label} badge={<span className="num text-xs text-muted-foreground">{t.count} akun</span>}>{t.desc}</Radio>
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
              <p className="text-sm text-muted-foreground">Akun bisa ditambah atau dinonaktifkan nanti di Pengaturan, Bagan akun.</p>
            </>
          )}
          {step === 5 && (
            <>
              <h2 className="text-lg font-semibold">Saldo awal</h2>
              <p className="text-sm text-muted-foreground">Saldo per awal pembukuan. Disimpan sebagai draf jurnal pembuka yang harus diposting orang lain.</p>
              <Tabs defaultValue="manual" className="gap-4">
                <TabsList className="h-9">
                  <TabsTrigger value="manual" className="px-3">Isi manual</TabsTrigger>
                  <TabsTrigger value="csv" className="px-3">Unggah CSV</TabsTrigger>
                </TabsList>
                <TabsContent value="manual" className="min-w-0">
                  <div className="relative max-h-80 overflow-auto rounded-md border">
                    <table className="w-full min-w-[520px] text-sm">
                      <thead className="sticky top-0 bg-card">
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th scope="col" className="py-2 pl-4 font-medium">Akun</th>
                          <th scope="col" className="w-40 px-2 py-2 text-right font-medium">Debit (Rp)</th>
                          <th scope="col" className="w-40 py-2 pr-4 text-right font-medium">Kredit (Rp)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {accounts.filter((a) => a.active && ['asset', 'liability', 'equity'].includes(a.kind)).map((a) => (
                          <tr key={a.code} className="border-b last:border-b-0">
                            <td className="py-1.5 pl-4"><span className="num mr-2 text-muted-foreground">{a.code}</span>{a.name}</td>
                            {(['d', 'c'] as const).map((side) => (
                              <td key={side} className={side === 'd' ? 'px-2 py-1.5' : 'py-1.5 pr-4'}>
                                <Input
                                  aria-label={`${side === 'd' ? 'Debit' : 'Kredit'} ${a.name}`}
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
                    Debit {rp(debit)}, kredit {rp(credit)}{debit === credit ? '. Seimbang.' : '.'}
                  </div>
                </TabsContent>
                <TabsContent value="csv" className="min-w-0 space-y-3">
                  <div className="flex flex-col items-center rounded-md border border-dashed bg-background px-6 py-10 text-center">
                    <Upload className="size-5 text-muted-foreground" aria-hidden />
                    <p className="mt-2 text-sm font-medium">Seret file CSV ke sini, atau pilih file</p>
                    <p className="text-xs text-muted-foreground">Kolom: kode_akun, debit, kredit. Satu baris per akun.</p>
                    <Button type="button" variant="outline" className="mt-4 h-8" onClick={() => toast('Prototipe: data tidak disimpan', { description: 'Templat CSV akan diunduh.' })}>Unduh templat</Button>
                  </div>
                  <Notice tone="danger" icon={AlertCircle}>Contoh galat: baris 4 memakai kode akun 1-9999 yang tidak ada di bagan akun. Perbaiki file lalu unggah ulang; tidak ada yang diposting dari CSV.</Notice>
                </TabsContent>
              </Tabs>
            </>
          )}
          {tried && problem && <Notice tone="danger" icon={AlertCircle}>{problem}</Notice>}
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-5 py-4 sm:px-6">
          <Button type="button" variant="ghost" className="h-9" onClick={() => (step ? (setTried(false), setStep(step - 1)) : router.push('/companies'))}>
            {step ? 'Kembali' : 'Batal'}
          </Button>
          <Button type="submit" className="h-9">{last ? 'Buat perusahaan' : 'Lanjut'}</Button>
        </div>
      </form>
    </div>
  );
}
