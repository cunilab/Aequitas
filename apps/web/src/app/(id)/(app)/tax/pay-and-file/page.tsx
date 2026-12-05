'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useDemo } from '@/components/demo-context';
import { Field, GuardedButton, NoDataYet, PageHeader, Pill, SubNav } from '@/components/kit';
import { date, num } from '@/lib/format';
import { basisOf, CalculationBasis, localBasis } from '@/components/rule-views';
import { useStore } from '@/lib/demo-store';
import { localRuleUsed } from '@/lib/tax-rules';
import { taxNav } from '../nav';

// Deadlines shown as reminders; they do not block posting.
const rows = [
  { tax: 'PPN', period: 'Desember 2026', amount: 396_000, payDue: '2027-01-31', paid: '2026-12-30', ntpn: undefined as string | undefined, fileDue: '2027-01-31', filed: '2026-12-31', note: 'FK-2026-0002 (31 Des) belum termasuk: perlu pembetulan setelah jurnalnya diposting.' },
  { tax: 'PPh 21', period: 'Desember 2026', amount: 200_000, payDue: '2027-01-15', paid: undefined, ntpn: undefined, fileDue: '2027-01-20', filed: undefined, note: 'Dari e-Bupot BP-2026-0002.' },
  { tax: 'PPh 23', period: 'Desember 2026', amount: 48_000, payDue: '2027-01-15', paid: undefined, ntpn: undefined, fileDue: '2027-01-20', filed: undefined, note: 'Bukti potong BP-2026-0001 belum disetujui di Coretax.' },
];

export default function DepositFilingPage() {
  const { can, fakeSave, company } = useDemo();
  const localState = useStore().localRule;
  const [open, setOpen] = useState<(typeof rows)[number] | null>(null);
  const [ntpn, setNtpn] = useState('');
  const [tried, setTried] = useState(false);
  const bad = !/^[A-Z0-9]{16}$/.test(ntpn);
  return (
    <>
      <PageHeader title="Setor & lapor" phase={2} description="Status penyetoran dan pelaporan per jenis pajak per masa. Pembayaran dan pelaporan dilakukan di Coretax; di sini hanya dicatat."
        actions={<CalculationBasis title="Tenggat masa Desember 2026" items={[basisOf('deposit-filing', 'Tenggat setor dan lapor', 'Akhir masa Desember 2026'), basisOf('holidays', 'Hari libur', 'Tahun tenggat'), ...(company.hasData && localRuleUsed(localState) ? [localBasis(localState)] : [])]} />}
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="relative overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">Pajak</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Jumlah (Rp)</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Setor</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Lapor</th>
                <th scope="col" className="py-2.5 pr-5 font-medium"><span className="sr-only">Tindakan</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.tax} className="border-b align-top last:border-b-0">
                  <td className="py-3 pl-5">
                    <div className="font-medium">{r.tax}</div>
                    <div className="text-xs text-muted-foreground">{r.period}</div>
                    <p className="mt-1 max-w-[36ch] text-xs text-muted-foreground">{r.note}</p>
                  </td>
                  <td className="num px-3 py-3 text-right font-medium">{num(r.amount)}</td>
                  <td className="px-3 py-3">
                    {r.paid ? <Pill tone="accent">Disetor {date(r.paid)}</Pill> : <Pill tone="warning">Belum disetor</Pill>}
                    <div className="num mt-1 text-xs text-muted-foreground">Batas {date(r.payDue)}{r.paid && !r.ntpn ? ', NTPN belum dicatat' : ''}</div>
                  </td>
                  <td className="px-3 py-3">
                    {r.filed ? <Pill tone="accent">Dilaporkan {date(r.filed)}</Pill> : <Pill tone="muted">Belum dilaporkan</Pill>}
                    <div className="num mt-1 text-xs text-muted-foreground">Batas {date(r.fileDue)}</div>
                  </td>
                  <td className="py-3 pr-5 text-right">
                    <GuardedButton variant="outline" className="h-8" allowed={can('lock')} onClick={() => { setNtpn(''); setTried(false); setOpen(r); }}>Catat setoran</GuardedButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </NoDataYet>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Catat setoran {open?.tax}</DialogTitle>
            <DialogDescription>Salin NTPN dari bukti penerimaan negara. Catatan ini tidak membuat jurnal; jurnal setoran dibuat terpisah.</DialogDescription>
          </DialogHeader>
          <form
            id="settlement"
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setTried(true);
              if (bad) return;
              setOpen(null);
              fakeSave(undefined, 'Setoran akan dicatat di riwayat pajak.');
            }}
          >
            <Field label="NTPN (16 karakter)" htmlFor="ntpn">
              <Input id="ntpn" value={ntpn} onChange={(e) => setNtpn(e.target.value.toUpperCase())} aria-invalid={tried && bad ? true : undefined} className="num h-9 bg-card" />
              {tried && bad && <p className="text-xs text-destructive">NTPN harus 16 huruf atau angka. Sekarang {ntpn.length} karakter.</p>}
            </Field>
            <Field label="Tanggal setor" htmlFor="payment-date"><Input id="payment-date" type="date" defaultValue={open?.paid ?? '2027-01-14'} className="num h-9 bg-card" /></Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(null)}>Batal</Button>
            <Button type="submit" form="settlement">Catat setoran</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
