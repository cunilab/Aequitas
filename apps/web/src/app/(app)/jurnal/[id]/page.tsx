import { notFound } from 'next/navigation';
import { entries, entryById } from '@/lib/demo-data';
import { EntryDetail } from './entry-detail';

export const generateStaticParams = () => entries.map((e) => ({ id: e.id }));

export default async function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const entry = entryById(id);
  if (!entry) notFound();
  return <EntryDetail id={entry.id} />;
}
