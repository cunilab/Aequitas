'use client';

import { notFound, usePathname } from 'next/navigation';
import { LiveOrDemo } from '@/components/books-kit';
import { partyById } from '@/lib/demo-data';
import { ContactForm } from '../../contact-form';
import { LiveContactForm } from '../../live';

function DemoEdit({ id }: { id: string }) {
  const party = partyById(id);
  if (!party) notFound();
  return <ContactForm party={party} />;
}

export default function EditContactPage() {
  const id = usePathname().split('/')[2];
  return <LiveOrDemo demo={<DemoEdit id={id} />} live={(companyId) => <LiveContactForm key={id} companyId={companyId} id={id} />} />;
}
