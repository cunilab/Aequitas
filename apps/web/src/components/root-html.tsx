import type { ReactNode } from 'react';
import { IBM_Plex_Sans } from 'next/font/google';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import '@/app/globals.css';

const plex = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex',
});

/** Shared <html> shell for the two root layouts: (id) for Indonesian routes, en for English. */
export function RootHtml({ lang, children }: { lang: 'id' | 'en'; children: ReactNode }) {
  return (
    <html lang={lang} className={plex.variable}>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster theme="light" position="bottom-right" />
      </body>
    </html>
  );
}
