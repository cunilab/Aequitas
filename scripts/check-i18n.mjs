import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const messages = path.join(root, 'apps/web/messages');
const failures = [];

function fail(message) {
  failures.push(message);
}

function walk(value, prefix, out) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) walk(child, prefix ? `${prefix}.${key}` : key, out);
    return;
  }
  if (typeof value === 'string') out.set(prefix, value);
}

function load(locale) {
  const file = path.join(messages, locale, 'index.ts');
  const source = readFileSync(file, 'utf8');
  const names = [...source.matchAll(/import (\w+) from '\.\/([^']+)\.json'/g)];
  const tree = {};
  for (const [, name, fileName] of names) {
    tree[name] = JSON.parse(readFileSync(path.join(messages, locale, `${fileName}.json`), 'utf8'));
  }
  const flat = new Map();
  walk(tree, '', flat);
  return flat;
}

function placeholders(message) {
  const found = new Set();
  const text = message.replace(/''/g, '');
  for (const match of text.matchAll(/\{(\w+)(?:[,}])/g)) found.add(match[1]);
  return [...found].sort().join(',');
}

const TERMS = [
  'PPh 4(2)', 'PPh 21', 'PPh 23', 'PPh 26', 'SAK EMKM', 'SAK EP', 'e-Faktur', 'e-Bupot', 'Non-PKP',
  'Aequitas', 'Coretax', 'SPPKP', 'NTPN', 'NITKU', 'NPWP', 'PPN', 'DJP', 'DPP', 'NIK', 'PKP',
  'Email', 'Bank', 'Debit', 'Status', 'Admin', 'Auditor', 'Operator', 'Platform', 'CSV', 'PDF', 'MFA', 'No.', 'Rp', 'Demo',
  'Kas', 'Close', 'Faktur pajak', 'Total', 'Parameter', 'Label', 'Target', 'Menu',
];

function termsOnly(value) {
  let rest = value.replace(/\{[^{}]+\}/g, '');
  for (const term of TERMS) rest = rest.split(term).join('');
  return !/[A-Za-zÀ-ÿ]/.test(rest);
}

const id = load('id');
const en = load('en');
for (const key of id.keys()) if (!en.has(key)) fail(`missing en key ${key}`);
for (const key of en.keys()) if (!id.has(key)) fail(`missing id key ${key}`);
for (const key of id.keys()) {
  if (!en.has(key)) continue;
  if (placeholders(id.get(key)) !== placeholders(en.get(key))) {
    fail(`ICU mismatch ${key}: id {${placeholders(id.get(key))}} en {${placeholders(en.get(key))}}`);
  }
}

const allow = new Set(JSON.parse(readFileSync(path.join(messages, 'allow-identical.json'), 'utf8')));
for (const key of id.keys()) {
  if (!en.has(key) || id.get(key) !== en.get(key)) continue;
  if (allow.has(key) || termsOnly(id.get(key)) || /^[\s,:v0-9A-Za-z./()-]*$/.test(id.get(key)) && id.get(key).length <= 12 && !/[a-z]{3,}/.test(id.get(key))) continue;
  fail(`identical ${key}: ${id.get(key)}`);
}

function filesUnder(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) filesUnder(full, out);
    else if (name.endsWith('.ts') || name.endsWith('.tsx')) out.push(full);
  }
  return out;
}
const corpus = filesUnder(path.join(root, 'apps/web/src')).map((file) => readFileSync(file, 'utf8')).join('\n');
for (const key of id.keys()) {
  if (key.startsWith('errors.')) continue;
  if (corpus.includes(`'${key}'`) || corpus.includes(`"${key}"`)) continue;
  const dot = key.indexOf('.');
  const ns = key.slice(0, dot);
  const rest = key.slice(dot + 1);
  const namespaced = (corpus.includes(`useTranslations('${ns}')`) || corpus.includes(`getTranslations('${ns}')`))
    && (corpus.includes(`t('${rest}')`) || corpus.includes(`t("${rest}")`));
  if (namespaced) continue;
  // Landing lists are rendered with t(`features.items.${i}.title`).
  const indexed = key.startsWith('landing.') && corpus.includes(key.slice('landing.'.length).replace(/\.\d+\./g, '.${i}.'));
  if (indexed) continue;
  fail(`unused ${key}`);
}

// Client components get only the namespaces listed for their `app/` folder (src/i18n/client-messages.tsx).
// A missing one would show a raw key, so the list is derived from the imports and compared here.
const src = path.join(root, 'apps/web/src');
const appDir = path.join(src, 'app');
const namespaceList = path.join(src, 'i18n/client-namespaces.json');
const namespaces = [...new Set([...id.keys()].map((key) => key.slice(0, key.indexOf('.'))))].sort();
const names = namespaces.join('|');
const keyRefs = new RegExp(`['"\`](${names})\\.[\\w$]|useTranslations\\(['"](${names})['".]`, 'g');

