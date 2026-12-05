import { notFound } from 'next/navigation';
import { taxDocById, taxDocuments } from '@/lib/demo-data';
import { TaxDetail } from './tax-detail';

export const generateStaticParams = () => taxDocuments.map((d) => ({ id: d.id }));

export default async function TaxDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = taxDocById(id);
  if (!doc) notFound();
  return <TaxDetail id={doc.id} />;
}
