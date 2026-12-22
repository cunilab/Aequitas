import type { ReactNode } from 'react';
import messages from '../../../messages/id';
import { LandingRoot } from '@/components/landing-root';

export default function IndonesianLandingLayout({ children }: { children: ReactNode }) {
  return <LandingRoot locale="id" segment="(landing)" messages={messages}>{children}</LandingRoot>;
}