function importedFile(from, spec) {
  const base = spec.startsWith('@/') ? path.join(src, spec.slice(2))
    : spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : null;
  return base && [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]
    .find((file) => /\.tsx?$/.test(file) && existsSync(file));
}

/** Namespaces named by the client code reachable from `file`. Server code translates on the server. */
function clientNamespaces(file, inClient, found, seen) {
  const source = readFileSync(file, 'utf8');
  const client = inClient || source.startsWith("'use client'");
  if (seen.has(file + client)) return found;
  seen.add(file + client);
  // A server file can still hand a key to a client component, so only its own t('…') calls are dropped.
  const refs = client ? source : source.replace(/\bt\(\s*['"`][^'"`]*['"`]/g, '');
  for (const match of refs.matchAll(keyRefs)) found.add(match[1] ?? match[2]);
  for (const match of source.matchAll(/^(?!import type)(?:import|export)\b[^'";]*?['"]([^'"]+)['"]|\bimport\(['"]([^'"]+)['"]\)/gm)) {
    const next = importedFile(file, match[1] ?? match[2]);
    if (next) clientNamespaces(next, client, found, seen);
  }
  return found;
}

const appFiles = filesUnder(appDir);
const folder = (file) => path.relative(appDir, path.dirname(file));
const providers = new Set();
for (const file of appFiles) {
  const declared = readFileSync(file, 'utf8').match(/(?:messagesLayout\(|segment=|pickMessages\(\w+, )['"]([^'"]+)['"]/);
  if (!declared) continue;
  if (declared[1] !== folder(file)) fail(`message segment '${declared[1]}' is declared in app/${folder(file)}`);
  providers.add(folder(file));
}
const provider = (dir) => (providers.has(dir) ? dir : dir === '.' || !dir ? null : provider(path.dirname(dir)));
const needed = new Map([...providers].map((dir) => [dir, new Set()]));
for (const file of appFiles) {
  if (!/\/(page|layout|not-found|template|error|loading|default)\.tsx$/.test(file)) continue;
  const found = clientNamespaces(file, false, new Set(), new Set());
  const owner = provider(folder(file));
  if (owner) found.forEach((name) => needed.get(owner).add(name));
  else if (found.size) fail(`app/${path.relative(appDir, file)} needs [${[...found]}] and no layout above it provides messages`);
}
const expected = {};
for (const dir of [...providers].sort()) {
  const inherited = new Set(Object.keys(expected).filter((up) => dir.startsWith(`${up}/`)).flatMap((up) => expected[up]));
  expected[dir] = [...needed.get(dir)].filter((name) => !inherited.has(name)).sort();
}
const listed = existsSync(namespaceList) ? JSON.parse(readFileSync(namespaceList, 'utf8')) : {};
if (process.argv.includes('--write')) {
  writeFileSync(namespaceList, `${JSON.stringify(expected, null, 2)}\n`);
} else {
  for (const dir of new Set([...Object.keys(expected), ...Object.keys(listed)])) {
    const want = expected[dir] ?? [];
    const have = listed[dir] ?? [];
    const missing = want.filter((name) => !have.includes(name));
    const extra = have.filter((name) => !want.includes(name));
    if (missing.length || extra.length || !expected[dir] !== !listed[dir]) {
      fail(`client messages for app/${dir}: missing [${missing}] extra [${extra}]. Run: node scripts/check-i18n.mjs --write`);
    }
  }
}

let changed = [];
let guideBase = '';
try {
  guideBase = execSync('git merge-base origin/main HEAD', { cwd: root, encoding: 'utf8' }).trim();
  changed = execSync('git diff --name-only origin/main...HEAD -- apps/docs/content/docs', { cwd: root, encoding: 'utf8' })
    .trim().split('\n').filter(Boolean);
} catch {
  fail('could not diff docs against origin/main');
}
const docs = changed.filter((file) => !file.includes('/development/'));
const pair = new Set(docs);
for (const file of docs) {
  if (file.endsWith('.id.mdx')) {
    const other = file.replace(/\.id\.mdx$/, '.mdx');
    if (!pair.has(other)) fail(`Indonesian guide changed without its English pair: ${file}`);
  } else if (file.endsWith('.mdx')) {
    const other = file.replace(/\.mdx$/, '.id.mdx');
    if (pair.has(other)) continue;
    // The English URL migration needs no Indonesian wording or link changes.
    const previous = execFileSync('git', ['ls-tree', guideBase, '--', file], { cwd: root, encoding: 'utf8' });
    if (previous && execFileSync('git', ['ls-tree', 'HEAD', '--', file], { cwd: root, encoding: 'utf8' })) {
      const old = execFileSync('git', ['show', `${guideBase}:${file}`], { cwd: root, encoding: 'utf8' });
      const current = execFileSync('git', ['show', `HEAD:${file}`], { cwd: root, encoding: 'utf8' });
      if (old.replaceAll('/docs/user-guide', '/docs/en/user-guide') === current) continue;
    }
    fail(`English guide changed without its Indonesian pair: ${file}`);
  }
}

const { deviceParts } = await import(pathToFileURL(path.join(root, 'apps/web/src/lib/device-label.ts')).href);
const { localeCookiePush } = await import(pathToFileURL(path.join(root, 'apps/web/src/i18n/locale-sync.ts')).href);
const { pickLocale, writeLocaleCookie } = await import(pathToFileURL(path.join(root, 'apps/web/src/i18n/locale-shared.ts')).href);
const { persistLocale } = await import(pathToFileURL(path.join(root, 'apps/web/src/i18n/persist-locale.ts')).href);
const chromeMac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const edgeWin = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const safariIphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const firefoxLinux = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';
try {
  assert.deepEqual(deviceParts(chromeMac), { browser: 'Chrome', os: 'macOS' });
  assert.deepEqual(deviceParts(edgeWin), { browser: 'Edge', os: 'Windows' });
  assert.deepEqual(deviceParts(safariIphone), { browser: 'Safari', os: 'iOS' });
  assert.deepEqual(deviceParts(firefoxLinux), { browser: 'Firefox', os: 'Linux' });
  assert.equal(deviceParts('unknown'), null);
  assert.equal(deviceParts(''), null);
  assert.deepEqual(localeCookiePush('id', 'id', 'en'), { seen: 'id', push: null });
  assert.deepEqual(localeCookiePush(null, 'en', 'id'), { seen: 'en', push: 'en' });
  assert.deepEqual(localeCookiePush(null, 'id', 'id'), { seen: 'id', push: null });
} catch (error) {
  fail(`device label: ${error instanceof Error ? error.message : error}`);
}

try {
  assert.equal(pickLocale('/', 'en'), 'id');
  assert.equal(pickLocale('/en', 'id'), 'en');
  assert.equal(pickLocale('/dashboard', 'en'), 'en');
  assert.equal(pickLocale('/dashboard', 'xx'), 'id');
  assert.equal(pickLocale('/dashboard', undefined), 'id');
  // The profile changes after the first sync: it is pushed once more, then stays quiet.
  const first = localeCookiePush(null, 'id', 'id');
  const changedProfile = localeCookiePush(first.seen, 'en', 'id');
  assert.deepEqual(changedProfile, { seen: 'en', push: 'en' });
  assert.deepEqual(localeCookiePush(changedProfile.seen, 'en', 'id'), { seen: 'en', push: null });

  // The switch shows its error toast when persistLocale rejects.
  const cookieWrites = [];
  const write = (locale) => cookieWrites.push(locale);
  const refused = async () => { throw Object.assign(new Error('refused'), { code: 'unavailable' }); };
  const offline = async () => { throw Object.assign(new Error('offline'), { code: 'offline' }); };
  await assert.rejects(persistLocale('en', true, refused, write), /refused/);
  assert.equal(cookieWrites.length, 0, 'a failed profile save must not change the page language');
  await persistLocale('en', true, offline, write);
  await persistLocale('id', false, refused, write);
  assert.deepEqual(cookieWrites, ['en', 'id']);

  // The cookie keeps its name, path, one year, SameSite, and Secure in production only.
  const realMode = process.env.NODE_ENV;
  try {
    globalThis.document = {};
    delete process.env.NODE_ENV;
    writeLocaleCookie('en');
    assert.equal(document.cookie, 'aequitas_locale=en; Path=/; Max-Age=31536000; SameSite=Lax');
    process.env.NODE_ENV = 'production';
    writeLocaleCookie('id');
    assert.equal(document.cookie, 'aequitas_locale=id; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
  } finally {
    delete globalThis.document;
    if (realMode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = realMode;
  }
} catch (error) {
  fail(`locale: ${error instanceof Error ? error.message : error}`);
}

if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`${failures.length} i18n check(s) failed`);
  process.exit(1);
}
console.log(`i18n checks passed (${id.size} keys)`);
