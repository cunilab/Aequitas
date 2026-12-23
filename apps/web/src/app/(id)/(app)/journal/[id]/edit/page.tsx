'use client';

import { notFound, usePathname } from 'next/navigation';
import { LiveOrDemo } from '@/components/books-kit';
import { LiveJournalForm } from '../../draft-form';

// The demo has no draft editing: its drafts are fixed sample entries.
function NoDemoEdit() {
  return notFound();
}

export default function EditEntryPage() {
  const id = usePathname().split('/')[2];
  return <LiveOrDemo demo={<NoDemoEdit />} live={(companyId) => <LiveJournalForm key={id} companyId={companyId} draftId={id} />} />;
}
