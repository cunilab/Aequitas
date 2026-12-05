import { Landing, landingMetadata } from '@/components/landing';

export const metadata = landingMetadata('id');

export default function HomePage() {
  return <Landing lang="id" />;
}
