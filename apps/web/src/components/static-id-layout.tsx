import type { ReactNode } from 'react';

// Ids come from the API, so a static build has one page for all of them, under the id `_`.
export const generateStaticParams = () => [{ id: '_' }];

export default function StaticIdLayout({ children }: { children: ReactNode }) {
  return children;
}
