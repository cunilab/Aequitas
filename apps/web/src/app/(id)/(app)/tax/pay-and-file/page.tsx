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
import { useFormat } from '@/i18n/format-hook';
import { useTranslations } from 'next-intl';

// Deadlines shown as reminders; they do not block posting.
export default function DepositFilingPage() {
  const t = useTranslations();
const rows = [
  { tax: 'PPN', period: t('periodClose.desember-2026'), amount: 396_000, payDue: '2027-01-31', paid: '2026-12-30', ntpn: undefined as string | undefined, fileDue: '2027-01-31', filed: '2026-12-31', note: 'FK-2026-0002 (31 Des) belum termasuk: perlu pembetulan setelah jurnalnya diposting.' },
  { tax: t('journalNew.pph-21'), period: t('periodClose.desember-2026'), amount: 200_000, payDue: '2027-01-15', paid: undefined, ntpn: undefined, fileDue: '2027-01-20', filed: undefined, note: 'Dari e-Bupot BP-2026-0002.' },
  { tax: 'PPh 23', period: t('periodClose.desember-2026'), amount: 48_000, payDue: '2027-01-15', paid: undefined, ntpn: undefined, fileDue: '2027-01-20', filed: undefined, note: 'Bukti potong BP-2026-0001 belum disetujui di Coretax.' },
];
  const fmt = useFormat();

  const { can, fakeSave, company } = useDemo();
  const localState = useStore().localRule;
  const [open, setOpen] = useState<(typeof rows)[number] | null>(null);
  const [ntpn, setNtpn] = useState('');
  const [tried, setTried] = useState(false);
  const bad = !/^[A-Z0-9]{16}$/.test(ntpn);
  return (
    <>
      <PageHeader title={t('taxPayAndFile.setor-lapor')} phase={2} description={t('taxPayAndFile.status-penyetoran-dan-pelaporan-per-jenis-')}
        actions={<CalculationBasis title={t('taxPayAndFile.tenggat-masa-desember-2026')} items={[basisOf('deposit-filing', 'Tenggat setor dan lapor', 'Akhir masa Desember 2026'), basisOf('holidays', 'Hari libur', 'Tahun tenggat'), ...(company.hasData && localRuleUsed(localState) ? [localBasis(localState, t)] : [])]} />}
      />
      <SubNav items={taxNav} />
      <NoDataYet>
        <div className="relative overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">{t('taxPayAndFile.pajak')}</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">{t('taxPayAndFile.jumlah-rp')}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t('taxPayAndFile.setor')}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t('taxPayAndFile.lapor')}</th>
                <th scope="col" className="py-2.5 pr-5 font-medium"><span className="sr-only">{t('taxPayAndFile.tindakan')}</span></th>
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
                    {r.paid ? <Pill tone="accent">{t('taxPayAndFile.disetor')} {fmt.date(r.paid)}</Pill> : <Pill tone="warning">{t('taxPayAndFile.belum-disetor')}</Pill>}
                    <div className="num mt-1 text-xs text-muted-foreground">{t('taxPayAndFile.batas')} {fmt.date(r.payDue)}{r.paid && !r.ntpn ? t('taxPayAndFile.ntpn-belum-dicatat') : ''}</div>
                  </td>
                  <td className="px-3 py-3">
                    {r.filed ? <Pill tone="accent">{t('taxPayAndFile.dilaporkan')} {fmt.date(r.filed)}</Pill> : <Pill tone="muted">{t('taxPayAndFile.belum-dilaporkan')}</Pill>}
                    <div className="num mt-1 text-xs text-muted-foreground">{t('taxPayAndFile.batas')} {fmt.date(r.fileDue)}</div>
                  </td>
                  <td className="py-3 pr-5 text-right">
                    <GuardedButton variant="outline" className="h-8" allowed={can('lock')} onClick={() => { setNtpn(''); setTried(false); setOpen(r); }}>{t('taxPayAndFile.catat-setoran')}</GuardedButton>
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
            <DialogTitle>{t('taxPayAndFile.catat-setoran')} {open?.tax}</DialogTitle>
            <DialogDescription>{t('taxPayAndFile.salin-ntpn-dari-bukti-penerimaan-negara-ca')}</DialogDescription>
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
              fakeSave(undefined, t('taxPayAndFile.setoran-akan-dicatat-di-riwayat-pajak'));
            }}
          >
            <Field label={t('taxPayAndFile.ntpn-16-karakter')} htmlFor="ntpn">
              <Input id="ntpn" value={ntpn} onChange={(e) => setNtpn(e.target.value.toUpperCase())} aria-invalid={tried && bad ? true : undefined} className="num h-9 bg-card" />
              {tried && bad && <p className="text-xs text-destructive">{t('taxPayAndFile.ntpn-harus-16-huruf-atau-angka-sekarang')} {ntpn.length} {t('taxPayAndFile.karakter')}</p>}
            </Field>
            <Field label={t('taxPayAndFile.tanggal-setor')} htmlFor="payment-date"><Input id="payment-date" type="date" defaultValue={open?.paid ?? '2027-01-14'} className="num h-9 bg-card" /></Field>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(null)}>{t('taxPayAndFile.batal')}</Button>
            <Button type="submit" form="settlement">{t('taxPayAndFile.catat-setoran')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
