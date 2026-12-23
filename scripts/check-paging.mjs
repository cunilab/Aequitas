// Runs the real `usePaged` hook logic (apps/web/src/lib/use-load.ts) with a minimal hook scheduler
// and promise responses that the test resolves by hand. The web app has no test runner, so this
// is the regression for the "late Load more lands in a fresh list" race. It also covers the money
// parsing of the journal form (apps/web/src/lib/money.ts): amounts are exact decimal text, never a JS number.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/web/src/lib/use-load.ts');
const source = readFileSync(file, 'utf8');
const start = source.indexOf('type PagedSlot');
assert.ok(start > 0, 'use-load.ts no longer defines PagedSlot: update scripts/check-paging.mjs');
const code = stripTypeScriptTypes(source.slice(start)).replace('export function usePaged', 'function usePaged');

function harness() {
  const cells = [];
  const effects = [];
  let cursor = 0;
  const useState = (initial) => {
    const i = cursor++;
    if (!(i in cells)) cells[i] = initial;
    return [cells[i], (value) => { cells[i] = typeof value === 'function' ? value(cells[i]) : value; }];
  };
  const useRef = (initial) => {
    const i = cursor++;
    if (!(i in cells)) cells[i] = { current: initial };
    return cells[i];
  };
  const useEffect = (fn, deps) => {
    const i = cursor++;
    const old = effects[i];
    if (!old || deps.some((dep, j) => dep !== old.deps[j])) {
      old?.cleanup?.();
      effects[i] = { deps, cleanup: fn() };
    }
  };
  const usePaged = new Function('useState', 'useRef', 'useEffect', 'errorText', `${code}; return usePaged;`)(useState, useRef, useEffect, (error) => `error:${error.message}`);
  const pending = [];
  const fetchPage = (company, next, search) => new Promise((resolve, reject) => pending.push({ company, next, search, resolve, reject }));
  const state = { company: 'a', search: '' };
  const render = () => {
    cursor = 0;
    return usePaged(state.company, state.search, fetchPage);
  };
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const ok = async (index, items, next) => { pending[index].resolve({ items, next }); await settle(); return render(); };
  const fail = async (index, message) => { pending[index].reject(new Error(message)); await settle(); return render(); };
  return { state, pending, render, ok, fail };
}

const rows = (view) => JSON.stringify([view.data?.items, view.data?.next, view.data?.busy ?? null]);

// 1. Plain paging still works.
{
  const h = harness();
  let view = h.render();
  assert.equal(view.status, 'loading');
  view = await h.ok(0, [1, 2], 2);
  assert.equal(rows(view), '[[1,2],2,false]');
  view.more();
  view = h.render();
  assert.equal(view.data.busy, true);
  view = await h.ok(1, [3, 4], null);
  assert.equal(rows(view), '[[1,2,3,4],null,false]');
}

// 2. A reload while "Load more" is pending: the late page is dropped, not appended.
{
  const h = harness();
  let view = h.render();
  view = await h.ok(0, [1, 2], 2);
  view.more(); view = h.render();
  view = await h.ok(1, [3, 4], 4);
  view.more(); view = h.render(); // page 3 is in flight
  view.reload(); view = h.render(); // a save reloads the list
  view = await h.ok(3, [1, 2], 2);
  assert.equal(rows(view), '[[1,2],2,false]');
  view = await h.ok(2, [5, 6], 6); // the old page 3 arrives after the reload
  assert.equal(rows(view), '[[1,2],2,false]', 'a stale Load more must not be appended or move the cursor');
}

// 3. A late page that arrives before the reloaded first page is dropped too.
{
  const h = harness();
  let view = h.render();
  view = await h.ok(0, [1, 2], 2);
  view.more(); view = h.render();
  view.reload(); view = h.render();
  view = await h.ok(1, [3, 4], 4); // old Load more, first
  assert.equal(rows(view), '[[1,2],2,true]', 'the old page is ignored and the list keeps what it had');
  view = await h.ok(2, [1, 2], 2);
  assert.equal(rows(view), '[[1,2],2,false]');
}

// 3b. Load more clicked while the reloaded first page is still in flight (the old list stays visible).
{
  const h = harness();
  let view = h.render();
  view = await h.ok(0, [1, 2], 2);
  view.more(); view = h.render();
  view = await h.ok(1, [3, 4], 4);
  assert.equal(rows(view), '[[1,2,3,4],4,false]');
  view.reload(); view = h.render(); // request 2: the reloaded first page
  assert.equal(view.data.busy, false, 'the old rows stay on screen until the new first page lands');
  view.more(); view = h.render(); // request 3: asks for the page after the OLD cursor
  view = await h.ok(2, [1, 2], 2); // the reloaded first page lands first
  assert.equal(rows(view), '[[1,2],2,false]');
  view = await h.ok(3, [5, 6], 6); // the Load more lands last
  assert.equal(rows(view), '[[1,2],2,false]', 'a Load more started before the first page landed must be dropped');
}

