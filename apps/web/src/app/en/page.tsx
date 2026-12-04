import { Landing, landingMetadata } from '@/components/landing';

export const metadata = landingMetadata('en');

export default function EnglishHomePage() {
  return <Landing lang="en" />;
}
