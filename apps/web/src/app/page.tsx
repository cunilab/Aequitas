'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { entries, accountByCode } from '@/lib/demo-data';
import { num } from '@/lib/format';

const opening = entries[0];

export default function LandingPage() {
  const router = useRouter();
  return (
    <main className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex flex-col justify-between gap-12 px-6 py-8 sm:px-12 lg:py-12">
        <div className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
          <svg viewBox="0 0 24 24" className="size-6 text-primary" aria-hidden>
            <path d="M12 3v17M5 20h14M4 8h16" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            <path d="M4 8l-2.5 6h5L4 8zM20 8l-2.5 6h5L20 8z" fill="currentColor" opacity=".9" />
          </svg>
          Aequitas
        </div>

        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">Masuk ke pembukuan</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Jurnal, buku besar dan laporan SAK EMKM untuk usaha Anda, dalam Rupiah dan Bahasa Indonesia.
          </p>
          <form
            className="mt-8 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              router.push('/dasbor');
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="email" className="text-sm font-medium">Email</label>
              <Input id="email" type="email" autoComplete="email" defaultValue="budi@nusantarasolusi.co.id" className="h-10" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sandi" className="text-sm font-medium">Kata sandi</label>
              <Input id="sandi" type="password" autoComplete="current-password" defaultValue="contoh-sandi" className="h-10" />
            </div>
            <Button type="submit" className="h-10 w-full">Masuk</Button>
          </form>
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            Ini prototipe tampilan. Tidak ada akun sungguhan; tombol Masuk langsung membuka data contoh PT Nusantara Solusi Persada.
          </p>
        </div>

        <p className="text-xs text-muted-foreground">Pembukuan wajib dalam Bahasa Indonesia dan Rupiah (UU KUP Pasal 28).</p>
      </section>

      <section aria-label="Contoh jurnal" className="hidden items-center justify-center border-l bg-card px-12 lg:flex">
        <figure className="w-full max-w-md">
          <figcaption className="mb-5 text-sm text-muted-foreground">Setiap jurnal seimbang sebelum bisa diposting.</figcaption>
          <div className="rounded-lg border">
            <div className="flex items-baseline justify-between border-b px-5 py-3.5">
              <span className="num text-sm font-medium">{opening.id}</span>
              <span className="text-sm text-muted-foreground">1 Des 2026</span>
            </div>
            <table className="w-full text-sm">
              <caption className="sr-only">Baris jurnal {opening.id}</caption>
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th scope="col" className="px-5 py-2.5 text-left font-normal">Akun</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-normal">Debit</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-normal">Kredit</th>
                </tr>
              </thead>
              <tbody>
                {opening.lines.map((l) => (
                  <tr key={l.account} className="border-t">
                    <td className={l.credit ? 'py-3 pr-3 pl-10' : 'px-5 py-3'}>{accountByCode(l.account).name}</td>
                    <td className="num px-3 py-3 text-right">{l.debit ? num(l.debit) : ''}</td>
                    <td className="num px-5 py-3 text-right">{l.credit ? num(l.credit) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-center justify-between border-t bg-accent px-5 py-3 text-sm text-accent-foreground">
              <span className="font-medium">Seimbang</span>
              <span className="num">Rp {num(20_000_000)} = Rp {num(20_000_000)}</span>
            </div>
          </div>
        </figure>
      </section>
    </main>
  );
}
