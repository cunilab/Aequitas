'use client';

import { LiveOrDemo } from '@/components/books-kit';
import { ContactForm } from '../contact-form';
import { LiveContactForm } from '../live';

export default function NewContactPage() {
  return <LiveOrDemo demo={<ContactForm />} live={(companyId) => <LiveContactForm companyId={companyId} />} />;
}
