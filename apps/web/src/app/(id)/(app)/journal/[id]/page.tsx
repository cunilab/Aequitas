'use client';

import { use } from 'react';
import { notFound } from 'next/navigation';
import { LiveOrDemo } from '@/components/books-kit';
import { entryById } from '@/lib/demo-data';
import { LiveJournalDetail } from '../live';
import { EntryDetail } from './entry-detail';

function DemoEntry({ id }: { id: string }) {
  const entry = entryById(id);
  if (!entry) notFound();
  return <EntryDetail id={entry.id} />;
}

// Live ids come from the API, so the route is not generated from the demo list.
export default function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <LiveOrDemo demo={<DemoEntry id={id} />} live={(companyId) => <LiveJournalDetail companyId={companyId} id={id} />} />;
}
