'use client';

import { use } from 'react';
import { notFound } from 'next/navigation';
import { LiveOrDemo } from '@/components/books-kit';
import { LiveJournalForm } from '../../draft-form';

// The demo has no draft editing: its drafts are fixed sample entries.
function NoDemoEdit() {
  return notFound();
}

export default function EditEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <LiveOrDemo demo={<NoDemoEdit />} live={(companyId) => <LiveJournalForm companyId={companyId} draftId={id} />} />;
}
