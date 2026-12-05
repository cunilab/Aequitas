'use client';

import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, Notice, PageHeader, Panel } from '@/components/kit';
import type { Party } from '@/lib/demo-data';

const KIND_OPTIONS = [
  { value: 'customer', label: 'Pelanggan' },
  { value: 'supplier', label: 'Pemasok' },
  { value: 'both', label: 'Pelanggan dan pemasok' },
];
const PKP_OPTIONS = [
  { value: 'pkp', label: 'Pengusaha Kena Pajak (PKP)' },
  { value: 'non', label: 'Bukan PKP' },
];

const digits = (s: string) => s.replace(/\D/g, '');

export function ContactForm({ party }: { party?: Party }) {
  const { can, fakeSave } = useDemo();
  const [name, setName] = useState(party?.name ?? '');
  const [kind, setKind] = useState<string | null>(party?.kind ?? 'customer');
  const [idType, setIdType] = useState<'npwp' | 'nik'>(party?.nik ? 'nik' : 'npwp');
  const [npwp, setNpwp] = useState(party && party.npwp !== '—' ? party.npwp : '');
  const [nik, setNik] = useState(party?.nik ?? '');
  const [pkp, setPkp] = useState<string | null>(party ? (party.pkp ? 'pkp' : 'non') : 'non');
  const [tried, setTried] = useState(false);

  const errors = {
    name: !name.trim() ? 'Nama wajib diisi.' : undefined,
    npwp: idType === 'npwp' && digits(npwp).length !== 16 ? `NPWP harus 16 digit. Sekarang ${digits(npwp).length} digit.` : undefined,
    nik: idType === 'nik' && digits(nik).length !== 16 ? `NIK harus 16 digit. Sekarang ${digits(nik).length} digit.` : undefined,
    pkp: pkp === 'pkp' && idType === 'nik' ? 'Kontak PKP harus memakai NPWP, bukan NIK.' : undefined,
  };
  const invalid = Object.values(errors).filter(Boolean);
  const show = (k: keyof typeof errors) => tried && errors[k];

  return (
    <>
      <PageHeader
        back={party ? { href: `/contacts/${party.id}`, label: party.name } : { href: '/contacts', label: 'Kontak' }}
        title={party ? 'Ubah kontak' : 'Kontak baru'}
        description="Perubahan identitas tidak mengubah faktur atau jurnal yang sudah diposting; dokumen lama menyimpan data saat itu."
      />
      <form
        noValidate
        className="max-w-3xl space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!invalid.length) fakeSave(party ? `/contacts/${party.id}` : '/contacts', 'Kontak akan disimpan.');
        }}
      >
        {tried && invalid.length > 0 && (
          <Notice tone="danger" icon={AlertCircle}>
            Periksa {invalid.length} isian yang ditandai sebelum menyimpan.
          </Notice>
        )}
        <Panel title="Identitas">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Nama lengkap sesuai NPWP" htmlFor="name" className="sm:col-span-2">
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={show('name') ? true : undefined} className="h-9 bg-card" />
              {show('name') && <p className="text-xs text-destructive">{errors.name}</p>}
            </Field>
            <Field label="Jenis kontak" htmlFor="kind">
              <Choice id="kind" value={kind} onChange={setKind} options={KIND_OPTIONS} />
            </Field>
            <Field label="Status PKP" htmlFor="pkp" hint="Menentukan apakah faktur masukan dari kontak ini bisa dikreditkan.">
              <Choice id="pkp" value={pkp} onChange={setPkp} options={PKP_OPTIONS} />
              {show('pkp') && <p className="text-xs text-destructive">{errors.pkp}</p>}
            </Field>
            <fieldset className="sm:col-span-2">
              <legend className="mb-2 text-sm font-medium">Nomor identitas pajak</legend>
              <div className="inline-flex rounded-md border bg-card p-0.5 text-sm">
                {(['npwp', 'nik'] as const).map((t) => (
                  <label key={t} className={`cursor-pointer rounded-[5px] px-3 py-1.5 ${idType === t ? 'bg-secondary font-medium' : 'text-muted-foreground'}`}>
                    <input type="radio" name="idtype" value={t} checked={idType === t} onChange={() => setIdType(t)} className="sr-only" />
                    {t === 'npwp' ? 'NPWP 16 digit' : 'NIK (orang pribadi)'}
                  </label>
                ))}
              </div>
            </fieldset>
            {idType === 'npwp' ? (
              <>
                <Field label="NPWP" htmlFor="npwp">
                  <Input id="npwp" inputMode="numeric" value={npwp} onChange={(e) => setNpwp(e.target.value)} placeholder="0000 0000 0000 0000" aria-invalid={show('npwp') ? true : undefined} className="num h-9 bg-card" />
                  {show('npwp') && <p className="text-xs text-destructive">{errors.npwp}</p>}
                </Field>
                <Field label="NITKU" htmlFor="nitku" hint="Disimpan persis seperti diketik. Format NITKU belum divalidasi.">
                  <Input id="nitku" defaultValue={party && party.nitku !== '—' ? party.nitku : ''} className="num h-9 bg-card" />
                </Field>
              </>
            ) : (
              <Field label="NIK" htmlFor="nik" hint="Untuk pembeli orang pribadi tanpa NPWP.">
                <Input id="nik" inputMode="numeric" value={nik} onChange={(e) => setNik(e.target.value)} aria-invalid={show('nik') ? true : undefined} className="num h-9 bg-card" />
                {show('nik') && <p className="text-xs text-destructive">{errors.nik}</p>}
              </Field>
            )}
          </div>
        </Panel>
        <Panel title="Alamat dan kontak">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Alamat sesuai NPWP" htmlFor="address" className="sm:col-span-2">
              <Textarea id="address" rows={2} defaultValue={party?.address === '—' ? '' : party?.address} className="bg-card" />
            </Field>
            <Field label="Email penagihan" htmlFor="email">
              <Input id="email" type="email" defaultValue={party?.email} className="h-9 bg-card" />
            </Field>
          </div>
        </Panel>
        <div className="flex flex-wrap items-start gap-3">
          <GuardedButton type="submit" allowed={can('draft')}>{party ? 'Simpan perubahan' : 'Simpan kontak'}</GuardedButton>
          <Button type="button" variant="ghost" className="h-9" onClick={() => history.back()}>Batal</Button>
        </div>
      </form>
    </>
  );
}
