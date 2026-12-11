'use client';

import { use } from 'react';
import { notFound } from 'next/navigation';
import { LiveOrDemo } from '@/components/books-kit';
import { partyById } from '@/lib/demo-data';
import { LiveContactDetail } from '../live';
import { ContactDetail } from './contact-detail';

function DemoContact({ id }: { id: string }) {
  const party = partyById(id);
  if (!party || party.kind === 'other') notFound();
  return <ContactDetail id={party.id} />;
}

// Live ids come from the API, so the route is not generated from the demo list.
export default function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <LiveOrDemo demo={<DemoContact id={id} />} live={(companyId) => <LiveContactDetail companyId={companyId} id={id} />} />;
}
