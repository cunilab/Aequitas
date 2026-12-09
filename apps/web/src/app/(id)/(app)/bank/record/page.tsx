'use client';

import { Input } from '@/components/ui/input';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, PageHeader, Panel, SubNav } from '@/components/kit';
import { bankNav } from '../nav';
import { useState } from 'react';
import { Choice } from '@/components/choice';
import { useTranslations } from 'next-intl';

export default function ManualBankLinePage() {
  const t = useTranslations();

  const { can, fakeSave } = useDemo();
  const [direction, setDirection] = useState<string | null>('out');
  return (
    <>
      <PageHeader title={t('bankRecord.bank')} description={t('bankRecord.catat-baris-rekening-koran-satu-per-satu-m')} />
      <SubNav items={bankNav} />
      <Panel title={t('bankRecord.baris-rekening-koran')} className="max-w-2xl">
        <form
          className="grid gap-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            fakeSave('/bank', t('bankRecord.baris-akan-masuk-kertas-kerja-rekonsiliasi'));
          }}
        >
          <Field label={t('bankRecord.tanggal')} htmlFor="date">
            <Input id="date" type="date" defaultValue="2026-12-31" className="num h-9 bg-card" />
          </Field>
          <Field label={t('bankRecord.arah')} htmlFor="direction">
            <Choice id="direction" value={direction} onChange={setDirection} options={[{ value: 'in', label: t('bankRecord.uang-masuk') }, { value: 'out', label: t('bankRecord.uang-keluar') }]} />
          </Field>
          <Field label={t('bankRecord.uraian-bank')} htmlFor="description" className="sm:col-span-2">
            <Input id="description" defaultValue="BIAYA ADM" className="h-9 bg-card" />
          </Field>
          <Field label={t('bankRecord.jumlah-rp')} htmlFor="amount">
            <Input id="amount" inputMode="numeric" defaultValue="50.000" className="num h-9 bg-card text-right" />
          </Field>
          <div className="sm:col-span-2">
            <GuardedButton type="submit" allowed={can('draft')}>{t('bankRecord.tambah-ke-kertas-kerja')}</GuardedButton>
          </div>
        </form>
      </Panel>
    </>
  );
}
