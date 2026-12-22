import { setRequestLocale } from 'next-intl/server';
import { Landing, landingMetadata } from '@/components/landing';

export function generateMetadata() {
  setRequestLocale('en');
  return landingMetadata();
}

export default function EnglishHomePage() {
  setRequestLocale('en');
  return <Landing />;
}
