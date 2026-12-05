import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="num text-sm text-muted-foreground">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Halaman tidak ditemukan</h1>
      <p className="mt-2 max-w-[46ch] text-sm text-muted-foreground">
        Alamat ini tidak ada, atau entri yang Anda cari tidak ada di perusahaan ini. Periksa nomor entri lalu coba lagi.
      </p>
      <Link href="/dashboard" className={buttonVariants({ className: 'mt-6 h-9 px-3.5' })}>
        Kembali ke dasbor
      </Link>
    </main>
  );
}
