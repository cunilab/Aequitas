'use client';

import { Fragment } from 'react';
import { Plus } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDemo } from '@/components/demo-context';
import { ConfirmAction } from '@/components/confirm';
import { HistoryButton } from '@/components/history';
import { GuardedButton, PageHeader, Pill, SubNav } from '@/components/kit';
import { accounts, balanceOf, simpleHistory, type AccountKind } from '@/lib/demo-data';
import { num } from '@/lib/format';
import { settingsNav } from '../nav';

const KINDS: { id: AccountKind; label: string }[] = [
  { id: 'asset', label: 'Aset' },
  { id: 'liability', label: 'Liabilitas' },
  { id: 'equity', label: 'Ekuitas' },
  { id: 'revenue', label: 'Pendapatan' },
  { id: 'expense', label: 'Beban' },
];

export default function ChartOfAccountsPage() {
  const { can, fakeSave, company } = useDemo();
  return (
    <>
      <PageHeader
        title="Pengaturan"
        description="Bagan akun. Hanya akun aktif yang bisa dipakai di jurnal. Akun tidak pernah dihapus: akun yang tidak dipakai lagi diarsipkan, dan riwayatnya tetap tersimpan."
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
              <TableHead className="text-right">Saldo (Rp)</TableHead>
              <TableHead className="pr-5 text-right"><span className="sr-only">Tindakan</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {KINDS.map((k) => (
              <Fragment key={k.id}>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableCell colSpan={6} className="pl-5 text-[13px] font-semibold">{k.label}</TableCell>
                </TableRow>
                {accounts.filter((a) => a.kind === k.id).map((a) => (
                  <TableRow key={a.code}>
                    <TableCell className="num pl-5 text-muted-foreground">{a.code}</TableCell>
                    <TableCell>{a.name}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{a.group}</TableCell>
                    <TableCell>{a.active ? <Pill tone="accent">Aktif</Pill> : <Pill tone="muted">Diarsipkan</Pill>}</TableCell>
                    <TableCell className="num text-right">{num(company.hasData ? balanceOf(a.code) : 0)}</TableCell>
                    <TableCell className="pr-5">
                      <div className="flex items-start justify-end gap-2">
                        <HistoryButton
                          record={`Akun ${a.code} ${a.name}`}
                          versions={simpleHistory(
                            `account:${a.code}`,
                            { Kode: a.code, Nama: a.name, Kelompok: a.group, Status: 'Aktif' },
                            { at: '2026-12-01T08:40', by: 'Andi Pratama', action: 'Dibuat dari templat' },
                            a.active ? [] : [{ at: '2026-12-02T10:00', by: 'Andi Pratama', action: 'Diarsipkan', reason: 'Tidak dipakai; gunakan Beban jasa', set: { Status: 'Diarsipkan' } }],
                          )}
                          restore={can('settings')}
                          onRestore={(m) => fakeSave(undefined, m)}
                        />
                        <ConfirmAction
                          variant="outline"
                          allowed={can('settings')}
                          label={a.active ? 'Arsipkan' : 'Aktifkan kembali'}
                          title={`${a.active ? 'Arsipkan' : 'Aktifkan kembali'} ${a.code} ${a.name}?`}
                          description={a.active ? 'Akun tidak bisa dipilih di jurnal baru. Saldo, baris yang sudah diposting dan label di laporan lama tetap utuh.' : 'Akun bisa dipilih lagi di jurnal baru. Perubahan disimpan sebagai versi baru.'}
                          confirmLabel={a.active ? 'Arsipkan akun' : 'Aktifkan kembali'}
                          needReason
                          onConfirm={() => fakeSave(undefined, `${a.code} akan ${a.active ? 'diarsipkan' : 'diaktifkan kembali'}.`)}
                        />
                      </div>
                    </TableCell>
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
