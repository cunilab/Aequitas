import { notFound } from 'next/navigation';
import { customerById, customers } from '@/lib/demo-data';
import { CustomerDetail } from './customer-detail';

export const generateStaticParams = () => customers.map((c) => ({ id: c.id }));

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!customerById(id)) notFound();
  return <CustomerDetail id={id} />;
}
