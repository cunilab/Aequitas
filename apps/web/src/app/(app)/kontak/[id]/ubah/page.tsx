import { notFound } from 'next/navigation';
import { parties, partyById } from '@/lib/demo-data';
import { ContactForm } from '../../contact-form';

export const generateStaticParams = () => parties.filter((p) => p.kind !== 'lainnya').map((p) => ({ id: p.id }));

export default async function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const party = partyById((await params).id);
  if (!party) notFound();
  return <ContactForm party={party} />;
}
