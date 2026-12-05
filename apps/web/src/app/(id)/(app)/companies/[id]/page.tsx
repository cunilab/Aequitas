import { notFound } from 'next/navigation';
import { companies } from '@/lib/demo-data';
import { CompanyDetail } from './company-detail';

export const generateStaticParams = () => companies.map((c) => ({ id: c.id }));

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const company = companies.find((c) => c.id === id);
  if (!company) notFound();
  return <CompanyDetail id={company.id} />;
}
