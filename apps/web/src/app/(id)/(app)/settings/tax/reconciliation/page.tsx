'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Choice } from '@/components/choice';
import { useDemo } from '@/components/demo-context';
import { EmptyState, Field, GuardedButton, PageHeader, Pill } from '@/components/kit';
import { LocalRuleBadge } from '@/components/rule-views';
import { appendTrail, useStore } from '@/lib/demo-store';
import { localRule, reconciliationItems } from '@/lib/tax-rules';
import { uiText } from '@/i18n/labels';
import { useTranslations } from 'next-intl';

export default function ReconciliationPage() {
  const t = useTranslations();
const DISPOSITIONS = [
  { value: 'official', label: t('settingsTaxReconciliation.ikuti-hasil-resmi-tidak-ada-koreksi') },
  { value: 'correction', label: t('settingsTaxReconciliation.koreksi-lewat-dokumen-terkait') },
  { value: 'assessment', label: t('settingsTaxReconciliation.catat-ketetapan-sanksi-sebagai-bukti') },
];

  const { company, can, fakeSave, actorId, role } = useDemo();
  const state = useStore().localRule;
  const [done, setDone] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<(typeof reconciliationItems)[number] | null>(null);
  const [form, setForm] = useState<{ disposition: string | null; evidence: string; reason: string }>({ disposition: null, evidence: '', reason: '' });
  const [tried, setTried] = useState(false);
  const items = company.hasData && state === 'superseded' ? reconciliationItems : [];
  const problem = !form.disposition ? t('settingsTaxReconciliation.pilih-penyelesaian') : form.disposition === 'correction' && form.evidence.trim().length < 3 ? t('settingsTaxReconciliation.sebut-dokumen') : form.reason.trim().length < 5 ? t('confirm.tulis-alasan-minimal-5-karakter') : null;
  const allowed = can('lock').ok ? { ok: true } : { ok: false, reason: t('settingsTaxReconciliation.hanya-penutup') };

  return (
    <>
      <PageHeader
        back={{ href: '/settings/tax', label: t('taxWithholdingSlips.pajak-pkp') }}
        title={t('settingsTaxReconciliation.perlu-rekonsiliasi')}
        description={t('settingsTaxReconciliation.selisih-antara-hasil-dengan-aturan-khusus-')}
      />
      {items.length === 0 ? (
        <div className="rounded-lg border bg-card">
          <EmptyState icon={CheckCircle2} title={t('settingsTaxReconciliation.tidak-ada-yang-perlu-direkonsiliasi')}>
            {t('settingsTaxReconciliation.daftar-ini-terisi-saat-aturan-resmi-mengga')} <Link href="/settings/tax/local-rules" className="text-primary hover:underline">{t('settingsTaxReconciliation.lihat-aturan-khusus-perusahaan')}</Link>.
          </EmptyState>
        </div>
      ) : (
        <div className="relative overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[920px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">{t('settingsTaxReconciliation.catatan')}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTaxReconciliation.dengan-aturan-khusus')}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTaxReconciliation.aturan-resmi')}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTaxReconciliation.status')}</th>
                <th scope="col" className="py-2.5 pr-5 font-medium"><span className="sr-only">{t('settingsTaxReconciliation.tindakan')}</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="border-b align-top last:border-b-0">
                  <td className="py-3 pl-5">
                    <span className="font-medium">{i.what}</span>
                    <span className="block text-xs text-muted-foreground"><span className="num">{i.id}</span>{t('settingsTaxReconciliation.dari')} <Link href={i.href} className="num text-primary hover:underline">{i.doc}</Link>. {uiText(t, i.note)}</span>
                    <span className="mt-1.5 block"><LocalRuleBadge /></span>
                  </td>
                  <td className="num px-3 py-3">{i.local}<span className="block text-xs text-muted-foreground">{localRule.id}</span></td>
                  <td className="num px-3 py-3 font-medium">{i.official}<span className="block text-xs font-normal text-muted-foreground">{t('settingsTaxReconciliation.kalender-pajak-2027')}</span></td>
                  <td className="px-3 py-3">{done[i.id] ? <><Pill tone="accent">{t('settingsTaxReconciliation.selesai')}</Pill><span className="mt-1 block max-w-[22ch] text-xs text-muted-foreground">{done[i.id]}</span></> : <Pill tone="warning">{t('settingsTaxReconciliation.perlu-rekonsiliasi')}</Pill>}</td>
                  <td className="py-3 pr-5 text-right">
                    {!done[i.id] && <GuardedButton variant="outline" className="h-8" allowed={allowed} onClick={() => { setTried(false); setForm({ disposition: null, evidence: '', reason: '' }); setOpen(i); }}>{t('settingsTaxReconciliation.selesaikan-rekonsiliasi')}</GuardedButton>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settingsTaxReconciliation.selesaikan-rekonsiliasi')}</DialogTitle>
            <DialogDescription>{open?.what}: {open?.local} {t('settingsTaxReconciliation.dengan-aturan-khusus-2')} {open?.official} {t('settingsTaxReconciliation.menurut-aturan-resmi-dokumen-asli-tidak-di')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label={t('settingsTaxReconciliation.penyelesaian')} htmlFor="disposition"><Choice id="disposition" value={form.disposition} onChange={(v) => setForm({ ...form, disposition: v })} options={DISPOSITIONS} /></Field>
            <Field label={t('settingsTaxReconciliation.bukti-atau-dokumen-koreksi')} htmlFor="evidence" hint={t('settingsTaxReconciliation.misalnya-ntpn-setoran-nomor-jurnal-penyesu')}><Input id="evidence" value={form.evidence} onChange={(e) => setForm({ ...form, evidence: e.target.value })} className="h-9 bg-card" /></Field>
            <Field label={t('settingsTaxReconciliation.alasan-dicatat-di-jejak-audit')} htmlFor="reconcile-reason"><Textarea id="reconcile-reason" rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="bg-card" /></Field>
            {tried && problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(null)}>{t('settingsTaxReconciliation.batal')}</Button>
            <Button
              onClick={() => {
                setTried(true);
                if (problem || !open) return;
                const label = DISPOSITIONS.find((d) => d.value === form.disposition)!.label;
                setDone({ ...done, [open.id]: label });
                appendTrail(company.id, { actor: actorId, role, action: 'SETTINGS', target: open.id, summary: t('settingsTaxReconciliation.rekonsiliasi-selesai', { p0: label, p1: form.evidence.trim() ? ` (${form.evidence.trim()})` : '' }), reason: form.reason.trim() });
                setOpen(null);
                fakeSave(undefined, t('settingsTaxReconciliation.rekonsiliasi-dicatat-di-jejak-audit'));
              }}
            >
              {t('settingsTaxReconciliation.selesaikan-rekonsiliasi')} </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
