import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { IBM_Plex_Sans } from 'next/font/google';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import './globals.css';

const plex = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex',
});

export const metadata: Metadata = {
  title: 'Aequitas — Pembukuan',
  description: 'Prototipe tampilan Aequitas',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={plex.variable}>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster theme="light" position="bottom-right" />
      </body>
    </html>
  );
}
