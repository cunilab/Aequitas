// Builds the web app as plain files, once per language, into the folder the Worker's assets come from:
//   .open-next/assets/_next, icon.svg      shared by both languages
//   .open-next/assets/cdn-cgi/pages/<id|en> the pages, read by worker.mjs only
// The folder keeps its old name so that the workflows, .gitignore and the smoke test stay as they are.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(web, '.open-next/assets');
const out = path.join(web, 'out');
// One id for both builds: Next reloads the whole page when the language switch meets another build id.
const buildId = randomBytes(10).toString('hex');

const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)));

function fail(message) {
  console.error(`build-pages: ${message}`);
  process.exit(1);
}

/** Every page of the app, as the .html file a build must hold. Demo ids are not listed: Next names them. */
function expectedPages() {
  return files(path.join(web, 'src/app'))
    .filter((file) => path.basename(file) === 'page.tsx')
    .map((file) => path.dirname(file).split(path.sep).filter((part) => part !== '.' && !part.startsWith('(')).join('/'))
    .map((route) => route.replace(/^(journal|contacts|admin\/customers)\/\[id\]/, '$1/_'))
    .filter((route) => !route.includes('['))
    .map((route) => `${route || 'index'}.html`);
}

rmSync(path.join(web, '.open-next'), { recursive: true, force: true });
for (const locale of ['id', 'en']) {
  rmSync(out, { recursive: true, force: true });
  const build = spawnSync('next', ['build'], {
    cwd: web,
    encoding: 'utf8',
    env: { ...process.env, AEQUITAS_STATIC_LOCALE: locale, AEQUITAS_BUILD_ID: buildId },
  });
  process.stdout.write(build.stdout ?? '');
  process.stderr.write(build.stderr ?? '');
  if (build.status !== 0) fail(`next build (${locale}) failed`);
  // Next only logs this and carries on, with a page that was not made for the language.
  if (`${build.stdout}${build.stderr}`.includes("couldn't be rendered statically")) fail(`a page (${locale}) read the request`);

  const target = path.join(assets, 'cdn-cgi/pages', locale);
  for (const file of files(out)) {
    const shared = file.startsWith(`_next${path.sep}`) || file === 'icon.svg';
    const to = path.join(shared ? assets : target, file);
    if (shared && existsSync(to)) {
      if (!readFileSync(to).equals(readFileSync(path.join(out, file)))) fail(`the two builds differ in ${file}`);
      continue;
    }
    mkdirSync(path.dirname(to), { recursive: true });
    cpSync(path.join(out, file), to);
  }

  for (const page of [...expectedPages(), '404.html']) {
    if (!existsSync(path.join(target, page))) fail(`${locale} has no ${page}`);
  }
  // `/` is served from `id` only and `/en` from `en` only, so the other copy is never read.
  const unused = locale === 'id' ? 'en.html' : 'index.html';
  for (const file of files(target)) {
    if (!file.endsWith('.html') || file === unused) continue;
    const lang = readFileSync(path.join(target, file), 'utf8').match(/<html[^>]*\blang="([a-z]+)"/)?.[1];
    if (lang !== locale) fail(`${locale}/${file} has lang="${lang}"`);
  }
  // worker.mjs maps every other name under these routes to `_`, so a new fixed page there needs a rule.
  for (const route of ['journal', 'contacts', 'admin/customers']) {
    const names = readdirSync(path.join(target, route)).filter((name) => name.endsWith('.html')).sort();
    if (names.join() !== '_.html,new.html') fail(`${route} holds ${names.join(', ')}; worker.mjs expects only _ and new`);
  }
}
rmSync(out, { recursive: true, force: true });

const all = files(assets);
const bytes = all.reduce((sum, file) => sum + statSync(path.join(assets, file)).size, 0);
console.log(`build-pages: ${all.length} files, ${(bytes / 1024 / 1024).toFixed(1)} MiB`);
// Workers Free takes 20,000 files.
if (all.length > 20000) fail('too many files for Workers assets');
