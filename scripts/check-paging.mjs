// Runs the real `usePaged` hook logic (apps/web/src/lib/use-load.ts) with a minimal hook scheduler
// and promise responses that the test resolves by hand. The web app has no test runner, so this
// is the regression for the "late Load more lands in a fresh list" race.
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

console.log('paging checks passed');
