import type { ReactNode } from 'react';
import messages from '../../../messages/en';
import { LandingRoot } from '@/components/landing-root';

export default function EnglishLayout({ children }: { children: ReactNode }) {
  return <LandingRoot locale="en" segment="en" messages={messages}>{children}</LandingRoot>;
}
