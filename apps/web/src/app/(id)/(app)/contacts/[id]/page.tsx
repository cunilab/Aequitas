'use client';

import { notFound, usePathname } from 'next/navigation';
import { LiveOrDemo } from '@/components/books-kit';
import { partyById } from '@/lib/demo-data';
import { LiveContactDetail } from '../live';
import { ContactDetail } from './contact-detail';

function DemoContact({ id }: { id: string }) {
  const party = partyById(id);
  if (!party || party.kind === 'other') notFound();
  return <ContactDetail id={party.id} />;
}

// Live ids come from the API, so the route is not generated from the demo list. See journal/[id].
export default function ContactPage() {
  const id = usePathname().split('/')[2];
  return <LiveOrDemo demo={<DemoContact id={id} />} live={(companyId) => <LiveContactDetail key={id} companyId={companyId} id={id} />} />;
}
