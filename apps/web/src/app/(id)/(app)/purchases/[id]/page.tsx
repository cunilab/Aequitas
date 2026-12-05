import { notFound } from 'next/navigation';
import { InvoiceDetail } from '@/components/invoice-detail';
import { invoiceById, invoices } from '@/lib/demo-data';

export const generateStaticParams = () => invoices.filter((i) => i.kind === 'purchases').map((i) => ({ id: i.id }));

export default async function PurchaseBillPage({ params }: { params: Promise<{ id: string }> }) {
  const inv = invoiceById((await params).id);
  if (!inv || inv.kind !== 'purchases') notFound();
  return <InvoiceDetail id={inv.id} />;
}
