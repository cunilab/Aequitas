'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Choice } from '@/components/choice';
import { Field, PageHeader, Pill } from '@/components/kit';
import { customerById, customers, PLATFORM_KIND_LABEL, platformAudit, type PlatformEvent } from '@/lib/demo-data';
import { useStore } from '@/lib/demo-store';
import { dateTime } from '@/lib/format';

const ALL = 'all';
const operatorNames = [...new Set(platformAudit.map((e) => e.operator))];

export default function PlatformAuditPage() {
  const [customer, setCustomer] = useState(ALL);
  const [operator, setOperator] = useState(ALL);
  const [kind, setKind] = useState(ALL);
  const [from, setFrom] = useState('2026-11-01');
  const [to, setTo] = useState('2026-12-31');
  const added = useStore().platform;
  const rows = [...added, ...platformAudit].filter(
    (e) =>
      (customer === ALL || e.customer === customer) &&
      (operator === ALL || e.operator === operator) &&
      (kind === ALL || e.kind === kind) &&
      e.at.slice(0, 10) >= from &&
      e.at.slice(0, 10) <= to,
  );
  return (
    <>
      <PageHeader title="Audit platform" description="Tindakan tim Aequitas dan jadwal sistem. Tindakan yang memengaruhi pelanggan juga dicatat di jejak audit pelanggan itu dengan ID tindakan yang sama." />
      <div className="mb-4 grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Pelanggan" htmlFor="filter-customer">
          <Choice id="filter-customer" value={customer} onChange={setCustomer} options={[{ value: ALL, label: 'Semua pelanggan' }, ...customers.map((c) => ({ value: c.id, label: c.name }))]} />
        </Field>
        <Field label="Pelaku" htmlFor="filter-operator">
          <Choice id="filter-operator" value={operator} onChange={setOperator} options={[{ value: ALL, label: 'Semua pelaku' }, ...operatorNames.map((o) => ({ value: o, label: o }))]} />
        </Field>
        <Field label="Peristiwa" htmlFor="filter-kind">
          <Choice id="filter-kind" value={kind} onChange={setKind} options={[{ value: ALL, label: 'Semua peristiwa' }, ...(Object.keys(PLATFORM_KIND_LABEL) as PlatformEvent['kind'][]).map((k) => ({ value: k, label: PLATFORM_KIND_LABEL[k] }))]} />
        </Field>
        <Field label="Dari tanggal" htmlFor="filter-from"><Input id="filter-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="num h-9 bg-card" /></Field>
        <Field label="Sampai tanggal" htmlFor="filter-to"><Input id="filter-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="num h-9 bg-card" /></Field>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-14 pl-5 text-right">ID</TableHead>
              <TableHead>Waktu</TableHead>
              <TableHead>Pelaku</TableHead>
              <TableHead>Pelanggan</TableHead>
              <TableHead>Peristiwa</TableHead>
              <TableHead className="pr-5">Ringkasan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((e) => (
              <TableRow key={e.id} className="align-top">
                <TableCell className="num pl-5 text-right text-muted-foreground">{e.id}</TableCell>
                <TableCell className="num whitespace-nowrap text-muted-foreground">{dateTime(e.at)}</TableCell>
                <TableCell className="whitespace-nowrap">{e.operator}</TableCell>
                <TableCell>{e.customer ? <Link href={`/admin/customers/${e.customer}`} className="hover:underline">{customerById(e.customer)!.name}</Link> : '—'}</TableCell>
                <TableCell><Pill tone="neutral">{PLATFORM_KIND_LABEL[e.kind]}</Pill></TableCell>
                <TableCell className="pr-5 whitespace-normal">
                  {e.summary}
                  {e.reason && <span className="block text-xs text-muted-foreground">Alasan: {e.reason}</span>}
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && <TableRow><TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">Tidak ada catatan untuk saringan ini.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
