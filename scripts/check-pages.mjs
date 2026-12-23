// Which file worker.mjs serves for an address (apps/web/page-files.mjs), and which addresses it redirects.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { pageFile, redirectFor } = await import(pathToFileURL(path.join(root, 'apps/web/page-files.mjs')).href);
const uuid = '11111111-2222-4333-8444-555555555555';

// [address, cookie, language build, file in it]
for (const [address, cookie, locale, file] of [
  // The landing pages have one language each, whatever the cookie, for the page and for its client files.
  ['/', 'en', 'id', '/index.html'],
  ['/en', 'id', 'en', '/en.html'],
  ['/index.txt', 'en', 'id', '/index.txt'],
  ['/en.txt', 'id', 'en', '/en.txt'],
  ['/en/__next.en.__PAGE__.txt', 'id', 'en', '/en/__next.en.__PAGE__.txt'],
  ['/__next._tree.txt', 'en', 'id', '/__next._tree.txt'],
  // Every other page follows the cookie, its client files too.
  ['/dashboard', 'en', 'en', '/dashboard.html'],
  ['/dashboard', undefined, 'id', '/dashboard.html'],
  ['/dashboard', 'xx', 'id', '/dashboard.html'],
  ['/dashboard.txt', 'en', 'en', '/dashboard.txt'],
  ['/dashboard/__next._full.txt', 'en', 'en', '/dashboard/__next._full.txt'],
  // Ids.
  [`/journal/${uuid}`, 'id', 'id', '/journal/_.html'],
  [`/journal/${uuid}/edit`, 'en', 'en', '/journal/_/edit.html'],
  [`/journal/${uuid}.txt`, 'en', 'en', '/journal/_.txt'],
  [`/journal/${uuid}/edit.txt`, 'id', 'id', '/journal/_/edit.txt'],
  [`/journal/${uuid}/__next.!KGlkKQ.journal.$d$id.__PAGE__.txt`, 'id', 'id', '/journal/_/__next.!KGlkKQ.journal.$d$id.__PAGE__.txt'],
  [`/journal/${uuid}/edit/__next._tree.txt`, 'id', 'id', '/journal/_/edit/__next._tree.txt'],
  [`/contacts/${uuid}/edit`, 'id', 'id', '/contacts/_/edit.html'],
  [`/admin/customers/${uuid}`, 'id', 'id', '/admin/customers/_.html'],
  // A malformed id reaches the page, which shows what the API answers.
  ['/journal/zzz', 'id', 'id', '/journal/_.html'],
  ['/journal/a%2Fb', 'id', 'id', '/journal/_.html'],
  ['/journal/a.b', 'id', 'id', '/journal/_.html'],
  ['/journal/newer', 'id', 'id', '/journal/_.html'],
  // `new` is its own page.
  ['/journal/new', 'id', 'id', '/journal/new.html'],
  ['/journal/new.txt', 'id', 'id', '/journal/new.txt'],
  ['/contacts/new/__next._tree.txt', 'id', 'id', '/contacts/new/__next._tree.txt'],
  ['/admin/customers/new', 'id', 'id', '/admin/customers/new.html'],
  // Files of the list page, not an id.
  ['/journal/__next._tree.txt', 'id', 'id', '/journal/__next._tree.txt'],
  ['/contacts/__next.!KGlkKQ.!KGFwcCk.contacts.__PAGE__.txt', 'id', 'id', '/contacts/__next.!KGlkKQ.!KGFwcCk.contacts.__PAGE__.txt'],
  ['/admin/customers/__next._full.txt', 'id', 'id', '/admin/customers/__next._full.txt'],
  // Not id routes, and addresses with no page: the file does not exist, so the answer is 404.
  ['/journal', 'id', 'id', '/journal.html'],
  ['/journal/x/y', 'id', 'id', '/journal/x/y.html'],
  ['/sales/zzz', 'id', 'id', '/sales/zzz.html'],
  ['/en/nope', 'id', 'en', '/en/nope.html'],
  ['/favicon.ico', 'id', 'id', '/favicon.ico.html'],
]) {
  assert.deepEqual(pageFile(address, cookie), { locale, file }, `${address} with cookie ${cookie}`);
}

for (const [address, to] of [
  ['/reports', '/reports/financial-position'],
  ['/login/', '/login'],
  ['/en/', '/en'],
  ['//dashboard', '/dashboard'],
  ['/journal//x', '/journal/x'],
  // Never a protocol-relative address, which a browser would read as another host.
  ['//evil.example/', '/evil.example'],
  ['/', null],
  ['/login', null],
  ['/reports/notes', null],
  ['/reports.txt', null],
]) {
  assert.equal(redirectFor(address), to, address);
}
console.log('page file checks passed');
