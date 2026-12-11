'use client';

import { use } from 'react';
import { notFound } from 'next/navigation';
import { LiveOrDemo } from '@/components/books-kit';
import { partyById } from '@/lib/demo-data';
import { ContactForm } from '../../contact-form';
import { LiveContactForm } from '../../live';

function DemoEdit({ id }: { id: string }) {
  const party = partyById(id);
  if (!party) notFound();
  return <ContactForm party={party} />;
}

export default function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <LiveOrDemo demo={<DemoEdit id={id} />} live={(companyId) => <LiveContactForm companyId={companyId} id={id} />} />;
}
