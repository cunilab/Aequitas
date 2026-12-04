'use client';

import Link from 'next/link';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { partyById, settledOf, type Invoice, type Payment } from '@/lib/demo-data';
import { date, num } from '@/lib/format';
import { DocStatusPill, Pill } from './kit';

/** Display status: a posted document is partial/paid once posted payments settle it. */
export function invoiceStatus(inv: Invoice): Invoice['status'] {
  if (inv.status !== 'posted') return inv.status;
  const settled = settledOf(inv.id);
  return settled >= inv.total ? 'paid' : settled > 0 ? 'partial' : 'posted';
}

const docHref = (inv: Invoice) => (inv.kind === 'penjualan' ? `/penjualan/${inv.id}` : `/pembelian/${inv.id}`);

export function InvoiceTable({ rows, showParty = true }: { rows: Invoice[]; showParty?: boolean }) {
  return (
    <div className="relative overflow-x-auto">
      <Table className="min-w-[760px]">
        <TableHeader>
          <TableRow>
            <TableHead className="w-28 pl-5">Tanggal</TableHead>
            <TableHead className="w-40">Nomor</TableHead>
            {showParty && <TableHead>{rows[0]?.kind === 'pembelian' ? 'Pemasok' : 'Pelanggan'}</TableHead>}
            <TableHead className="w-28">Jatuh tempo</TableHead>
            <TableHead className="w-36">Status</TableHead>
            <TableHead className="text-right">Total (Rp)</TableHead>
            <TableHead className="pr-5 text-right">Sisa (Rp)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((inv) => {
            const status = invoiceStatus(inv);
            const open = status === 'voided' || status === 'draft' ? 0 : inv.total - settledOf(inv.id);
            return (
              <TableRow key={inv.id} className="relative">
                <TableCell className="num pl-5 text-muted-foreground">{date(inv.date)}</TableCell>
                <TableCell className="num">
                  <Link href={docHref(inv)} className="font-medium after:absolute after:inset-0 hover:underline">{inv.id}</Link>
                  {inv.reference && <span className="block text-xs text-muted-foreground">{inv.reference}</span>}
                </TableCell>
                {showParty && (
                  <TableCell className="max-w-[30ch] truncate">
                    {partyById(inv.partyId)?.name}
                    <span className="block truncate text-xs text-muted-foreground">{inv.description}</span>
                  </TableCell>
                )}
                <TableCell className="num text-muted-foreground">{date(inv.dueDate)}</TableCell>
                <TableCell><DocStatusPill status={status} /></TableCell>
                <TableCell className="num text-right">{num(inv.total)}</TableCell>
                <TableCell className="num pr-5 text-right font-medium">{open ? num(open) : '—'}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export function PaymentTable({ rows, showParty = true }: { rows: Payment[]; showParty?: boolean }) {
  return (
    <div className="relative overflow-x-auto">
      <Table className="min-w-[760px]">
        <TableHeader>
          <TableRow>
            <TableHead className="w-28 pl-5">Tanggal</TableHead>
            <TableHead className="w-40">Nomor</TableHead>
            {showParty && <TableHead>Pihak</TableHead>}
            <TableHead>Arah</TableHead>
            <TableHead className="w-28">Status</TableHead>
            <TableHead className="text-right">Kas (Rp)</TableHead>
            <TableHead className="text-right">Dipotong (Rp)</TableHead>
            <TableHead className="pr-5 text-right">Dilunasi (Rp)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => (
            <TableRow key={p.id} className="relative">
              <TableCell className="num pl-5 text-muted-foreground">{date(p.date)}</TableCell>
              <TableCell className="num">
                <Link href={`/pembayaran/${p.id}`} className="font-medium after:absolute after:inset-0 hover:underline">{p.id}</Link>
                <span className="block text-xs text-muted-foreground">{p.allocations.map((a) => a.invoiceId).join(', ')}</span>
              </TableCell>
              {showParty && <TableCell className="max-w-[28ch] truncate">{partyById(p.partyId)?.name}</TableCell>}
              <TableCell className="text-muted-foreground">{p.direction === 'masuk' ? 'Diterima' : 'Dibayar'}</TableCell>
              <TableCell>{p.status === 'posted' ? <Pill tone="accent">Diposting</Pill> : <Pill tone="warning">Draf</Pill>}</TableCell>
              <TableCell className="num text-right">{num(p.cash)}</TableCell>
              <TableCell className="num text-right">{p.withheld ? num(p.withheld) : '—'}</TableCell>
              <TableCell className="num pr-5 text-right font-medium">{num(p.cash + p.withheld)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