// 4. Search changes away and back while Load more is pending.
{
  const h = harness();
  let view = h.render();
  view = await h.ok(0, [1, 2], 2);
  view.more(); view = h.render(); // request 1: Load more for search ''
  h.state.search = 'x'; view = h.render(); // request 2: first page for 'x'
  h.state.search = ''; view = h.render(); // request 3: first page for '' again
  view = await h.ok(3, [1, 2], 2);
  view = await h.ok(1, [3, 4], 4); // the old Load more arrives late
  assert.equal(rows(view), '[[1,2],2,false]', 'a stale Load more must not be appended after the search came back');
  view = await h.ok(2, [7], null); // and so does the old search's first page
  assert.equal(rows(view), '[[1,2],2,false]', 'the first page of the old search must not replace the list');
}

// 5. Errors from an older generation are ignored as well.
{
  const h = harness();
  let view = h.render();
  view = await h.ok(0, [1, 2], 2);
  view.more(); view = h.render();
  view.reload(); view = h.render();
  view = await h.ok(2, [1, 2], 2);
  view = await h.fail(1, 'late failure');
  assert.equal(view.data.moreError, undefined, 'a stale failure must not show on the fresh list');
  assert.equal(rows(view), '[[1,2],2,false]');
}

// 6. A company switch drops a pending page.
{
  const h = harness();
  let view = h.render();
  view = await h.ok(0, [1, 2], 2);
  view.more(); view = h.render();
  h.state.company = 'b'; view = h.render();
  assert.equal(view.status, 'loading');
  view = await h.ok(2, [10, 11], 11);
  view = await h.ok(1, [3, 4], 4);
  assert.equal(rows(view), '[[10,11],11,false]');
}

// 7. A failure of the current Load more keeps the rows and offers a retry.
{
  const h = harness();
  let view = h.render();
  view = await h.ok(0, [1, 2], 2);
  view.more(); view = h.render();
  view = await h.fail(1, 'offline');
  assert.equal(view.data.moreError, 'error:offline');
  assert.equal(rows(view), '[[1,2],2,false]');
}

// Money: digits only, exact above 2^53, fractions/exponents/signs/separators refused instead of stripped.
{
  const moneyFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/web/src/lib/money.ts');
  const money = await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(readFileSync(moneyFile, 'utf8')))}`);
  assert.equal(money.parseAmount(''), 0n);
  assert.equal(money.parseAmount(' 50000 '), 50000n);
  assert.equal(money.parseAmount('9223372036854775807'), 9223372036854775807n);
  for (const bad of ['9223372036854775808', '1.5', '1,5', '1e3', '-5', '+5', '1 000', '1.000', 'Rp 5', '０５']) {
    assert.equal(money.parseAmount(bad), null, `refused: ${bad}`);
  }
  assert.equal(money.rupiah('9007199254740993'), 'Rp 9.007.199.254.740.993');
  assert.equal(money.rupiah(0n), 'Rp 0');
  // The draft form keeps every field of a saved journal: a memo-only change must not drop the document date, a line's contact or a line's memo.
  const formFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/web/src/lib/journal-form.ts');
  const form = await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(readFileSync(formFile, 'utf8')))}`);
  const saved = [
    { line_no: 1, account_id: 'a1', contact_id: 'c1', debit: '5000', credit: '0', memo: 'satu' },
    { line_no: 2, account_id: 'a2', contact_id: null, debit: '0', credit: '5000', memo: '' },
  ];
  const rows = form.rowsOf(saved);
  const amounts = rows.map((row) => ({ debit: money.parseAmount(row.debit), credit: money.parseAmount(row.credit) }));
  assert.deepEqual(form.linesOf(rows, amounts), [
    { account_id: 'a1', contact_id: 'c1', debit: '5000', credit: '0', memo: 'satu' },
    { account_id: 'a2', debit: '0', credit: '5000', memo: '' },
  ]);
  rows[1].memo = 'hanya memo';
  assert.equal(form.linesOf(rows, amounts)[1].memo, 'hanya memo');
  assert.equal(form.linesOf(rows, amounts)[0].contact_id, 'c1');
  assert.equal(form.rowsOf(undefined).length, 2);
  // An opening line's document number and date survive a save.
  const open = { line_no: 1, account_id: 'ar', contact_id: 'c1', debit: '8000', credit: '0', memo: '', document_ref: 'INV-101', document_date: '2026-11-12' };
  assert.deepEqual(form.linesOf(form.rowsOf([open]), [{ debit: 8000n, credit: 0n }]), [
    { account_id: 'ar', contact_id: 'c1', debit: '8000', credit: '0', memo: '', document_ref: 'INV-101', document_date: '2026-11-12' },
  ]);
  // The header keeps the document date, trims the memo, and leaves an empty document date out (which clears it).
  assert.deepEqual(form.headerOf('2031-03-15', '2031-03-10', ' Biaya '), { entry_date: '2031-03-15', document_date: '2031-03-10', memo: 'Biaya' });
  assert.deepEqual(form.headerOf('2031-03-15', '', ''), { entry_date: '2031-03-15', memo: '' });
  // A retry of one body keeps its key; an edited body gets a new one.
  const slot = { current: null };
  let made = 0;
  const key = (body) => form.attemptKey(slot, body, () => `key-${++made}`);
  assert.equal(key({ memo: 'a' }), 'key-1');
  assert.equal(key({ memo: 'a' }), 'key-1');
  assert.equal(key({ memo: 'b' }), 'key-2');
  assert.equal(money.sumAmounts(['9007199254740993', '1']), 9007199254740994n);
  assert.equal(money.journalNumber('1'), 'J-000001');
  assert.equal(money.journalNumber('9007199254740993'), 'J-9007199254740993');
}

