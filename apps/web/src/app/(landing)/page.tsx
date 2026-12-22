import { setRequestLocale } from 'next-intl/server';
import { Landing, landingMetadata } from '@/components/landing';

export function generateMetadata() {
  setRequestLocale('id');
  return landingMetadata();
}

export default function HomePage() {
  setRequestLocale('id');
  return <Landing />;
}
