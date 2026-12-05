import { notFound } from 'next/navigation';
import { paymentById, payments } from '@/lib/demo-data';
import { PaymentDetail } from './payment-detail';

export const generateStaticParams = () => payments.map((p) => ({ id: p.id }));

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const p = paymentById((await params).id);
  if (!p) notFound();
  return <PaymentDetail id={p.id} />;
}
