'use client';

import { Fragment } from 'react';
import { Plus } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { GuardedButton, PageHeader, Pill, SubNav } from '@/components/kit';
import { accounts, balanceOf, type AccountKind } from '@/lib/demo-data';
import { num } from '@/lib/format';
import { settingsNav } from '../nav';

const KINDS: { id: AccountKind; label: string }[] = [
  { id: 'aset', label: 'Aset' },
  { id: 'liabilitas', label: 'Liabilitas' },
  { id: 'ekuitas', label: 'Ekuitas' },
  { id: 'pendapatan', label: 'Pendapatan' },
  { id: 'beban', label: 'Beban' },
];

export default function ChartOfAccountsPage() {
  const { can, fakeSave, company } = useDemo();
  return (
    <>
      <PageHeader
        title="Pengaturan"
        description="Bagan akun. Hanya akun aktif yang bisa dipakai di jurnal. Akun yang pernah dipakai tidak dihapus, hanya dinonaktifkan."
        actions={<GuardedButton allowed={can('settings')} onClick={() => fakeSave(undefined, 'Formulir akun baru akan dibuka.')}><Plus /> Tambah akun</GuardedButton>}
      />
      <SubNav items={settingsNav} />
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28 pl-5">Kode</TableHead>
              <TableHead>Nama akun</TableHead>
              <TableHead className="hidden sm:table-cell">Kelompok</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="pr-5 text-right">Saldo (Rp)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {KINDS.map((k) => (
              <Fragment key={k.id}>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableCell colSpan={5} className="pl-5 text-[13px] font-semibold">{k.label}</TableCell>
                </TableRow>
                {accounts.filter((a) => a.kind === k.id).map((a) => (
                  <TableRow key={a.code}>
                    <TableCell className="num pl-5 text-muted-foreground">{a.code}</TableCell>
                    <TableCell>{a.name}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{a.group}</TableCell>
                    <TableCell>{a.active ? <Pill tone="accent">Aktif</Pill> : <Pill tone="muted">Nonaktif</Pill>}</TableCell>
                    <TableCell className="num pr-5 text-right">{num(company.hasData ? balanceOf(a.code) : 0)}</TableCell>
                  </TableRow>
                ))}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
