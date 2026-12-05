import { notFound } from 'next/navigation';
import { ruleById, ruleFamilies } from '@/lib/tax-rules';
import { RuleDetail } from './rule-detail';

export const generateStaticParams = () => ruleFamilies.map((f) => ({ id: f.id }));

export default async function TaxRulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ruleById(id)) notFound();
  return <RuleDetail id={id} />;
}
