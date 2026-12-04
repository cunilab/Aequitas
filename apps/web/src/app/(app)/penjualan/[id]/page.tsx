import { notFound } from 'next/navigation';
import { InvoiceDetail } from '@/components/invoice-detail';
import { invoiceById, invoices } from '@/lib/demo-data';

export const generateStaticParams = () => invoices.filter((i) => i.kind === 'penjualan').map((i) => ({ id: i.id }));

export default async function SalesInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const inv = invoiceById((await params).id);
  if (!inv || inv.kind !== 'penjualan') notFound();
  return <InvoiceDetail id={inv.id} />;
}
