// The month arithmetic behind the statement screens' quick choices (apps/web/src/lib/months.ts), and the web's
// list of statement lines against the core's. The web app has no test runner.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { addMonths, fiscalStart, isMonth, quickRanges } = await import(pathToFileURL(path.join(root, 'apps/web/src/lib/months.ts')).href);

assert.deepEqual([addMonths('2026-12', 1), addMonths('2027-01', -1), addMonths('2026-03', -12), addMonths('2026-03', 0)], ['2027-01', '2026-12', '2025-03', '2026-03']);
assert.deepEqual([isMonth('2026-12'), isMonth('2026-13'), isMonth('2026-1'), isMonth('2026-12-01'), isMonth('')], [true, false, false, false, false]);
// A fiscal year from April: March closes it, April opens the next.
assert.deepEqual([fiscalStart('2027-03', 4), fiscalStart('2027-04', 4), fiscalStart('2027-12', 1)], ['2026-04', '2027-04', '2027-01']);
assert.deepEqual(quickRanges('2027-01', 1), {
  thisMonth: { from: '2027-01', to: '2027-01' },
  yearToDate: { from: '2027-01', to: '2027-01' },
  lastYear: { from: '2026-01', to: '2026-12' },
});
assert.deepEqual(quickRanges('2027-02', 4), {
  thisMonth: { from: '2027-02', to: '2027-02' },
  yearToDate: { from: '2026-04', to: '2027-02' },
  lastYear: { from: '2025-04', to: '2026-03' },
});

// The chart form offers these lines; the API refuses any other.
const core = readFileSync(path.join(root, 'crates/core/src/accounts/mod.rs'), 'utf8');
const list = core.slice(core.indexOf('pub const STATEMENT_LINES'), core.indexOf('];', core.indexOf('pub const STATEMENT_LINES')));
const fromCore = [...list.matchAll(/\(Kind::(\w+), "(\w+)"\)/g)].map(([, kind, line]) => `${kind.toLowerCase()}:${line}`);
const web = readFileSync(path.join(root, 'apps/web/src/lib/books.ts'), 'utf8');
const block = web.slice(web.indexOf('export const STATEMENT_LINES'), web.indexOf('} as const', web.indexOf('export const STATEMENT_LINES')));
const fromWeb = [...block.matchAll(/(\w+): \[([^\]]*)\]/g)].flatMap(([, kind, lines]) => [...lines.matchAll(/'(\w+)'/g)].map(([, line]) => `${kind}:${line}`));
assert.equal(fromCore.length, 17, 'the list in crates/core was not read');
assert.deepEqual(fromWeb, fromCore);

console.log('statement month checks passed');
