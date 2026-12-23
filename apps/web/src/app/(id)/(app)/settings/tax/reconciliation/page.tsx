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
  { value: 'official', label: t('settingsTaxReconciliation.followOfficialResultNoAdjustment') },
  { value: 'correction', label: t('settingsTaxReconciliation.correctThroughRelatedDocument') },
  { value: 'assessment', label: t('settingsTaxReconciliation.recordPenaltyAssessmentEvidence') },
];

  const { company, can, fakeSave, actorId, role } = useDemo();
  const state = useStore().localRule;
  const [done, setDone] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<(typeof reconciliationItems)[number] | null>(null);
  const [form, setForm] = useState<{ disposition: string | null; evidence: string; reason: string }>({ disposition: null, evidence: '', reason: '' });
  const [tried, setTried] = useState(false);
  const items = company.hasData && state === 'superseded' ? reconciliationItems : [];
  const problem = !form.disposition ? t('settingsTaxReconciliation.chooseADisposition') : form.disposition === 'correction' && form.evidence.trim().length < 3 ? t('settingsTaxReconciliation.nameTheLinkedCorrectionDocument') : form.reason.trim().length < 5 ? t('confirm.writeReasonLeast5Characters') : null;
  const allowed = can('lock').ok ? { ok: true } : { ok: false, reason: t('settingsTaxReconciliation.onlyCloserResolvesReconciliationPosted') };

  return (
    <>
      <PageHeader
        back={{ href: '/settings/tax', label: t('taxWithholdingSlips.taxPkp') }}
        title={t('settingsTaxReconciliation.needsReconciliation')}
        description={t('settingsTaxReconciliation.theDifferenceBetweenCompanyEmergency')}
      />
      {items.length === 0 ? (
        <div className="rounded-lg border bg-card">
          <EmptyState icon={CheckCircle2} title={t('settingsTaxReconciliation.nothingNeedsReconciliation')}>
            {t('settingsTaxReconciliation.thisListFillsOfficialRule')} <Link href="/settings/tax/local-rules" className="text-primary hover:underline">{t('settingsTaxReconciliation.viewTheCompanyEmergencyRule')}</Link>.
          </EmptyState>
        </div>
      ) : (
        <div className="relative overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[920px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2.5 pl-5 font-medium">{t('settingsTaxReconciliation.note')}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTaxReconciliation.withTheEmergencyRule')}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTaxReconciliation.officialRule')}</th>
                <th scope="col" className="px-3 py-2.5 font-medium">{t('settingsTaxReconciliation.status')}</th>
                <th scope="col" className="py-2.5 pr-5 font-medium"><span className="sr-only">{t('settingsTaxReconciliation.action')}</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="border-b align-top last:border-b-0">
                  <td className="py-3 pl-5">
                    <span className="font-medium">{i.what}</span>
                    <span className="block text-xs text-muted-foreground"><span className="num">{i.id}</span>{t('settingsTaxReconciliation.fromCommaPrefix')} <Link prefetch={false} href={i.href} className="num text-primary hover:underline">{i.doc}</Link>. {uiText(t, i.note)}</span>
                    <span className="mt-1.5 block"><LocalRuleBadge /></span>
                  </td>
                  <td className="num px-3 py-3">{i.local}<span className="block text-xs text-muted-foreground">{localRule.id}</span></td>
                  <td className="num px-3 py-3 font-medium">{i.official}<span className="block text-xs font-normal text-muted-foreground">{t('settingsTaxReconciliation.taxCalendar2027')}</span></td>
                  <td className="px-3 py-3">{done[i.id] ? <><Pill tone="accent">{t('settingsTaxReconciliation.done')}</Pill><span className="mt-1 block max-w-[22ch] text-xs text-muted-foreground">{done[i.id]}</span></> : <Pill tone="warning">{t('settingsTaxReconciliation.needsReconciliation')}</Pill>}</td>
                  <td className="py-3 pr-5 text-right">
                    {!done[i.id] && <GuardedButton variant="outline" className="h-8" allowed={allowed} onClick={() => { setTried(false); setForm({ disposition: null, evidence: '', reason: '' }); setOpen(i); }}>{t('settingsTaxReconciliation.finishTheReconciliation')}</GuardedButton>}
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
            <DialogTitle>{t('settingsTaxReconciliation.finishTheReconciliation')}</DialogTitle>
            <DialogDescription>{open?.what}: {open?.local} {t('settingsTaxReconciliation.withEmergencyRuleClause')} {open?.official} {t('settingsTaxReconciliation.underOfficialRuleOriginalDocument')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field label={t('settingsTaxReconciliation.settlement')} htmlFor="disposition"><Choice id="disposition" value={form.disposition} onChange={(v) => setForm({ ...form, disposition: v })} options={DISPOSITIONS} /></Field>
            <Field label={t('settingsTaxReconciliation.evidenceOrTheCorrectingDocument')} htmlFor="evidence" hint={t('settingsTaxReconciliation.forExamplePaymentNtpnAdjustment')}><Input id="evidence" value={form.evidence} onChange={(e) => setForm({ ...form, evidence: e.target.value })} className="h-9 bg-card" /></Field>
            <Field label={t('settingsTaxReconciliation.reasonRecordedAuditTrail')} htmlFor="reconcile-reason"><Textarea id="reconcile-reason" rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="bg-card" /></Field>
            {tried && problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(null)}>{t('settingsTaxReconciliation.cancel')}</Button>
            <Button
              onClick={() => {
                setTried(true);
                if (problem || !open) return;
                const label = DISPOSITIONS.find((d) => d.value === form.disposition)!.label;
                setDone({ ...done, [open.id]: label });
                appendTrail(company.id, { actor: actorId, role, action: 'SETTINGS', target: open.id, summary: t('settingsTaxReconciliation.reconciliationFinishedLabelEvidencesuffix', { label: label, evidenceSuffix: form.evidence.trim() ? ` (${form.evidence.trim()})` : '' }), reason: form.reason.trim() });
                setOpen(null);
                fakeSave(undefined, t('settingsTaxReconciliation.theReconciliationRecordedAuditTrail'));
              }}
            >
              {t('settingsTaxReconciliation.finishTheReconciliation')} </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
