'use client';

import { Input } from '@/components/ui/input';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, PageHeader, Panel, SubNav } from '@/components/kit';
import { bankNav } from '../nav';
import { useState } from 'react';
import { Choice } from '@/components/choice';

export default function ManualBankLinePage() {
  const { can, fakeSave } = useDemo();
  const [direction, setDirection] = useState<string | null>('keluar');
  return (
    <>
      <PageHeader title="Bank" description="Catat baris rekening koran satu per satu, misalnya bila bank tidak menyediakan CSV." />
      <SubNav items={bankNav} />
      <Panel title="Baris rekening koran" className="max-w-2xl">
        <form
          className="grid gap-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            fakeSave('/bank', 'Baris akan masuk kertas kerja rekonsiliasi tanpa membuat jurnal.');
          }}
        >
          <Field label="Tanggal" htmlFor="tgl">
            <Input id="tgl" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" />
          </Field>
          <Field label="Arah" htmlFor="arah">
            <Choice id="arah" value={direction} onChange={setDirection} options={[{ value: 'masuk', label: 'Uang masuk' }, { value: 'keluar', label: 'Uang keluar' }]} />
          </Field>
          <Field label="Uraian bank" htmlFor="uraian" className="sm:col-span-2">
            <Input id="uraian" defaultValue="BIAYA ADM" className="h-9 bg-card" />
          </Field>
          <Field label="Jumlah (Rp)" htmlFor="jumlah">
            <Input id="jumlah" inputMode="numeric" defaultValue="50.000" className="num h-9 bg-card text-right" />
          </Field>
          <div className="sm:col-span-2">
            <GuardedButton type="submit" allowed={can('draft')}>Tambah ke kertas kerja</GuardedButton>
          </div>
        </form>
      </Panel>
    </>
  );
}
