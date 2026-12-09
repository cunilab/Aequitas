import Link from 'next/link';

export default function DocsHomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8">
      <h1 className="text-2xl font-semibold">Aequitas technical docs</h1>
      <p className="mt-2 text-sm opacity-75">Clarity through balance.</p>
      <Link className="mt-4 underline" href="/dev-docs">
        Open Documentation
      </Link>
    </main>
  );
}