// 5. The top bar's month (apps/web/src/lib/current-month.ts) follows Jakarta time and moves on at the
// rollover and on tab resume, so a December tab never keeps asking for December after January starts.
{
  const monthFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/web/src/lib/current-month.ts');
  const monthCode = stripTypeScriptTypes(readFileSync(monthFile, 'utf8'))
    .replace("import { useEffect, useState } from 'react';", '')
    .replaceAll('export function', 'function');
  const cells = [];
  const effects = [];
  let cursor = 0;
  let now = Date.parse('2026-12-31T16:59:00Z'); // 23:59 on 31 December in Jakarta
  const timers = [];
  const listeners = { document: {}, window: {} };
  const doc = { visibilityState: 'visible', addEventListener: (name, fn) => { listeners.document[name] = fn; }, removeEventListener: (name) => { delete listeners.document[name]; } };
  const win = { addEventListener: (name, fn) => { listeners.window[name] = fn; }, removeEventListener: (name) => { delete listeners.window[name]; } };
  const FakeDate = class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } };
  const useState = (initial) => {
    const i = cursor++;
    if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
    return [cells[i], (value) => { cells[i] = value; }];
  };
  const useEffect = (fn, deps) => {
    const i = cursor++;
    const old = effects[i];
    if (!old || deps.some((dep, j) => dep !== old.deps[j])) {
      old?.cleanup?.();
      effects[i] = { deps, cleanup: fn() };
    }
  };
  const { jakartaMonth, useJakartaMonth } = new Function('useState', 'useEffect', 'Date', 'document', 'window', 'setInterval', 'clearInterval', `${monthCode}; return { jakartaMonth, useJakartaMonth };`)(
    useState, useEffect, FakeDate, doc, win, (fn) => { timers.push(fn); return timers.length; }, () => {},
  );
  const render = () => { cursor = 0; return useJakartaMonth(); };

  assert.equal(jakartaMonth(new Date('2026-12-31T16:59:00Z')), '2026-12');
  assert.equal(jakartaMonth(new Date('2026-12-31T17:00:00Z')), '2027-01'); // already January in Jakarta, still December in UTC
  assert.equal(jakartaMonth(new Date('2027-01-31T16:59:59Z')), '2027-01');
  assert.equal(jakartaMonth(new Date('2027-02-01T00:00:00+07:00')), '2027-02');

  assert.equal(render(), '2026-12');
  assert.equal(render(), '2026-12');
  // The minute timer moves a tab that stayed open and visible across midnight.
  now = Date.parse('2026-12-31T17:00:30Z');
  timers[0]();
  assert.equal(render(), '2027-01');
  // A tab that slept through the rollover catches up when it becomes visible, or on focus.
  now = Date.parse('2027-01-31T17:30:00Z');
  doc.visibilityState = 'hidden';
  listeners.document.visibilitychange();
  assert.equal(render(), '2027-01');
  doc.visibilityState = 'visible';
  listeners.document.visibilitychange();
  assert.equal(render(), '2027-02');
  now = Date.parse('2027-02-28T17:00:00Z');
  listeners.window.focus();
  assert.equal(render(), '2027-03');
  assert.equal(timers.length, 1, 'one timer for the life of the hook');
}

console.log('paging checks passed');
