import { notFound } from 'next/navigation';
import { parties, partyById } from '@/lib/demo-data';
import { ContactDetail } from './contact-detail';

export const generateStaticParams = () => parties.filter((p) => p.kind !== 'other').map((p) => ({ id: p.id }));

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const party = partyById((await params).id);
  if (!party || party.kind === 'other') notFound();
  return <ContactDetail id={party.id} />;
}
