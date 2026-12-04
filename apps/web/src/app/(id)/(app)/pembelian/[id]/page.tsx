import { notFound } from 'next/navigation';
import { InvoiceDetail } from '@/components/invoice-detail';
import { invoiceById, invoices } from '@/lib/demo-data';

export const generateStaticParams = () => invoices.filter((i) => i.kind === 'pembelian').map((i) => ({ id: i.id }));

export default async function PurchaseBillPage({ params }: { params: Promise<{ id: string }> }) {
  const inv = invoiceById((await params).id);
  if (!inv || inv.kind !== 'pembelian') notFound();
  return <InvoiceDetail id={inv.id} />;
}
