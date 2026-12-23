'use client';

import { notFound, usePathname } from 'next/navigation';
import { LiveOrDemo } from '@/components/books-kit';
import { entryById } from '@/lib/demo-data';
import { LiveJournalDetail } from '../live';
import { EntryDetail } from './entry-detail';

function DemoEntry({ id }: { id: string }) {
  const entry = entryById(id);
  if (!entry) notFound();
  return <EntryDetail id={entry.id} />;
}

// Live ids come from the API, so the route is not generated from the demo list. The id is read from
// the address (a static build has one page, for the id `_`), and keys the screen so that one record
// never shows under another record's address.
export default function EntryPage() {
  const id = usePathname().split('/')[2];
  return <LiveOrDemo demo={<DemoEntry id={id} />} live={(companyId) => <LiveJournalDetail key={id} companyId={companyId} id={id} />} />;
}
