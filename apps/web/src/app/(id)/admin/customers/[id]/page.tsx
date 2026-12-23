'use client';

import { usePathname } from 'next/navigation';
import { CustomerLive } from './live';

export default function CustomerPage() {
  const id = usePathname().split('/')[3];
  return <CustomerLive key={id} id={id} />;
}
