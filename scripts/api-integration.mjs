import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './api-test-database.mjs';
import { assertRolePermissionsMatch } from './check-role-permissions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(root, 'apps/api');
const persist = await mkdtemp(path.join(process.env.AEQUITAS_TEST_DIR ?? apiDir, 'aequitas-api-test-'));
const port = 8787;
const origin = `http://127.0.0.1:${port}`;
const password = 'correct-horse-battery';
const storeId = '276d4d35c03b4fec9303b1f46e67379c';

const failures = [];
function check(name, ok, detail = '') {
  if (ok) console.log(`ok ${name}`);
  else {
    failures.push(name);
    console.error(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
  }
}

function id(prefix) {
  return `${prefix}-${randomBytes(4).toString('hex')}`;
}

function pair() {
  const raw = randomBytes(32);
  return { token: raw.toString('hex'), hash: createHash('sha256').update(raw).digest('hex') };
}

function hoursFromNow(hours) {
  return new Date(Date.now() + hours * 3_600_000).toISOString();
}

async function wrangler(args) {
  const child = spawn('pnpm', ['--filter', '@aequitas/web', 'exec', 'wrangler', ...args], {
    cwd: root,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
  });
  let out = '';
  let err = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  child.stderr.on('data', (chunk) => { err += chunk; });
  const code = await new Promise((resolve) => child.on('close', resolve));
  return { code, out, err };
}

let database;

// `wrangler dev` has the same local file open, so this process can find it locked. A script runs as one D1
// batch, which is one transaction: a busy answer applied nothing, so running it again cannot apply it
// twice. A lock that also shuts out readers answers only "internal error", which does not say what was
// applied, so after that only a read runs again. Anything else throws at once.
async function sql(script, tries = 5) {
  const statements = database.split(script);
  const read = statements.every((part) => /^\s*SELECT\b/i.test(part));
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await database.execute(statements);
    } catch (error) {
      const locked = /SQLITE_BUSY|database is locked/i.test(error.message) || (read && error.message.includes('internal error; reference ='));
      if (locked && attempt < tries) {
        await delay(attempt * 500);
        continue;
      }
      if (locked) error.message = `database still locked after ${tries} tries\n${error.message}`;
      error.sql = true;
      throw error;
    }
  }
}

function rows(output) {
  const found = [];
  const visit = (value) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      if (value.length && value.every((item) => item && typeof item === 'object' && !Array.isArray(item))) found.push(...value);
      value.forEach(visit);
      return;
    }
    Object.values(value).forEach(visit);
  };
  try { visit(JSON.parse(output)); } catch { /* wrangler may wrap JSON in logs */ }
  return found;
}

function data(output) {
  return rows(output).filter((row) => !('results' in row));
}

// Every journal write carries an idempotency key; a test that wants a particular key (or none) sets it itself.
const journalWrite = /\/journals(\/[^/]+\/(save|discard|post|reverse))?$/;
async function call(method, urlPath, { cookie, body, raw, withOrigin = true, testHeaders } = {}) {
  if (method === 'POST' && journalWrite.test(urlPath) && body && typeof body === 'object' && !('idempotency_key' in body)) {
    body = { ...body, idempotency_key: randomBytes(12).toString('hex') };
  }
  const headers = { ...testHeaders };
  if (withOrigin) headers.Origin = origin;
  if (cookie) headers.Cookie = `__Host-session=${cookie}`;
  if (body !== undefined || raw !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${origin}${urlPath}`, {
    method,
    headers,
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  const setCookie = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie')].filter(Boolean);
  const session = setCookie.map((line) => line.split(';')[0]).find((line) => line.startsWith('__Host-session='));
  return { status: response.status, json, headers: response.headers, cookie: session ? session.slice('__Host-session='.length) : '' };
}

async function login(email) {
  const response = await call('POST', '/api/login', { body: { email, password } });
  if (response.status !== 200 || !response.cookie) throw new Error(`login ${email} status ${response.status}`);
  return response.cookie;
}

async function acceptLink(token) {
  return call('POST', '/api/invitations/accept', { body: { token, password } });
}

async function seedOwner(email, companyName, seatLimit) {
  const company = id('co');
  const person = id('id');
  const member = id('mem');
  const link = pair();
  await sql(`INSERT INTO companies (id, name, status, seat_limit) VALUES ('${company}', '${companyName}', 'active', ${seatLimit})`);
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${person}', 'customer', '${email}', '${companyName} owner', 'active')`);
  await sql(`INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${member}', '${company}', '${person}', 'pending')`);
  await sql(`INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${company}', '${email}', '${person}', '${link.hash}', '["owner"]', 'invitation', 'pending', '${hoursFromNow(2)}')`);
  const accepted = await acceptLink(link.token);
  if (accepted.status !== 200) throw new Error(`accept ${email} ${accepted.status} ${JSON.stringify(accepted.json)}`);
  return { company, person, member, cookie: await login(email) };
}


async function seedMember(company, role) {
  const email = `${id(role)}@example.test`;
  const person = id('id');
  const member = id('mem');
  const link = pair();
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${person}', 'customer', '${email}', '${role} person', 'active'); INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${member}', '${company}', '${person}', 'active'); INSERT INTO membership_roles (company_id, membership_id, role, status) VALUES ('${company}', '${member}', '${role}', 'active'); INSERT INTO invitations (id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${email}', '${person}', '${link.hash}', '[]', 'recovery', 'pending', '${hoursFromNow(2)}')`);
  const confirmed = await call('POST', '/api/recovery/password/confirm', { body: { token: link.token, password } });
  if (confirmed.status !== 200) throw new Error(`member ${role} password ${confirmed.status}`);
  return { role, person, member, email, cookie: await login(email) };
}

let server;

const explorer = `${origin}/cdn-cgi/local/explorer/api/local/observability`;
async function trace(statement) {
  const response = await fetch(`${explorer}/query`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sql: statement }) });
  if (!response.ok) throw new Error(`trace query failed: ${response.status}`);
  return (await response.json()).result.rows;
}

// Spans reach the trace store a moment after their answer. Clear only once none has landed for a second, or
// an earlier request's spans are counted as the next one's.
async function clearTraces() {
  for (let seen = -1, attempt = 0; attempt < 10; attempt += 1) {
    const now = (await trace('SELECT count(*) FROM spans'))[0][0];
    if (now === seen) break;
    seen = now;
    await delay(1000);
  }
  return fetch(`${explorer}/clear`, { method: 'POST' });
}

async function putSecret(name, value) {
  const child = spawn('pnpm', ['--filter', '@aequitas/web', 'exec', 'wrangler', 'secrets-store', 'secret', 'create', storeId, '--name', name, '--scopes', 'workers', '--persist-to', persist, '--cwd', apiDir], {
    cwd: root,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (chunk) => { err += chunk; });
  child.stdout.on('data', () => {});
  child.stdin.end(value);
  const code = await new Promise((resolve) => child.on('close', resolve));
  if (code !== 0) throw new Error(`local secret ${name} was not created\n${err}`);
}

try {
  assertRolePermissionsMatch();
  const pepper = randomBytes(32).toString('hex');
  await putSecret('AEQUITAS_STAGING_PASSWORD_PEPPER', pepper);
  await putSecret('AEQUITAS_RESEND_API_KEY', 'local-test-key');

  const migrated = await wrangler(['d1', 'migrations', 'apply', 'aequitas-staging', '--env', 'staging', '--local', '--persist-to', persist, '--cwd', apiDir]);
  if (migrated.code !== 0) throw new Error(migrated.err || migrated.out);
  database = await openDatabase(apiDir, persist);

  server = spawn('pnpm', ['--filter', '@aequitas/web', 'exec', 'wrangler', 'dev', path.join(root, 'scripts/api-test-worker.mjs'), '--config', path.join(apiDir, 'wrangler.jsonc'), '--env', 'staging', '--var', `PUBLIC_ORIGIN:${origin}`, '--cwd', apiDir, '--port', String(port), '--ip', '127.0.0.1', '--local', '--persist-to', persist], {
    cwd: root,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (chunk) => { log += chunk; });
  server.stderr.on('data', (chunk) => { log += chunk; });
  const ready = Date.now() + 8 * 60_000;
  while (!log.includes(`localhost:${port}`) && !log.includes(`127.0.0.1:${port}`) && Date.now() < ready) {
    if (server.exitCode !== null) throw new Error(log.slice(-2000));
    await delay(500);
  }
  if (!log.includes(String(port))) throw new Error(`API Worker did not start\n${log.slice(-2000)}`);

  const health = await call('GET', '/api/health', { withOrigin: false });
  check('health', health.status === 200, String(health.status));

  const missingOrigin = await call('POST', '/api/login', { body: { email: 'a@b.co', password }, withOrigin: false });
  check('post without origin is 403', missingOrigin.status === 403, String(missingOrigin.status));

  const register = await call('POST', '/api/register', { body: {} });
  check('register is 404', register.status === 404, String(register.status));

  const operator = id('id');
  const operatorEmail = `${id('op')}@example.test`;
  const recovery = pair();
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${operator}', 'operator', '${operatorEmail}', 'Platform Owner', 'active')`);
  await sql(`INSERT INTO operator_roles (identity_id, role) VALUES ('${operator}', 'platform_owner')`);
  await sql(`INSERT INTO invitations (id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${operatorEmail}', '${operator}', '${recovery.hash}', '[]', 'recovery', 'pending', '${hoursFromNow(2)}')`);
  const confirmed = await call('POST', '/api/recovery/password/confirm', { body: { token: recovery.token, password } });
  check('operator recovery confirm', confirmed.status === 200, `${confirmed.status} ${JSON.stringify(confirmed.json)}`);
  const first = await login(operatorEmail);
  const second = await login(operatorEmail);
  const replaced = await call('GET', '/api/session', { cookie: first });
  const current = await call('GET', '/api/session', { cookie: second });
  const replacedAgain = await call('GET', '/api/session', { cookie: first });
  check('second login replaces the first', replaced.status === 401 && replaced.json?.error === 'other_device', JSON.stringify(replaced.json));
  check('replaced session stays other_device', replacedAgain.status === 401 && replacedAgain.json?.error === 'other_device', JSON.stringify(replacedAgain.json));
  check('new session is active', current.status === 200 && current.json?.identity?.kind === 'operator', JSON.stringify(current.json?.identity));
  check('session locale defaults to id', current.json?.identity?.locale === 'id', JSON.stringify(current.json?.identity));
  const localeNoOrigin = await call('POST', '/api/profile/locale', { cookie: second, body: { locale: 'en' }, withOrigin: false });
  check('locale change without origin is 403', localeNoOrigin.status === 403, String(localeNoOrigin.status));
  const localeSignedOut = await call('POST', '/api/profile/locale', { body: { locale: 'en' } });
  check('locale change without session is 401', localeSignedOut.status === 401, String(localeSignedOut.status));
  const localeBad = await call('POST', '/api/profile/locale', { cookie: second, body: { locale: 'fr' } });
  check('unknown locale is 400', localeBad.status === 400 && localeBad.json?.error === 'invalid_request', JSON.stringify(localeBad.json));
  const localeSet = await call('POST', '/api/profile/locale', { cookie: second, body: { locale: 'en' } });
  const localeSession = await call('GET', '/api/session', { cookie: second });
  check('locale change returns en', localeSet.status === 200 && localeSet.json?.locale === 'en', JSON.stringify(localeSet.json));
  check('session returns the saved locale', localeSession.json?.identity?.locale === 'en', JSON.stringify(localeSession.json?.identity));
  const localeAudit = rows(await sql(`SELECT target FROM platform_audit WHERE actor_id = '${operator}' AND action = 'locale_changed'`));
  check('locale change is audited', localeAudit.some((row) => row.target === 'en'), JSON.stringify(localeAudit));
  const hashes = rows(await sql(`SELECT token_hash FROM sessions WHERE identity_id = '${operator}' AND status = 'active'`));
  check('token hash is not the raw cookie', hashes.some((row) => row.token_hash && row.token_hash !== second), JSON.stringify(hashes));
  const audits = rows(await sql(`SELECT actor_kind FROM platform_audit WHERE actor_id = '${operator}' AND action = 'login'`));
  check('login audit uses operator kind', audits.some((row) => row.actor_kind === 'operator'), JSON.stringify(audits));
  const places = rows(await sql(`SELECT approximate_place FROM sign_in_events WHERE identity_id = '${operator}'`)).filter((row) => 'approximate_place' in row);
  check('sign-in place is stored', places.length > 0 && places.every((row) => typeof row.approximate_place === 'string' && row.approximate_place.length > 0), JSON.stringify(places));

  const ownerA = await seedOwner(`${id('a')}@example.test`, 'Company A', 3);
  const ownerB = await seedOwner(`${id('b')}@example.test`, 'Company B', 3);
  const foreignMember = await call('GET', `/api/companies/${ownerB.company}/members/${ownerB.member}`, { cookie: ownerA.cookie });
  const foreignSessions = await call('GET', `/api/companies/${ownerB.company}/sessions`, { cookie: ownerA.cookie });
  const ownSessions = await call('GET', `/api/companies/${ownerA.company}/sessions`, { cookie: ownerA.cookie });
  check('other company member is 404', foreignMember.status === 404, String(foreignMember.status));
  check('other company sessions are 404', foreignSessions.status === 404, String(foreignSessions.status));
  const leaked = JSON.stringify(ownSessions.json ?? {}).includes(ownerB.company);
  check('own session list hides the other company', ownSessions.status === 200 && !leaked, JSON.stringify(ownSessions.json));

  const seatCompany = id('co');
  await sql(`INSERT INTO companies (id, name, status, seat_limit) VALUES ('${seatCompany}', 'Last Seat', 'active', 1)`);
  const racers = [1, 2].map(() => {
    const email = `${id('seat')}@example.test`;
    const person = id('id');
    const member = id('mem');
    const link = pair();
    return { email, person, member, link };
  });
  for (const racer of racers) {
    await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${racer.person}', 'customer', '${racer.email}', 'Racer', 'active')`);
    await sql(`INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${racer.member}', '${seatCompany}', '${racer.person}', 'pending')`);
    await sql(`INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${seatCompany}', '${racer.email}', '${racer.person}', '${racer.link.hash}', '["preparer"]', 'invitation', 'pending', '${hoursFromNow(2)}')`);
  }
  const raced = await Promise.all(racers.map((racer) => acceptLink(racer.link.token)));
  const won = raced.filter((item) => item.status === 200).length;
  const lost = raced.filter((item) => item.status === 409).length;
  check('exactly one last-seat accept succeeds', won === 1 && lost === 1, raced.map((item) => item.status).join(','));

  const seated = data(await sql(`SELECT m.status, r.role, i.status AS invitation_status FROM memberships m
    LEFT JOIN membership_roles r ON r.company_id = m.company_id AND r.membership_id = m.id
    JOIN invitations i ON i.company_id = m.company_id AND i.identity_id = m.identity_id
    WHERE m.company_id = '${seatCompany}'`));
  check('last-seat loser leaves no active membership or role', seated.length === 2
    && seated.some((row) => row.status === 'active' && row.role === 'preparer' && row.invitation_status === 'accepted')
    && seated.some((row) => row.status === 'pending' && row.role === null && row.invitation_status === 'pending'), JSON.stringify(seated));
  const loser = racers[raced.findIndex((item) => item.status !== 200)];
  let bypassBlocked = false;
  try {
    await sql(`UPDATE memberships SET status = 'active' WHERE id = '${loser.member}'`);
  } catch (error) {
    bypassBlocked = /company seats full/.test(String(error));
  }
  check('database rejects unguarded activation of a full company', bypassBlocked);

  const fullRequest = id('req');
  const fullEmail = `${id('full')}@example.test`;
  await sql(`INSERT INTO login_requests (id, company_id, email_normalized, roles_json, purpose, status)
    VALUES ('${fullRequest}', '${seatCompany}', '${fullEmail}', '["preparer"]', 'test full queue', 'pending')`);
  const decide = (body) => call('POST', `/api/admin/requests/${fullRequest}`, { cookie: second, body });
  const noSeat = await decide({ decision: 'fulfill' });
  const untouched = data(await sql(`SELECT status,
    (SELECT COUNT(*) FROM identities WHERE email_normalized = '${fullEmail}') AS people,
    (SELECT COUNT(*) FROM invitations WHERE email_normalized = '${fullEmail}') AS links
    FROM login_requests WHERE id = '${fullRequest}'`))[0];
  check('full request stays pending without provisioning or sending a link', noSeat.status === 409
    && noSeat.json?.error === 'seats_full' && untouched?.status === 'pending' && untouched.people === 0 && untouched.links === 0);
  const declined = await decide({ decision: 'decline', reason: 'Test deny only this request' });
  const storedDecline = data(await sql(`SELECT status, reason FROM login_requests WHERE id = '${fullRequest}'`))[0];
  check('operator declines a fresh request and stores its reason', declined.status === 200
    && storedDecline?.status === 'declined' && storedDecline.reason === 'Test deny only this request');

  // A competing activation lands after the optimistic capacity read in the same real local D1.
  await sql(`UPDATE memberships SET status = 'inactive' WHERE company_id = '${seatCompany}' AND status = 'active'`);
  const competitors = Array.from({ length: 2 }, () =>
    ({ member: id('mem'), person: id('id'), email: `${id('racer')}@example.test`, link: pair() }));
  await sql(competitors.map(({ member, person, email, link }) => `INSERT INTO identities (id, kind, email_normalized, name, status)
    VALUES ('${person}', 'customer', '${email}', 'Competing member', 'active');
    INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${member}', '${seatCompany}', '${person}', 'pending');
    INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at)
    VALUES ('${id('inv')}', '${seatCompany}', '${email}', '${person}', '${link.hash}', '["preparer"]', 'invitation', 'pending', '${hoursFromNow(2)}')`).join(';'));
  const raceRequest = id('req');
  const raceEmail = `${id('request')}@example.test`;
  const legacyEmail = `${id('legacy')}@example.test`;
  const legacy = pair();
  await sql(`INSERT INTO login_requests (id, company_id, email_normalized, roles_json, purpose, status)
    VALUES ('${raceRequest}', '${seatCompany}', '${raceEmail}', '["preparer"]', 'Seat race', 'pending');
    INSERT INTO invitations (id, company_id, email_normalized, token_hash, roles_json, kind, status, expires_at)
    VALUES ('${id('inv')}', '${seatCompany}', '${legacyEmail}', '${legacy.hash}', '["preparer"]', 'invitation', 'pending', '${hoursFromNow(2)}')`);
  const interleave = ({ link }) => ({ 'x-test-competing-invitation': JSON.stringify({ token: link.token, password }) });
  const fulfillRacer = (testHeaders = { 'x-test-measure': '1' }) => call('POST', `/api/admin/requests/${raceRequest}`, {
    cookie: second, body: { decision: 'fulfill' }, testHeaders,
  });
  const fulfillRace = await fulfillRacer(interleave(competitors[0]));
  const raceState = data(await sql(`SELECT status,
    (SELECT count(*) FROM identities WHERE email_normalized = '${raceEmail}') AS people,
    (SELECT count(*) FROM memberships m JOIN identities i ON i.id = m.identity_id WHERE i.email_normalized = '${raceEmail}') AS memberships,
    (SELECT count(*) FROM invitations WHERE email_normalized = '${raceEmail}') AS links
    FROM login_requests WHERE id = '${raceRequest}'`))[0];
  check('fulfillment loses an interleaved last-seat claim without provisioning or mail',
    fulfillRace.headers.get('x-test-interleaved') === 'true' && fulfillRace.status === 409
    && fulfillRace.json?.error === 'seats_full' && raceState?.status === 'pending'
    && raceState.people === 0 && raceState.memberships === 0 && raceState.links === 0
    && fulfillRace.headers.get('x-test-mail-attempts') === '0', `${fulfillRace.status} ${JSON.stringify(raceState)}`);

  const freeSeat = ({ member }) => sql(`UPDATE memberships SET status = 'inactive' WHERE id = '${member}'`);
  await freeSeat(competitors[0]);
  const failedDelivery = await fulfillRacer();
  const afterFailure = data(await sql(`SELECT status FROM login_requests WHERE id = '${raceRequest}'`))[0];
  const fulfilled = await fulfillRacer();
  const delivered = data(await sql(`SELECT r.status,
    (SELECT count(*) FROM identities WHERE email_normalized = '${raceEmail}') AS people,
    (SELECT count(*) FROM memberships m JOIN identities i ON i.id = m.identity_id WHERE i.email_normalized = '${raceEmail}') AS memberships,
    (SELECT count(*) FROM invitations WHERE email_normalized = '${raceEmail}' AND status = 'pending' AND login_request_id = r.id) AS links,
    (SELECT count(*) FROM invitations WHERE email_normalized = '${raceEmail}' AND status = 'superseded') AS superseded
    FROM login_requests r WHERE r.id = '${raceRequest}'`))[0];
  check('mail failure releases the request for a retry without duplicating provisioning',
    failedDelivery.status === 502 && failedDelivery.headers.get('x-test-mail-attempts') === '1'
    && afterFailure?.status === 'pending' && fulfilled.status === 200
    && fulfilled.headers.get('x-test-mail-attempts') === '1' && delivered?.status === 'fulfilled'
    && delivered.people === 1 && delivered.memberships === 1 && delivered.links === 1 && delivered.superseded === 1,
    `${failedDelivery.status} ${fulfilled.status} ${JSON.stringify(delivered)}`);

  const acceptLegacy = (testHeaders) => call('POST', '/api/invitations/accept', {
    body: { token: legacy.token, password }, testHeaders,
  });
  const legacyRace = await acceptLegacy(interleave(competitors[1]));
  const legacyState = data(await sql(`SELECT status, identity_id,
    (SELECT count(*) FROM identities WHERE email_normalized = '${legacyEmail}') AS people,
    (SELECT count(*) FROM memberships m JOIN identities i ON i.id = m.identity_id WHERE i.email_normalized = '${legacyEmail}') AS memberships
    FROM invitations WHERE email_normalized = '${legacyEmail}'`))[0];
  await freeSeat(competitors[1]);
  const legacyRetry = await acceptLegacy();
  check('legacy NULL identity acceptance rolls back and retries after a seat opens',
    legacyRace.headers.get('x-test-interleaved') === 'true' && legacyRace.status === 409
    && legacyRace.json?.error === 'seats_full' && legacyState?.status === 'pending'
    && legacyState.identity_id === null && legacyState.people === 0 && legacyState.memberships === 0
    && legacyRetry.status === 200, `${legacyRace.status} ${legacyRetry.status} ${JSON.stringify(legacyState)}`);
  const acceptedLegacy = data(await sql(`SELECT v.status, m.status AS member_status FROM invitations v
    JOIN memberships m ON m.company_id = v.company_id AND m.identity_id = v.identity_id
    WHERE v.email_normalized = '${legacyEmail}'`))[0];
  check('legacy activation links its identity and active membership', acceptedLegacy?.status === 'accepted' && acceptedLegacy.member_status === 'active');

  const repeated = Array(50).fill('preparer');
  const repeatedEmail = `${id('repeated')}@example.test`;
  const requestRepeated = (roles, email) => call('POST', `/api/companies/${ownerA.company}/login-requests`, {
    cookie: ownerA.cookie, body: { email, roles, purpose: 'Role deduplication' },
  });
  const queued = await requestRepeated(repeated, repeatedEmail);
  const invalidRoles = await requestRepeated(['preparer', 'auditor'], `${id('invalid')}@example.test`);
  const storedRepeated = data(await sql(`SELECT roles_json FROM login_requests WHERE email_normalized = '${repeatedEmail}'`))[0];
  check('account requests validate and deduplicate roles before storage', queued.status === 200
    && invalidRoles.status === 400 && storedRepeated?.roles_json === '["preparer"]');
  const duplicatedLink = pair();
  const duplicatedPerson = id('id');
  const duplicatedMember = id('mem');
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status)
    VALUES ('${duplicatedPerson}', 'customer', '${repeatedEmail}', 'Duplicate roles', 'active');
    INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${duplicatedMember}', '${ownerB.company}', '${duplicatedPerson}', 'pending');
    INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at)
    VALUES ('${id('inv')}', '${ownerB.company}', '${repeatedEmail}', '${duplicatedPerson}', '${duplicatedLink.hash}', '${JSON.stringify(repeated)}', 'invitation', 'pending', '${hoursFromNow(2)}')`);
  const repeatedAccept = await call('POST', '/api/invitations/accept', {
    body: { token: duplicatedLink.token, password }, testHeaders: { 'x-test-measure': '1' },
  });
  check('50 duplicate legacy roles activate in a five-statement write batch', repeatedAccept.status === 200
    && Number(repeatedAccept.headers.get('x-test-largest-batch')) === 5,
    `${repeatedAccept.status}, ${repeatedAccept.headers.get('x-test-largest-batch')} statements`);

  const setupRecovery = pair();
  const expiredRecovery = pair();
  const independentEmail = `${id('recover')}@example.test`;
  const independentPerson = id('id');
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status)
    VALUES ('${independentPerson}', 'customer', '${independentEmail}', 'Recovery test', 'active');
    INSERT INTO invitations (id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at)
    VALUES ('${id('inv')}', '${independentEmail}', '${independentPerson}', '${setupRecovery.hash}', '[]', 'setup', 'pending', '${hoursFromNow(1)}'),
           ('${id('inv')}', '${independentEmail}', '${independentPerson}', '${expiredRecovery.hash}', '[]', 'recovery', 'pending', '${hoursFromNow(-1)}')`);
  const previewRecovery = (token) => call('POST', '/api/recovery/password/preview', { body: { token } });
  check('password preview distinguishes valid, expired and invalid links', (await previewRecovery(setupRecovery.token)).status === 200
    && (await previewRecovery(expiredRecovery.token)).status === 404 && (await previewRecovery('invalid')).status === 404
    && (await previewRecovery(racers[0].link.token)).status === 404);
  const recoveryRace = await Promise.all([1, 2].map(() =>
    call('POST', '/api/recovery/password/confirm', { body: { token: setupRecovery.token, password } })));
  check('password setup link can only be used once even concurrently', recoveryRace.map(({ status }) => status).sort().join(',') === '200,404'
    && (await previewRecovery(setupRecovery.token)).status === 404, recoveryRace.map(({ status }) => status).join(','));

  const auditId = id('aud');
  await sql(`INSERT INTO customer_audit (id, action_id, at, actor_kind, actor_id, company_id, action, target, request_id) VALUES ('${auditId}', '${auditId}', '${hoursFromNow(0)}', 'customer', 'person', 'company', 'read', 'row', '${auditId}')`);
  let updateAborted = false;
  try {
    await sql(`UPDATE customer_audit SET action = 'changed' WHERE id = '${auditId}'`);
  } catch (error) {
    updateAborted = /immutable history/i.test(String(error));
  }
  let deleteAborted = false;
  try {
    await sql(`DELETE FROM customer_audit WHERE id = '${auditId}'`);
  } catch (error) {
    deleteAborted = /immutable history/i.test(String(error));
  }
  check('customer_audit update and delete abort', updateAborted && deleteAborted);

  const managerEmail = `${id('mgr')}@example.test`;
  const manager = id('id');
  const managerMember = id('mem');
  const managerLink = pair();
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${manager}', 'customer', '${managerEmail}', 'Manager', 'active')`);
  await sql(`INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${managerMember}', '${ownerA.company}', '${manager}', 'active')`);
  await sql(`INSERT INTO membership_roles (company_id, membership_id, role, status) VALUES ('${ownerA.company}', '${managerMember}', 'manager', 'active')`);
  await sql(`INSERT INTO invitations (id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${managerEmail}', '${manager}', '${managerLink.hash}', '[]', 'recovery', 'pending', '${hoursFromNow(2)}')`);
  const managerPassword = await call('POST', '/api/recovery/password/confirm', { body: { token: managerLink.token, password } });
  check('manager password set', managerPassword.status === 200, String(managerPassword.status));
  const managerCookie = await login(managerEmail);
  const openContexts = await call('GET', `/api/companies/${ownerA.company}/sessions`, { cookie: ownerA.cookie });
  const ownerContext = ownSessions.json?.sessions?.[0]?.id;
  const managerContext = (openContexts.json?.sessions ?? []).find((row) => row.id && row.id !== ownerContext);
  const strangerRevoke = await call('POST', `/api/companies/${ownerA.company}/sessions/${managerContext?.id}/revoke`, { cookie: ownerB.cookie });
  const operatorRevoke = await call('POST', `/api/companies/${ownerA.company}/sessions/${managerContext?.id}/revoke`, { cookie: second });
  const revokeAudit = rows(await sql(`SELECT actor_kind FROM platform_audit WHERE actor_id = '${operator}' AND action = 'session_revoke'`));
  const afterRevoke = await call('GET', `/api/companies/${ownerA.company}/sessions`, { cookie: ownerA.cookie });
  check('another company cannot revoke the session', strangerRevoke.status === 404, String(strangerRevoke.status));
  check('operator can revoke a company session', Boolean(managerContext?.id) && operatorRevoke.status === 200, `${operatorRevoke.status} ${JSON.stringify(operatorRevoke.json)}`);
  check('operator revoke is audited as operator', revokeAudit.some((row) => row.actor_kind === 'operator'), JSON.stringify(revokeAudit));
  check('revoked context leaves the company list', !(afterRevoke.json?.sessions ?? []).some((row) => row.id === managerContext?.id), JSON.stringify(afterRevoke.json));
  const transfer = await call('POST', `/api/companies/${ownerA.company}/transfer`, {
    cookie: managerCookie,
    body: { successor_membership_id: ownerA.member, reason: 'not allowed', keep_outgoing: false },
  });
  check('manager cannot start a transfer', transfer.status === 404, String(transfer.status));

  const preparer = id('mem');
  const preparerPerson = id('id');
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${preparerPerson}', 'customer', '${id('prep')}@example.test', 'Preparer', 'active')`);
  await sql(`INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${preparer}', '${ownerA.company}', '${preparerPerson}', 'active')`);
  await sql(`INSERT INTO membership_roles (company_id, membership_id, role, status) VALUES ('${ownerA.company}', '${preparer}', 'preparer', 'active')`);
  const noRoleReason = await call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, {
    cookie: ownerA.cookie, body: { roles: ['auditor'], reason: '  ' },
  });
  check('role editor requires a reason', noRoleReason.status === 400 && noRoleReason.json?.error === 'reason_required');
  const swapRole = (roles) => call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, {
    cookie: ownerA.cookie, body: { roles, reason: 'Separate audit duties' },
  });
  const memberPath = (member = preparer) => `/api/companies/${ownerA.company}/members/${member}`;
  const deniedChange = (url, roles, cookie = ownerA.cookie, expected_version) =>
    call('POST', url, { cookie, body: { roles, reason: 'Change must be denied', expected_version } });
  const roleBefore = data(await sql(`SELECT company_id, membership_id, role, status FROM membership_roles ORDER BY company_id, membership_id, role;
    SELECT id, reason FROM customer_audit WHERE action = 'membership_roles' ORDER BY id`));
  const denials = [
    await deniedChange(memberPath(managerMember), ['reviewer'], await login(managerEmail)),
    await deniedChange(memberPath(ownerA.member), ['reviewer'], await login(managerEmail)),
    await deniedChange(memberPath(), ['owner']),
    await deniedChange(memberPath(ownerB.member), ['reviewer']),
    await deniedChange(memberPath(), ['reviewer'], ownerA.cookie, '0'),
  ];
  const roleAfter = data(await sql(`SELECT company_id, membership_id, role, status FROM membership_roles ORDER BY company_id, membership_id, role;
    SELECT id, reason FROM customer_audit WHERE action = 'membership_roles' ORDER BY id`));
  check('self, owner target, owner grant, foreign member and stale version leave roles and audit unchanged',
    denials.map(({ status }) => status).join(',') === '403,403,403,404,409'
    && JSON.stringify(roleBefore) === JSON.stringify(roleAfter), denials.map(({ status }) => status).join(','));
  const swapped = await swapRole(['auditor']);
  const switchedRoles = data(await sql(`SELECT role FROM membership_roles WHERE membership_id = '${preparer}' AND status = 'active'`));
  check('role swap replaces the set atomically', swapped.status === 200 && switchedRoles.map((row) => row.role).join(',') === 'auditor');
  await swapRole(['preparer']);
  const openWrite = await call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, {
    cookie: ownerA.cookie,
    body: { assign: 'reviewer', reason: 'Posting review' },
  });
  await sql(`UPDATE companies SET status = 'suspended' WHERE id = '${ownerA.company}'`);
  const blockedWrite = await call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, {
    cookie: ownerA.cookie,
    body: { assign: 'closer', reason: 'Month close' },
  });
  check('active company accepts a role write', openWrite.status === 200, String(openWrite.status));
  check('suspended company rejects a write', blockedWrite.status === 403, String(blockedWrite.status));
  await sql(`UPDATE companies SET status = 'active' WHERE id = '${ownerA.company}'`);

  const stale = await call('POST', `/api/companies/${ownerA.company}/transfer`, {
    cookie: ownerA.cookie,
    body: { successor_membership_id: managerMember, reason: 'before step-up', keep_outgoing: true },
  });
  const stepped = await call('POST', '/api/step-up', { cookie: ownerA.cookie, body: { password } });
  await sql(`UPDATE sessions SET step_up_at = '2020-01-01T00:00:00.000Z' WHERE identity_id = '${ownerA.person}' AND status = 'active'`);
  const staleAgain = await call('POST', `/api/companies/${ownerA.company}/transfer`, {
    cookie: ownerA.cookie,
    body: { successor_membership_id: managerMember, reason: 'stale step-up', keep_outgoing: true },
  });
  check('missing step-up is rejected', stale.status === 401 && stale.json?.error === 'step_up_required', JSON.stringify(stale.json));
  check('step-up succeeds', stepped.status === 200, String(stepped.status));
  check('stale step-up is rejected', staleAgain.status === 401 && staleAgain.json?.error === 'step_up_required', JSON.stringify(staleAgain.json));

  const replacedEmail = `${id('old')}@example.test`;
  const oldLink = pair();
  const requestId = id('req');
  await sql(`INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${ownerB.company}', '${replacedEmail}', NULL, '${oldLink.hash}', '[]', 'invitation', 'pending', '${hoursFromNow(2)}')`);
  await sql(`INSERT INTO login_requests (id, company_id, email_normalized, roles_json, purpose, status) VALUES ('${requestId}', '${ownerB.company}', '${replacedEmail}', '["preparer"]', 'replacement', 'pending')`);
  const fulfill = await call('POST', `/api/admin/requests/${requestId}`, { cookie: second, body: { decision: 'fulfill' } });
  const oldPreview = await call('POST', '/api/invitations/preview', { body: { token: oldLink.token } });
  check('replacement invitation kills the previous link', oldPreview.status === 404 && fulfill.status !== 401 && fulfill.status !== 403, `fulfill ${fulfill.status} preview ${oldPreview.status}`);

  const expired = pair();
  await sql(`INSERT INTO invitations (id, company_id, email_normalized, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${ownerB.company}', '${id('late')}@example.test', '${expired.hash}', '[]', 'invitation', 'pending', '${hoursFromNow(-5)}')`);
  const expiredPreview = await call('POST', '/api/invitations/preview', { body: { token: expired.token } });
  check('link older than 4 hours is rejected', expiredPreview.status === 404, String(expiredPreview.status));

  const prepEmail = `${id('prep')}@example.test`;
  const prepPerson = id('id');
  const prepMember = id('mem');
  const prepLink = pair();
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${prepPerson}', 'customer', '${prepEmail}', 'Invited Preparer', 'active')`);
  await sql(`INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${prepMember}', '${ownerB.company}', '${prepPerson}', 'pending')`);
  await sql(`INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${ownerB.company}', '${prepEmail}', '${prepPerson}', '${prepLink.hash}', '["preparer"]', 'invitation', 'pending', '${hoursFromNow(2)}')`);
  const prepAccepted = await acceptLink(prepLink.token);
  const prepRoles = rows(await sql(`SELECT role, status FROM membership_roles WHERE company_id = '${ownerB.company}' AND membership_id = '${prepMember}' AND status = 'active'`)).filter((row) => row.role);
  const prepOnly = prepRoles.length === 1 && prepRoles[0].role === 'preparer';
  check('preparer invite yields only preparer', prepAccepted.status === 200 && prepOnly, `${prepAccepted.status} ${JSON.stringify(prepRoles)}`);

  const listed = await call('GET', '/api/admin/companies', { cookie: second });
  const hidden = await call('GET', '/api/admin/companies', { cookie: ownerA.cookie });
  const names = (listed.json?.companies ?? []).map((row) => row.name);
  check('operator can list companies', listed.status === 200 && names.includes('Company A') && names.includes('Company B'), `${listed.status} ${names.join(',')}`);
  check('customer cannot list companies', hidden.status === 403, String(hidden.status));

  await sql(`UPDATE companies SET status = 'past_due' WHERE id = '${ownerA.company}'`);
  await sql(`INSERT INTO subscription_events (id, company_id, from_status, to_status, actor_id, reason, effective_at, recorded_at) VALUES ('${id('sub')}', '${ownerA.company}', 'active', 'past_due', '${ownerA.person}', 'day 8', '${hoursFromNow(-7 * 24)}', '${hoursFromNow(0)}')`);
  const pastGrace = await call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, { cookie: ownerA.cookie, body: { assign: 'closer', reason: 'Month close' } });
  await sql(`INSERT INTO subscription_events (id, company_id, from_status, to_status, actor_id, reason, effective_at, recorded_at) VALUES ('${id('sub')}', '${ownerA.company}', 'past_due', 'past_due', '${ownerA.person}', 'day 1', '${hoursFromNow(-1)}', '${hoursFromNow(0)}')`);
  const duringGrace = await call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, { cookie: ownerA.cookie, body: { assign: 'closer', reason: 'Month close' } });
  check('past-due day 8 blocks a role write', pastGrace.status === 403, String(pastGrace.status));
  check('past-due day 1 still allows a role write', duringGrace.status === 200, String(duringGrace.status));

  const auditAt = hoursFromNow(1);
  const insertAudit = (company, actor, tag) => `INSERT INTO customer_audit
    (id, action_id, at, actor_kind, actor_id, company_id, action, target, reason, request_id)
    VALUES ('${tag}', '${tag}', '${auditAt}', 'customer', '${actor}', '${company}', 'journal_discard', 'draft-1', 'Duplicate draft', '${tag}')`;
  await sql(Array.from({ length: 101 }, (_, i) => insertAudit(ownerA.company, ownerA.person, `test-audit-${String(i).padStart(3, '0')}`)).join('; '));
  await sql(insertAudit(ownerB.company, ownerB.person, 'test-000-foreign'));
  const auditPath = `/api/companies/${ownerA.company}/audit`;
  const fetchAudit = (suffix = '', cookie = ownerA.cookie) => call('GET', auditPath + suffix, { cookie });
  const auditFirst = await fetchAudit();
  const auditSecond = await fetchAudit(`?before=${encodeURIComponent(auditFirst.json?.next)}`);
  const auditMax = await fetchAudit('?limit=101');
  check('audit defaults to 50 and caps pages at 100', auditFirst.json?.items?.length === 50 && auditMax.json?.items?.length === 100);
  check('audit cursor breaks timestamp ties without overlap', auditFirst.json?.items?.[0]?.id === 'test-audit-100'
    && auditFirst.json?.items?.[49]?.id === 'test-audit-051' && auditSecond.json?.items?.[0]?.id === 'test-audit-050');
  const foreignCursor = await call('GET', `/api/companies/${ownerB.company}/audit?before=${encodeURIComponent(auditFirst.json?.next)}`, { cookie: ownerB.cookie });
  const ownRows = new Set(data(await sql(`SELECT id FROM customer_audit WHERE company_id = '${ownerB.company}'`)).map((row) => row.id));
  check('a valid cursor from another company never exposes its events', auditFirst.json?.next && foreignCursor.status === 200
    && foreignCursor.json?.items?.[0]?.id === 'test-000-foreign' && foreignCursor.json.items.every((row) => ownRows.has(row.id)));
  const auditTail = await fetchAudit(`?before=${encodeURIComponent(auditMax.json?.next)}`);
  check('company audit returns actor name, target, action and reason', auditTail.json?.items?.some((row) =>
    row.id === 'test-audit-000' && row.actor_name === 'Company A owner' && row.action === 'journal_discard'
    && row.target === 'draft-1' && row.target_label === 'draft-1' && row.reason === 'Duplicate draft') && auditTail.json?.items?.some((row) =>
    row.action === 'membership_roles' && row.target === preparer && row.target_label === 'Preparer' && row.reason === 'Separate audit duties') && auditTail.json?.next === null);
  check('company audit refuses foreign and operator sessions, and invalid cursor', (await fetchAudit('', ownerB.cookie)).status === 404
    && (await fetchAudit('', second)).status === 404 && (await fetchAudit('?before=invalid')).status === 400);
  const auditManager = await fetchAudit('', await login(managerEmail));
  check('audit is readable by non-owner members', auditManager.status === 200);
  const beforeEnd = await call('GET', `/api/companies/${ownerB.company}/sessions`, { cookie: ownerB.cookie });
  const endedContext = beforeEnd.json?.sessions?.[0]?.id;
  await sql(`UPDATE companies SET status = 'ended' WHERE id = '${ownerB.company}'`);
  const endedSessions = await call('GET', `/api/companies/${ownerB.company}/sessions`, { cookie: ownerB.cookie });
  const endedRevoke = await call('POST', `/api/companies/${ownerB.company}/sessions/${endedContext}/revoke`, { cookie: second });
  check('ended company cannot list sessions', endedSessions.status === 404, String(endedSessions.status));
  check('operator cannot revoke a session after the company ends', Boolean(endedContext) && endedRevoke.status === 404, `${endedRevoke.status} ${JSON.stringify(endedRevoke.json)}`);

  // ---- Ledger reference records: chart, contacts, periods, settings (PR1) ----
  {
  const LA = await seedOwner(`${id('la')}@example.test`, 'Ledger A', 10);
  const LB = await seedOwner(`${id('lb')}@example.test`, 'Ledger B', 10);
  const base = (owner) => `/api/companies/${owner.company}`;
  const A = base(LA);
  const B = base(LB);
  const nine = ['1-1010', '1-1015', '1-1020', '2-1010', '3-1010', '3-2010', '4-1010', '5-1010', '5-1030'];

  const seeded = await call('GET', `${A}/accounts?limit=100`, { cookie: LA.cookie });
  const seededCodes = (seeded.json?.items ?? []).map((row) => row.code);
  check('new company has exactly the nine starter accounts', seeded.status === 200 && JSON.stringify(seededCodes) === JSON.stringify(nine), JSON.stringify(seededCodes));
  check('starter names are Indonesian', (seeded.json?.items ?? []).map((row) => row.name).join('|') === 'Kas|Bank|Piutang usaha|Utang usaha|Modal disetor|Saldo laba|Pendapatan|Beban usaha|Beban administrasi bank');
  const counter = data(await sql(`SELECT last_seq FROM ledger_counters WHERE company_id = '${LA.company}'`));
  check('ledger counter starts at 0', counter.length === 1 && counter[0].last_seq === 0, JSON.stringify(counter));
  const settings0 = await call('GET', `${A}/ledger-settings`, { cookie: LA.cookie });
  check('ledger settings start with solo off', settings0.status === 200 && settings0.json?.item?.solo_override === false && settings0.json?.item?.row_version === '1', JSON.stringify(settings0.json));
  const periods0 = await call('GET', `${A}/periods`, { cookie: LA.cookie });
  check('current month period is seeded open', periods0.status === 200 && periods0.json?.items?.length === 1 && periods0.json.items[0].status === 'open', JSON.stringify(periods0.json));
  const page1 = await call('GET', `${A}/accounts?limit=4`, { cookie: LA.cookie });
  const page2 = await call('GET', `${A}/accounts?limit=4&after=${page1.json?.next}`, { cookie: LA.cookie });
  check('account list pages by code', page1.json?.items?.length === 4 && page1.json?.next === '2-1010' && page2.json?.items?.[0]?.code === '3-1010', JSON.stringify([page1.json?.next, page2.json?.items?.[0]?.code]));

  // Role matrix
  const staff = {};
  for (const role of ['manager', 'preparer', 'reviewer', 'closer', 'auditor']) staff[role] = await seedMember(LA.company, role);
  staff.owner = LA;
  const matrix = {
    // role: [create account, create contact, create period, change settings]
    owner: [true, true, true, true],
    manager: [true, true, true, true],
    preparer: [false, true, false, false],
    reviewer: [false, false, false, false],
    closer: [false, false, true, false],
    auditor: [false, false, false, false],
  };
  let month = 0;
  for (const [role, [chart, contact, period, setting]] of Object.entries(matrix)) {
    const who = staff[role];
    const reads = await Promise.all(['accounts', 'contacts', 'periods', 'ledger-settings'].map((name) => call('GET', `${A}/${name}`, { cookie: who.cookie })));
    check(`${role} can read every book list`, reads.every((r) => r.status === 200), reads.map((r) => r.status).join(','));
    const acc = await call('POST', `${A}/accounts`, { cookie: who.cookie, body: { code: `9-${role.length}00${month}`, name: `Akun ${role}`, kind: 'expense' } });
    check(`${role} chart write ${chart ? 'allowed' : 'is 403'}`, chart ? acc.status === 201 : acc.status === 403, `${acc.status} ${JSON.stringify(acc.json)}`);
    const con = await call('POST', `${A}/contacts`, { cookie: who.cookie, body: { name: `Kontak ${role}`, kind: 'customer' } });
    check(`${role} contact write ${contact ? 'allowed' : 'is 403'}`, contact ? con.status === 201 : con.status === 403, `${con.status} ${JSON.stringify(con.json)}`);
    month += 1;
    const per = await call('POST', `${A}/periods`, { cookie: who.cookie, body: { year: 2030, month } });
    check(`${role} period create ${period ? 'allowed' : 'is 403'}`, period ? per.status === 201 : per.status === 403, `${per.status} ${JSON.stringify(per.json)}`);
    const cur = (await call('GET', `${A}/ledger-settings`, { cookie: who.cookie })).json?.item;
    const set = await call('POST', `${A}/ledger-settings`, { cookie: who.cookie, body: { solo_override: !cur.solo_override, expected_version: cur.row_version, reason: `uji ${role}` } });
    check(`${role} settings write ${setting ? 'allowed' : 'is 403'}`, setting ? set.status === 200 : set.status === 403, `${set.status} ${JSON.stringify(set.json)}`);
  }
  const noOrigin = await call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: 'x', kind: 'other' }, withOrigin: false });
  const signedOut = await call('GET', `${A}/accounts`);
  check('write without origin is 403', noOrigin.status === 403, String(noOrigin.status));
  check('books routes need a session', signedOut.status === 401, String(signedOut.status));

  // Tenant isolation: foreign ids, foreign company URL, company id in a body
  const accountB = (await call('POST', `${B}/accounts`, { cookie: LB.cookie, body: { code: '1-8000', name: 'Hanya B', kind: 'asset' } })).json?.item;
  const contactB = (await call('POST', `${B}/contacts`, { cookie: LB.cookie, body: { name: 'Pelanggan B', kind: 'customer' } })).json?.item;
  check('company B records exist', Boolean(accountB?.id && contactB?.id), JSON.stringify([accountB, contactB]));
  const foreign = await Promise.all([
    call('GET', `${B}/accounts`, { cookie: LA.cookie }),
    call('GET', `${A}/accounts/${accountB.id}`, { cookie: LA.cookie }),
    call('GET', `${A}/accounts/${accountB.id}/history`, { cookie: LA.cookie }),
    call('POST', `${A}/accounts/${accountB.id}`, { cookie: LA.cookie, body: { code: '1-8000', name: 'Dibajak', expected_version: '1' } }),
    call('POST', `${A}/accounts/${accountB.id}/archive`, { cookie: LA.cookie, body: { expected_version: '1', reason: 'uji' } }),
    call('GET', `${A}/contacts/${contactB.id}`, { cookie: LA.cookie }),
    call('POST', `${A}/contacts/${contactB.id}`, { cookie: LA.cookie, body: { name: 'Dibajak', kind: 'other', expected_version: '1' } }),
    call('GET', `${A}/contacts/${contactB.id}/history`, { cookie: LA.cookie }),
    call('GET', `${A}/accounts/does-not-exist`, { cookie: LA.cookie }),
    call('POST', `${A}/accounts`, { cookie: LA.cookie, body: { code: '1-8100', name: 'Anak asing', kind: 'asset', parent_id: accountB.id } }),
    call('GET', `${B}/accounts`, { cookie: second }),
  ]);
  check('foreign and missing ids all answer the same 404', foreign.every((r) => r.status === 404 && r.json?.error === 'not_found'), foreign.map((r) => r.status).join(','));
  const bodyCompany = await call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: 'X', kind: 'other', company_id: LB.company } });
  check('a company id in the body is rejected', bodyCompany.status === 400, `${bodyCompany.status} ${JSON.stringify(bodyCompany.json)}`);
  const stillB = await call('GET', `${B}/accounts/${accountB.id}`, { cookie: LB.cookie });
  check('foreign attempts changed nothing', stillB.json?.item?.name === 'Hanya B' && stillB.json?.item?.row_version === '1' && stillB.json?.item?.status === 'active', JSON.stringify(stillB.json));
  const listA = await call('GET', `${A}/accounts?limit=100`, { cookie: LA.cookie });
  const listB = await call('GET', `${B}/accounts?limit=100`, { cookie: LB.cookie });
  const idsA = new Set((listA.json?.items ?? []).map((row) => row.id));
  const codesA = (listA.json?.items ?? []).map((row) => row.code);
  const codesB = (listB.json?.items ?? []).map((row) => row.code);
  check('two companies keep separate charts', listB.status === 200 && !idsA.has(accountB.id) && !codesA.includes('1-8000') && codesB.includes('1-8000') && codesB.length === 10, `${codesA.length} ${codesB.length}`);

  // Account rules and version conflicts
  const parent = (await call('POST', `${A}/accounts`, { cookie: LA.cookie, body: { code: '1-2000', name: 'Aset tetap', kind: 'asset' } })).json?.item;
  const child = await call('POST', `${A}/accounts`, { cookie: LA.cookie, body: { code: '1-2010', name: 'Kendaraan', kind: 'asset', parent_id: parent?.id } });
  check('child account under an active parent', child.status === 201 && child.json?.item?.parent_id === parent?.id, JSON.stringify(child.json));
  const wrongKind = await call('POST', `${A}/accounts`, { cookie: LA.cookie, body: { code: '2-2010', name: 'Salah', kind: 'liability', parent_id: parent?.id } });
  check('child of another kind is 400', wrongKind.status === 400 && wrongKind.json?.error === 'invalid_parent', JSON.stringify(wrongKind.json));
  const dup = await call('POST', `${A}/accounts`, { cookie: LA.cookie, body: { code: '1-1010', name: 'Kas dobel', kind: 'asset' } });
  const sameCodeOtherCompany = await call('POST', `${B}/accounts`, { cookie: LB.cookie, body: { code: '1-2000', name: 'Aset tetap B', kind: 'asset' } });
  check('duplicate code is 409 inside one company only', dup.status === 409 && dup.json?.error === 'code_taken' && sameCodeOtherCompany.status === 201, `${dup.status} ${sameCodeOtherCompany.status}`);
  const badCode = await call('POST', `${A}/accounts`, { cookie: LA.cookie, body: { code: 'ABC', name: 'Salah', kind: 'asset' } });
  const badKind = await call('POST', `${A}/accounts`, { cookie: LA.cookie, body: { code: '1-9', name: 'Salah', kind: 'profit' } });
  const classBody = await call('POST', `${A}/accounts/${parent?.id}`, { cookie: LA.cookie, body: { code: '1-2000', name: 'x', kind: 'liability', expected_version: '1' } });
  check('invalid account input is 400', badCode.status === 400 && badKind.status === 400 && classBody.status === 400, `${badCode.status} ${badKind.status} ${classBody.status}`);
  const writers = await Promise.all([1, 2].map((n) => call('POST', `${A}/accounts/${parent?.id}`, { cookie: LA.cookie, body: { code: '1-2000', name: `Aset tetap ${n}`, expected_version: '1', reason: 'balapan' } })));
  const outcome = writers.map((r) => r.status).sort().join(',');
  check('two writers on one version: one 200, one 409', outcome === '200,409', outcome);
  const stale = await call('POST', `${A}/accounts/${parent?.id}`, { cookie: LA.cookie, body: { code: '1-2000', name: 'Basi', expected_version: '1' } });
  check('stale version is 409 conflict', stale.status === 409 && stale.json?.error === 'conflict', JSON.stringify(stale.json));
  const archived = await call('POST', `${A}/accounts/${parent?.id}/archive`, { cookie: LA.cookie, body: { expected_version: '2', reason: 'tidak dipakai' } });
  const noReason = await call('POST', `${A}/accounts/${parent?.id}/archive`, { cookie: LA.cookie, body: { expected_version: '3', reason: '  ' } });
  const archivedAgain = await call('POST', `${A}/accounts/${parent?.id}/archive`, { cookie: LA.cookie, body: { expected_version: '3', reason: 'lagi' } });
  const reactivated = await call('POST', `${A}/accounts/${parent?.id}/reactivate`, { cookie: LA.cookie, body: { expected_version: '3', reason: 'dipakai lagi' } });
  check('archive then reactivate with reasons', archived.status === 200 && archived.json?.item?.status === 'archived' && noReason.status === 400 && archivedAgain.status === 409 && reactivated.json?.item?.status === 'active' && reactivated.json?.item?.row_version === '4', JSON.stringify([archived.status, noReason.status, archivedAgain.status, reactivated.json]));
  const archivedParentChild = await call('POST', `${A}/accounts/${parent?.id}/archive`, { cookie: LA.cookie, body: { expected_version: '4', reason: 'tutup' } });
  const orphan = await call('POST', `${A}/accounts`, { cookie: LA.cookie, body: { code: '1-2020', name: 'Anak arsip', kind: 'asset', parent_id: parent?.id } });
  check('an archived parent takes no new child', archivedParentChild.status === 200 && orphan.status === 400 && orphan.json?.error === 'invalid_parent', `${orphan.status} ${JSON.stringify(orphan.json)}`);
  const history = await call('GET', `${A}/accounts/${parent?.id}/history`, { cookie: LA.cookie });
  const actions = (history.json?.items ?? []).map((row) => row.action).join(',');
  check('account history keeps every revision newest first', history.status === 200 && actions === 'archive,reactivate,archive,update,create', actions);
  check('history carries reason, actor name and snapshot', history.json?.items?.[1]?.reason === 'dipakai lagi' && history.json.items[1].actor_name === 'Ledger A owner' && history.json.items[4].snapshot?.code === '1-2000', JSON.stringify(history.json?.items?.[1]));
  const audits = data(await sql(`SELECT action, actor_id FROM customer_audit WHERE company_id = '${LA.company}' AND target = '${parent?.id}' ORDER BY at`));
  check('each account write is audited with the actor', audits.length === 5 && audits.every((row) => row.actor_id === LA.person), JSON.stringify(audits));
  const paged = await call('GET', `${A}/accounts/${parent?.id}/history?limit=2`, { cookie: LA.cookie });
  const pagedNext = await call('GET', `${A}/accounts/${parent?.id}/history?limit=2&before=${paged.json?.next_before}`, { cookie: LA.cookie });
  check('history pages with before', paged.json?.items?.length === 2 && paged.json?.next_before === '4' && pagedNext.json?.items?.[0]?.version === '3', JSON.stringify([paged.json?.next_before, pagedNext.json?.items?.[0]?.version]));

  // Contacts
  const contact = (await call('POST', `${A}/contacts`, { cookie: staff.preparer.cookie, body: { name: 'PT Maju Jaya', kind: 'both', address: 'Jl. Mawar 1', email: 'kas@maju.co.id' } })).json?.item;
  const badEmail = await call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: 'Salah', kind: 'other', email: 'bukan-email' } });
  const edited = await call('POST', `${A}/contacts/${contact?.id}`, { cookie: staff.manager.cookie, body: { name: 'PT Maju Jaya Abadi', kind: 'customer', address: 'Jl. Mawar 2', email: '', expected_version: '1' } });
  const reviewerEdit = await call('POST', `${A}/contacts/${contact?.id}`, { cookie: staff.reviewer.cookie, body: { name: 'x', kind: 'other', expected_version: '2' } });
  const staleEdit = await call('POST', `${A}/contacts/${contact?.id}`, { cookie: LA.cookie, body: { name: 'Basi', kind: 'other', expected_version: '1' } });
  const contactArchive = await call('POST', `${A}/contacts/${contact?.id}/archive`, { cookie: staff.preparer.cookie, body: { expected_version: '2', reason: 'dobel' } });
  const closerArchive = await call('POST', `${A}/contacts/${contact?.id}/reactivate`, { cookie: staff.closer.cookie, body: { expected_version: '3', reason: 'uji' } });
  check('contact edit and archive keep versions', badEmail.status === 400 && edited.json?.item?.row_version === '2' && edited.json.item.address === 'Jl. Mawar 2' && reviewerEdit.status === 403 && staleEdit.status === 409 && contactArchive.json?.item?.status === 'archived' && closerArchive.status === 403, JSON.stringify([badEmail.status, edited.json, reviewerEdit.status, staleEdit.status, contactArchive.json, closerArchive.status]));
  const contactList = await call('GET', `${A}/contacts?limit=2`, { cookie: staff.auditor.cookie });
  const contactNext = await call('GET', `${A}/contacts?limit=2&after_name=${encodeURIComponent(contactList.json?.next?.name)}&after_id=${contactList.json?.next?.id}`, { cookie: staff.auditor.cookie });
  check('contact list pages by name and id', contactList.json?.items?.length === 2 && contactList.json?.next && contactNext.status === 200, JSON.stringify([contactList.json, contactNext.status]));
  const contactHistory = await call('GET', `${A}/contacts/${contact?.id}/history`, { cookie: staff.auditor.cookie });
  check('contact history lists create, update, archive', (contactHistory.json?.items ?? []).map((r) => r.action).join(',') === 'archive,update,create', JSON.stringify(contactHistory.json));

  // Periods: lock and reopen persist across a new session
  const created = await call('POST', `${A}/periods`, { cookie: staff.closer.cookie, body: { year: 2031, month: 2 } });
  const dupPeriod = await call('POST', `${A}/periods`, { cookie: staff.closer.cookie, body: { year: 2031, month: 2 } });
  const badPeriod = await call('POST', `${A}/periods`, { cookie: staff.closer.cookie, body: { year: 2031, month: 13 } });
  check('period create, duplicate and bad month', created.status === 201 && created.json?.item?.id === '2031-02' && dupPeriod.status === 409 && badPeriod.status === 400, `${created.status} ${dupPeriod.status} ${badPeriod.status}`);
  const lockNoReason = await call('POST', `${A}/periods/2031-02/lock`, { cookie: staff.closer.cookie, body: { expected_version: '1', reason: '' } });
  const locked = await call('POST', `${A}/periods/2031-02/lock`, { cookie: staff.closer.cookie, body: { expected_version: '1', reason: 'Tutup Februari' } });
  const lockedAgain = await call('POST', `${A}/periods/2031-02/lock`, { cookie: staff.closer.cookie, body: { expected_version: '2', reason: 'lagi' } });
  const reviewerLock = await call('POST', `${A}/periods/2031-03/lock`, { cookie: staff.reviewer.cookie, body: { expected_version: '1', reason: 'x' } });
  const missingPeriod = await call('POST', `${A}/periods/2031-04/lock`, { cookie: staff.closer.cookie, body: { expected_version: '1', reason: 'x' } });
  const foreignPeriod = await call('POST', `${B}/periods/2031-02/lock`, { cookie: staff.closer.cookie, body: { expected_version: '1', reason: 'x' } });
  check('lock needs a reason, a period and the right role', lockNoReason.status === 400 && lockNoReason.json?.error === 'reason_required' && locked.status === 200 && locked.json?.item?.status === 'locked' && lockedAgain.status === 409 && reviewerLock.status === 403 && missingPeriod.status === 404 && foreignPeriod.status === 404, JSON.stringify([lockNoReason.status, locked.status, lockedAgain.status, reviewerLock.status, missingPeriod.status, foreignPeriod.status]));
  const reopenNoReason = await call('POST', `${A}/periods/2031-02/reopen`, { cookie: staff.closer.cookie, body: { expected_version: '2' } });
  const reopened = await call('POST', `${A}/periods/2031-02/reopen`, { cookie: staff.closer.cookie, body: { expected_version: '2', reason: 'Koreksi faktur' } });
  const relocked = await call('POST', `${A}/periods/2031-02/lock`, { cookie: staff.manager.cookie, body: { expected_version: '3', reason: 'Selesai koreksi' } });
  check('reopen needs a reason and relock works', reopenNoReason.status === 400 && reopened.json?.item?.status === 'open' && reopened.json.item.row_version === '3' && relocked.json?.item?.status === 'locked', JSON.stringify([reopenNoReason.status, reopened.json, relocked.json]));
  const closerAgain = await login(staff.closer.email);
  const afterLogin = await call('GET', `${A}/periods`, { cookie: closerAgain });
  const persisted = (afterLogin.json?.items ?? []).find((row) => row.id === '2031-02');
  check('locked period survives a new session', persisted?.status === 'locked' && persisted.row_version === '4', JSON.stringify(persisted));
  const periodHistory = await call('GET', `${A}/periods/2031-02/history`, { cookie: closerAgain });
  check('period history keeps lock and reopen reasons', (periodHistory.json?.items ?? []).map((r) => `${r.action}:${r.reason ?? ''}`).join('|') === 'lock:Selesai koreksi|reopen:Koreksi faktur|lock:Tutup Februari|create:', JSON.stringify(periodHistory.json?.items?.map((r) => r.action)));
  const periodAudit = data(await sql(`SELECT action, reason FROM customer_audit WHERE company_id = '${LA.company}' AND target = '2031-02' ORDER BY at`));
  check('period changes are audited with reasons', periodAudit.length === 4 && periodAudit.filter((row) => row.reason).length === 3, JSON.stringify(periodAudit));
  const bPeriods = await call('GET', `${B}/periods?limit=100`, { cookie: LB.cookie });
  check('company B does not see company A periods', bPeriods.status === 200 && bPeriods.json.items.length === 1, JSON.stringify(bPeriods.json));
  const pagedPeriods = await call('GET', `${A}/periods?limit=2`, { cookie: LA.cookie });
  check('periods list newest first with a cursor', pagedPeriods.json?.items?.[0]?.id === '2031-02' && Boolean(pagedPeriods.json?.next), JSON.stringify(pagedPeriods.json));

  // Ledger settings reasons and history
  const soloNow = (await call('GET', `${A}/ledger-settings`, { cookie: LA.cookie })).json?.item;
  const soloNoReason = await call('POST', `${A}/ledger-settings`, { cookie: LA.cookie, body: { solo_override: !soloNow.solo_override, expected_version: soloNow.row_version, reason: '' } });
  const soloStale = await call('POST', `${A}/ledger-settings`, { cookie: LA.cookie, body: { solo_override: !soloNow.solo_override, expected_version: String(BigInt(soloNow.row_version) - 1n), reason: 'basi' } });
  const soloSame = await call('POST', `${A}/ledger-settings`, { cookie: LA.cookie, body: { solo_override: soloNow.solo_override, expected_version: soloNow.row_version, reason: 'sama' } });
  const soloFlip = await call('POST', `${A}/ledger-settings`, { cookie: LA.cookie, body: { solo_override: !soloNow.solo_override, expected_version: soloNow.row_version, reason: 'Usaha dijalankan satu orang' } });
  check('solo override needs a reason, a fresh version and a real change', soloNoReason.status === 400 && soloStale.status === 409 && soloSame.status === 409 && soloFlip.status === 200 && soloFlip.json?.item?.solo_override === !soloNow.solo_override, JSON.stringify([soloNoReason.status, soloStale.status, soloSame.status, soloFlip.json]));
  const soloHistory = await call('GET', `${A}/ledger-settings/history`, { cookie: staff.auditor.cookie });
  check('settings history records on and off with reasons', soloHistory.status === 200 && soloHistory.json.items[0].reason === 'Usaha dijalankan satu orang' && soloHistory.json.items.some((row) => row.action === 'seed'), JSON.stringify(soloHistory.json?.items?.map((r) => [r.action, r.reason])));
  const bSettings = await call('GET', `${B}/ledger-settings`, { cookie: LB.cookie });
  check('settings are per company', bSettings.json?.item?.solo_override === false && bSettings.json.item.row_version === '1', JSON.stringify(bSettings.json));

  // Role removed after login: the write batch itself refuses
  await sql(`UPDATE membership_roles SET status = 'inactive' WHERE company_id = '${LA.company}' AND membership_id = '${staff.manager.member}'`);
  const removed = await call('POST', `${A}/contacts`, { cookie: staff.manager.cookie, body: { name: 'Tanpa peran', kind: 'other' } });
  check('a removed role cannot write', removed.status === 403, String(removed.status));
  await sql(`UPDATE membership_roles SET status = 'active' WHERE company_id = '${LA.company}' AND membership_id = '${staff.manager.member}'`);

  // Multiline addresses, paged lists beyond one page, and server-side contact search
  const multiline = await call('POST', `${A}/contacts`, { cookie: staff.preparer.cookie, body: { name: 'Alamat Banyak Baris', kind: 'other', address: 'Jl. Mawar 1\r\nJakarta' } });
  const multilineEdit = await call('POST', `${A}/contacts/${multiline.json?.item?.id}`, { cookie: staff.preparer.cookie, body: { name: 'Alamat Banyak Baris', kind: 'other', address: 'Baris satu\nBaris dua\nBaris tiga', expected_version: '1' } });
  const tabAddress = await call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: 'Tab', kind: 'other', address: 'a\tb' } });
  const crAddress = await call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: 'CR', kind: 'other', address: 'a\rb' } });
  const newlineName = await call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: 'A\nB', kind: 'other' } });
  check('a multiline address saves with LF line breaks, other control characters are refused',
    multiline.status === 201 && multiline.json.item.address === 'Jl. Mawar 1\nJakarta' && multilineEdit.status === 200 && multilineEdit.json.item.address === 'Baris satu\nBaris dua\nBaris tiga'
      && tabAddress.status === 400 && tabAddress.json?.error === 'invalid_address' && crAddress.status === 400 && newlineName.status === 400,
    JSON.stringify([multiline.status, multilineEdit.status, tabAddress.status, crAddress.status, newlineName.status]));
  await sql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 130) INSERT INTO contacts (company_id, id, name_id, kind) SELECT '${LA.company}', printf('bulk-%04d', i), printf('Zeta %04d', i), 'other' FROM n`);
  const seen = [];
  let cursor = '';
  let pages = 0;
  do {
    const page = await call('GET', `${A}/contacts?limit=100${cursor}`, { cookie: staff.auditor.cookie });
    if (page.status !== 200) break;
    seen.push(...page.json.items.map((row) => row.name));
    cursor = page.json.next ? `&after_name=${encodeURIComponent(page.json.next.name)}&after_id=${encodeURIComponent(page.json.next.id)}` : '';
    pages += 1;
  } while (cursor && pages < 10);
  const zetas = seen.filter((name) => name.startsWith('Zeta '));
  check('following the cursor reaches every contact past the first page', pages >= 2 && zetas.length === 130 && zetas.at(-1) === 'Zeta 0130', `${pages} pages, ${zetas.length} zetas, last ${zetas.at(-1)}`);
  const found = await call('GET', `${A}/contacts?q=${encodeURIComponent('ZETA 0130')}`, { cookie: staff.auditor.cookie });
  await call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: 'Cari Surel', kind: 'other', email: 'cari@surel.test' } });
  const foundEmail = await call('GET', `${A}/contacts?q=${encodeURIComponent('SUREL.TEST')}`, { cookie: staff.auditor.cookie });
  const percent = await call('GET', `${A}/contacts?q=%25`, { cookie: staff.auditor.cookie });
  const underscore = await call('GET', `${A}/contacts?q=_`, { cookie: staff.auditor.cookie });
  const foundPaged = await call('GET', `${A}/contacts?q=zeta&limit=100`, { cookie: staff.auditor.cookie });
  const foundRest = await call('GET', `${A}/contacts?q=zeta&limit=100&after_name=${encodeURIComponent(foundPaged.json?.next?.name)}&after_id=${encodeURIComponent(foundPaged.json?.next?.id)}`, { cookie: staff.auditor.cookie });
  const longQuery = await call('GET', `${A}/contacts?q=${'x'.repeat(121)}`, { cookie: staff.auditor.cookie });
  const otherCompanySearch = await call('GET', `${B}/contacts?q=zeta`, { cookie: LB.cookie });
  check('contact search is server-side: name, email, case, literal wildcards, paging, length, company',
    found.json?.items?.length === 1 && found.json.items[0].name === 'Zeta 0130' && foundEmail.json?.items?.length === 1 && foundEmail.json.items[0].email === 'cari@surel.test'
      && percent.json?.items?.length === 0 && underscore.json?.items?.length === 0
      && foundPaged.json?.items?.length === 100 && foundRest.json?.items?.length === 30 && foundRest.json.next === null
      && longQuery.status === 400 && otherCompanySearch.json?.items?.length === 0,
    JSON.stringify([found.json?.items?.length, percent.json?.items?.length, underscore.json?.items?.length, foundPaged.json?.items?.length, foundRest.json?.items?.length, longQuery.status, otherCompanySearch.json?.items?.length]));

  // Subscription boundary
  const writeProbe = (n) => call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: `Langganan ${n}`, kind: 'other' } });
  const statusOf = async (status) => { await sql(`UPDATE companies SET status = '${status}' WHERE id = '${LA.company}'`); };
  await statusOf('suspended');
  const susRead = await call('GET', `${A}/accounts`, { cookie: LA.cookie });
  const susWrite = await writeProbe('suspended');
  const susMatrix = [];
  for (const [role, who] of Object.entries(staff)) {
    if (who.email) who.cookie = await login(who.email); // an earlier check signed this member in again
    const reads = await Promise.all(['accounts', 'contacts', 'periods'].map((name) => call('GET', `${A}/${name}`, { cookie: who.cookie })));
    const writes = await Promise.all([
      call('POST', `${A}/accounts`, { cookie: who.cookie, body: { code: '9-9999', name: 'Ditangguhkan', kind: 'expense' } }),
      call('POST', `${A}/contacts`, { cookie: who.cookie, body: { name: 'Ditangguhkan', kind: 'other' } }),
      call('POST', `${A}/periods`, { cookie: who.cookie, body: { year: 2040, month: 1 } }),
    ]);
    susMatrix.push([role, reads.map((r) => r.status).join('/'), writes.map((r) => r.status).join('/')]);
  }
  check('suspended: all six roles read the chart, contacts and periods and none writes',
    susMatrix.length === 6 && susMatrix.every(([, reads, writes]) => reads === '200/200/200' && writes === '403/403/403'), JSON.stringify(susMatrix));
  await statusOf('ended');
  const endRead = await call('GET', `${A}/accounts`, { cookie: LA.cookie });
  const endWrite = await writeProbe('ended');
  check('suspended reads but cannot write, ended does neither', susRead.status === 200 && susWrite.status === 403 && endRead.status === 403 && endWrite.status === 403, [susRead, susWrite, endRead, endWrite].map((r) => r.status).join(','));
  await statusOf('past_due');
  const noEvent = await writeProbe('no event');
  await sql(`INSERT INTO subscription_events (id, company_id, from_status, to_status, actor_id, reason, effective_at, recorded_at) VALUES ('${id('sub')}', '${LA.company}', 'active', 'past_due', '${LA.person}', 'old', '${hoursFromNow(-9 * 24)}', '${hoursFromNow(0)}')`);
  const day10 = await writeProbe('day 10');
  await sql(`INSERT INTO subscription_events (id, company_id, from_status, to_status, actor_id, reason, effective_at, recorded_at) VALUES ('${id('sub')}', '${LA.company}', 'past_due', 'past_due', '${LA.person}', 'new', '${hoursFromNow(-24)}', '${hoursFromNow(0)}')`);
  const day2 = await writeProbe('day 2');
  check('past due: no evidence and day 10 are refused, day 2 writes', noEvent.status === 403 && day10.status === 403 && day2.status === 201, [noEvent, day10, day2].map((r) => r.status).join(','));
  await statusOf('active');

  // Operator contexts cannot use customer book routes
  const operatorBooks = await call('GET', `${A}/accounts`, { cookie: second });
  check('an operator session cannot read a company chart', operatorBooks.status === 404, String(operatorBooks.status));

  // Seeding again changes nothing and keeps user records
  const beforeSeed = data(await sql(`SELECT (SELECT count(*) FROM accounts WHERE company_id = '${LA.company}') AS a, (SELECT count(*) FROM account_versions WHERE company_id = '${LA.company}') AS v, (SELECT name_id FROM accounts WHERE company_id = '${LA.company}' AND id = '${parent?.id}') AS n`));
  const migration = await readFile(path.join(root, 'crates/store/migrations/0003_ledger_reference.sql'), 'utf8');
  const backfill = migration.split('-- BACKFILL')[1].split('\n').slice(1).join('\n');
  for (let pass = 0; pass < 2; pass += 1) await sql(backfill);
  const afterSeed = data(await sql(`SELECT (SELECT count(*) FROM accounts WHERE company_id = '${LA.company}') AS a, (SELECT count(*) FROM account_versions WHERE company_id = '${LA.company}') AS v, (SELECT name_id FROM accounts WHERE company_id = '${LA.company}' AND id = '${parent?.id}') AS n`));
  const starters = data(await sql(`SELECT count(*) AS n FROM accounts WHERE company_id = '${LB.company}' AND id IN ('cash','bank','accounts-receivable','accounts-payable','paid-in-capital','retained-earnings','revenue','operating-expense','bank-fees')`));
  check('repeat seeding is idempotent and keeps user records', JSON.stringify(beforeSeed) === JSON.stringify(afterSeed) && starters[0]?.n === 9, JSON.stringify([beforeSeed, afterSeed, starters]));
  const stillNine = await call('GET', `${B}/accounts?limit=100`, { cookie: LB.cookie });
  check('company B chart unchanged after reseed', stillNine.json?.items?.length === 11, String(stillNine.json?.items?.length));
  }
  // ---- Manual journals: draft, post, reverse (PR2) ----
  {
  const JA = await seedOwner(`${id('ja')}@example.test`, 'Journal A', 12);
  const JB = await seedOwner(`${id('jb')}@example.test`, 'Journal B', 12);
  const J = `/api/companies/${JA.company}`;
  const JBP = `/api/companies/${JB.company}`;
  const crew = {};
  for (const role of ['preparer', 'reviewer', 'manager', 'closer', 'auditor']) crew[role] = await seedMember(JA.company, role);
  crew.owner = JA;
  const reviewer2 = await seedMember(JA.company, 'reviewer');
  const chart = (await call('GET', `${J}/accounts?limit=100`, { cookie: JA.cookie })).json.items;
  const acc = Object.fromEntries(Object.entries({ cash: '1-1010', bank: '1-1015', ar: '1-1020', revenue: '4-1010', opex: '5-1010', fees: '5-1030' }).map(([name, code]) => [name, chart.find((row) => row.code === code).id]));
  const day = '2031-03-15';
  const key = () => randomBytes(12).toString('hex');
  const two = (amount, debit = acc.fees, credit = acc.cash) => [
    { account_id: debit, debit: String(amount), credit: '0' },
    { account_id: credit, debit: '0', credit: String(amount) },
  ];
  const draft = (who, amount = 50000, extra = {}) => call('POST', `${J}/journals`, { cookie: who.cookie, body: { entry_date: day, memo: 'Biaya bank', lines: two(amount), ...extra } });
  const post = (who, entry, version, idempotency_key = key(), base = J) => call('POST', `${base}/journals/${entry}/post`, { cookie: who.cookie, body: { expected_version: version, idempotency_key } });
  const count = async (query) => data(await sql(query))[0]?.n;
  const counterOf = async (company) => data(await sql(`SELECT CAST(last_seq AS TEXT) AS n FROM ledger_counters WHERE company_id = '${company}'`))[0]?.n;

  // Drafts: no number, any month, role matrix, strict money
  const d1 = await draft(crew.preparer);
  const item1 = d1.json?.item;
  check('a preparer saves a draft: status draft, no number, version as text', d1.status === 201 && item1?.status === 'draft' && item1.ledger_seq === null && item1.number === null && typeof item1.row_version === 'string', JSON.stringify(d1.json));
  check('a draft does not touch the counter', (await counterOf(JA.company)) === '0');
  const got1 = await call('GET', `${J}/journals/${item1?.id}`, { cookie: crew.auditor.cookie });
  check('every role reads the draft with author, text amounts and names', got1.status === 200 && got1.json?.item?.drafted_by_name === 'preparer person' && got1.json.item.lines?.length === 2 && got1.json.item.lines[0].debit === '50000' && got1.json.item.lines[1].account_name === 'Kas' && got1.json.item.total === '50000', JSON.stringify(got1.json));
  const matrixDraft = {};
  for (const role of ['owner', 'manager', 'preparer', 'reviewer', 'closer', 'auditor']) {
    const made = await draft(crew[role]);
    const reads = await call('GET', `${J}/journals?status=draft`, { cookie: crew[role].cookie });
    matrixDraft[role] = made.status;
    check(`${role} reads the journal list`, reads.status === 200, String(reads.status));
  }
  check('only owner, manager and preparer draft', JSON.stringify(matrixDraft) === JSON.stringify({ owner: 201, manager: 201, preparer: 201, reviewer: 403, closer: 403, auditor: 403 }), JSON.stringify(matrixDraft));
  const strict = await Promise.all([
    draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: 5, credit: '0' }] }),
    draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: '1.5', credit: '0' }] }),
    draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: '1e3', credit: '0' }] }),
    draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: '-5', credit: '0' }] }),
    draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: '1.000', credit: '0' }] }),
    draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: '9223372036854775808', credit: '0' }] }),
    draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: '5', credit: '5' }] }),
    draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: '0', credit: '0' }] }),
    draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: '9223372036854775807', credit: '0' }, { account_id: acc.bank, debit: '1', credit: '0' }] }),
    draft(crew.preparer, 5, { entry_date: '2031-02-30' }),
    draft(crew.preparer, 5, { entry_date: '2031-2-3' }),
    draft(crew.preparer, 5, { memo: 'a\nb' }),
    draft(crew.preparer, 5, { company_id: JB.company }),
    call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: { entry_date: day, lines: Array.from({ length: 101 }, () => ({ account_id: acc.cash, debit: '1', credit: '0' })) } }),
  ]);
  const strictCodes = strict.map((r) => `${r.status}:${r.json?.error}`);
  check('money must be a plain digit string; fractions, exponents, signs, numbers, overflow, bad dates are refused', JSON.stringify(strictCodes) === JSON.stringify([
    '400:invalid_request', '422:invalid_amount', '422:invalid_amount', '422:invalid_amount', '422:invalid_amount', '422:amount_overflow', '422:line_one_side', '422:line_one_side', '422:amount_overflow',
    '422:invalid_date', '422:invalid_date', '422:invalid_memo', '400:invalid_request', '422:too_many_lines',
  ]), JSON.stringify(strictCodes));
  const huge = await draft(crew.preparer, 5, { lines: [{ account_id: acc.cash, debit: '9223372036854775807', credit: '0' }, { account_id: acc.bank, debit: '0', credit: '9223372036854775807' }] });
  const hugeGot = await call('GET', `${J}/journals/${huge.json?.item?.id}`, { cookie: crew.auditor.cookie });
  check('the largest i64 amount survives storage and the answer as exact text', huge.status === 201 && hugeGot.json?.item?.total === '9223372036854775807' && hugeGot.json.item.lines[0].debit === '9223372036854775807', JSON.stringify(hugeGot.json?.item?.total));
  const big = await call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: { entry_date: day, memo: 'x'.repeat(140_000), lines: [] } });
  check('a body over 128 KiB is refused', big.status === 413, String(big.status));

  // Another company's ids, archived and group accounts, control accounts
  const accountB = (await call('POST', `${JBP}/accounts`, { cookie: JB.cookie, body: { code: '1-8000', name: 'Hanya B', kind: 'asset' } })).json?.item;
  const draftB = (await call('POST', `${JBP}/journals`, { cookie: JB.cookie, body: { entry_date: day, lines: two(7000) } })).json?.item;
  const foreign = await Promise.all([
    draft(crew.preparer, 5, { lines: [{ account_id: accountB.id, debit: '5', credit: '0' }] }),
    call('GET', `${J}/journals/${draftB.id}`, { cookie: crew.auditor.cookie }),
    call('GET', `${J}/journals/${draftB.id}/history`, { cookie: crew.auditor.cookie }),
    call('POST', `${J}/journals/${draftB.id}/save`, { cookie: crew.preparer.cookie, body: { expected_version: draftB.row_version, entry_date: day, lines: [] } }),
    call('POST', `${J}/journals/${draftB.id}/discard`, { cookie: crew.preparer.cookie, body: { expected_version: draftB.row_version, reason: 'x' } }),
    post(crew.reviewer, draftB.id, draftB.row_version),
    call('POST', `${J}/journals/${draftB.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: day } }),
    call('GET', `${JBP}/journals/${draftB.id}`, { cookie: crew.auditor.cookie }),
    call('GET', `${J}/journals/nope`, { cookie: crew.auditor.cookie }),
  ]);
  check('another company\'s journal, account and a missing id all answer the same 404', foreign.every((r) => r.status === 404 && r.json?.error === 'not_found'), foreign.map((r) => r.status).join(','));
  const stillB = data(await sql(`SELECT status FROM journal_entries WHERE company_id = '${JB.company}' AND id = '${draftB.id}'`));
  check('foreign attempts left the other company\'s draft alone', stillB[0]?.status === 'draft');
  await call('POST', `${J}/accounts/${acc.bank}/archive`, { cookie: crew.owner.cookie, body: { expected_version: '1', reason: 'uji' } });
  const parentAcc = (await call('POST', `${J}/accounts`, { cookie: crew.owner.cookie, body: { code: '1-3000', name: 'Induk', kind: 'asset' } })).json?.item;
  await call('POST', `${J}/accounts`, { cookie: crew.owner.cookie, body: { code: '1-3010', name: 'Anak', kind: 'asset', parent_id: parentAcc.id } });
  const refused = await Promise.all([
    draft(crew.preparer, 5, { lines: two(5, acc.bank, acc.cash) }),
    draft(crew.preparer, 5, { lines: two(5, parentAcc.id, acc.cash) }),
    draft(crew.preparer, 5, { lines: two(5, acc.ar, acc.revenue) }),
  ]);
  const refusedCodes = refused.map((r) => `${r.status}:${r.json?.error}`).join();
  check('archived, group and control accounts cannot be on a draft', refusedCodes === '422:account_inactive,422:account_is_group,422:control_account', refusedCodes);

  // Save and discard: only the author; stale versions; history
  const saveBody = (version, extra = {}) => ({ expected_version: version, entry_date: day, memo: 'Revisi', lines: two(65000), ...extra });
  const savedByOther = await call('POST', `${J}/journals/${item1.id}/save`, { cookie: crew.manager.cookie, body: saveBody(item1.row_version) });
  const discardByOther = await call('POST', `${J}/journals/${item1.id}/discard`, { cookie: crew.manager.cookie, body: { expected_version: item1.row_version, reason: 'bukan milik saya' } });
  const saved = await call('POST', `${J}/journals/${item1.id}/save`, { cookie: crew.preparer.cookie, body: saveBody(item1.row_version) });
  const staleSave = await call('POST', `${J}/journals/${item1.id}/save`, { cookie: crew.preparer.cookie, body: saveBody(item1.row_version) });
  check('only the author edits or discards a draft; a stale save is 409', savedByOther.status === 403 && savedByOther.json?.error === 'not_author' && discardByOther.status === 403 && saved.status === 200 && staleSave.status === 409, [savedByOther.status, discardByOther.status, saved.status, staleSave.status].join());
  const afterSave = await call('GET', `${J}/journals/${item1.id}`, { cookie: crew.auditor.cookie });
  check('save replaced the lines and moved the version', afterSave.json?.item?.total === '65000' && afterSave.json.item.memo === 'Revisi' && BigInt(afterSave.json.item.row_version) > BigInt(item1.row_version), JSON.stringify(afterSave.json?.item?.total));
  const hist1 = await call('GET', `${J}/journals/${item1.id}/history`, { cookie: crew.auditor.cookie });
  check('history keeps a complete snapshot per save', hist1.status === 200 && hist1.json.items.map((r) => r.action).join() === 'save,create' && hist1.json.items[1].snapshot?.lines?.[0]?.debit === '50000' && hist1.json.items[0].snapshot?.lines?.[0]?.debit === '65000' && hist1.json.items[0].actor_name === 'preparer person', JSON.stringify(hist1.json?.items?.map((r) => r.action)));
  const toDiscard = (await draft(crew.preparer)).json.item;
  const noReason = await call('POST', `${J}/journals/${toDiscard.id}/discard`, { cookie: crew.preparer.cookie, body: { expected_version: toDiscard.row_version, reason: '' } });
  const discarded = await call('POST', `${J}/journals/${toDiscard.id}/discard`, { cookie: crew.preparer.cookie, body: { expected_version: toDiscard.row_version, reason: 'Salah input' } });
  const discardedList = await call('GET', `${J}/journals?status=discarded`, { cookie: crew.auditor.cookie });
  const savedDiscarded = await call('POST', `${J}/journals/${toDiscard.id}/save`, { cookie: crew.preparer.cookie, body: saveBody(discarded.json?.item?.row_version ?? '1') });
  const postDiscarded = await post(crew.reviewer, toDiscard.id, discarded.json?.item?.row_version ?? '1');
  check('discard needs a reason, is terminal and moves to the discarded list', noReason.status === 422 && discarded.status === 200 && discarded.json.item.status === 'discarded' && discardedList.json.items.some((r) => r.id === toDiscard.id) && savedDiscarded.status === 409 && postDiscarded.status === 409, [noReason.status, discarded.status, savedDiscarded.status, postDiscarded.status].join());

  // Posting: maker-checker, numbers, receipts
  const ownVersion = (await call('GET', `${J}/journals/${item1.id}`, { cookie: crew.auditor.cookie })).json.item.row_version;
  const prepPost = await post(crew.preparer, item1.id, ownVersion);
  const staleVersion = await post(crew.reviewer, item1.id, item1.row_version);
  const badKey = await post(crew.reviewer, item1.id, ownVersion, 'short');
  check('a preparer cannot post; a stale version is 409; a short key is 422', prepPost.status === 403 && staleVersion.status === 409 && badKey.status === 422 && badKey.json?.error === 'invalid_key', [prepPost.status, staleVersion.status, badKey.status].join());
  const postKey = key();
  const [click1, click2] = await Promise.all([post(crew.reviewer, item1.id, ownVersion, postKey), post(crew.reviewer, item1.id, ownVersion, postKey)]);
  const retry = await post(crew.reviewer, item1.id, ownVersion, postKey);
  const nums = [click1, click2, retry].map((r) => r.json?.item?.ledger_seq);
  check('a double click and a retry with one key: one number', [click1, click2, retry].every((r) => r.status === 200) && new Set(nums).size === 1 && nums[0] === '1' && click1.json.item.number === 'J-000001' && click1.json.item.status === 'posted' && click1.json.item.self_posted === false, JSON.stringify([click1.status, click2.status, retry.status, nums]));
  const afterPost = (await call('GET', `${J}/journals/${item1.id}`, { cookie: crew.auditor.cookie })).json.item;
  check('the posted journal names its poster and number', afterPost.posted_by_name === 'reviewer person' && afterPost.drafted_by_name === 'preparer person' && afterPost.number === 'J-000001' && afterPost.posted_at, JSON.stringify(afterPost));
  check('one receipt, one post audit row, one post version', (await count(`SELECT count(*) AS n FROM post_receipts WHERE company_id = '${JA.company}' AND entry_id = '${item1.id}'`)) === 1 && (await count(`SELECT count(*) AS n FROM customer_audit WHERE company_id = '${JA.company}' AND target = '${item1.id}' AND action = 'journal_post'`)) === 1 && (await count(`SELECT count(*) AS n FROM journal_versions WHERE company_id = '${JA.company}' AND entry_id = '${item1.id}' AND action = 'post'`)) === 1);
  check('the counter is 1', (await counterOf(JA.company)) === '1');
  const journalAudit = await call('GET', `${J}/audit?limit=100`, { cookie: crew.auditor.cookie });
  const journalAuditItems = journalAudit.json?.items ?? [];
  check('audit target labels resolve a posted journal, a draft, a period and an account', journalAudit.status === 200
    && journalAuditItems.some((row) => row.action === 'journal_post' && row.target === item1.id && row.target_label === 'J-000001')
    && journalAuditItems.some((row) => row.action === 'journal_discard' && row.target === toDiscard.id && row.target_label === 'Draf')
    && journalAuditItems.some((row) => row.action === 'period_create' && row.target === '2031-03' && row.target_label === 'Maret 2031')
    && journalAuditItems.some((row) => row.action === 'account_archive' && row.target === acc.bank && row.target_label === '1-1015 Bank'),
  JSON.stringify(journalAuditItems.map((row) => [row.action, row.target_label])));
  const englishAudit = await call('GET', `${J}/audit?limit=100&locale=en`, { cookie: crew.auditor.cookie });
  check('audit target labels follow the English locale', englishAudit.status === 200
    && englishAudit.json?.items?.some((row) => row.action === 'period_create' && row.target === '2031-03' && row.target_label === 'March 2031')
    && englishAudit.json?.items?.some((row) => row.action === 'journal_discard' && row.target === toDiscard.id && row.target_label === 'Draft'));
  const otherDraft = (await draft(crew.preparer)).json.item;
  const reusedKey = await post(crew.reviewer, otherDraft.id, otherDraft.row_version, postKey);
  check('the same key for another journal is 409, not a second number', reusedKey.status === 409 && reusedKey.json?.error === 'idempotency_conflict', JSON.stringify(reusedKey.json));
  const wrongVersionReuse = await post(crew.reviewer, item1.id, String(BigInt(ownVersion) + 1n), postKey);
  check('the same key with a changed version is 409', wrongVersionReuse.status === 409 && wrongVersionReuse.json?.error === 'idempotency_conflict', JSON.stringify(wrongVersionReuse.json));
  check('the refused key reuse did not take a number', (await counterOf(JA.company)) === '1');
  const postedEdit = await call('POST', `${J}/journals/${item1.id}/save`, { cookie: crew.preparer.cookie, body: saveBody(click1.json.item.row_version) });
  const postedDiscard = await call('POST', `${J}/journals/${item1.id}/discard`, { cookie: crew.preparer.cookie, body: { expected_version: click1.json.item.row_version, reason: 'x' } });
  check('a posted journal cannot be saved or discarded', postedEdit.status === 409 && postedDiscard.status === 409, `${postedEdit.status},${postedDiscard.status}`);
  const rawEdit = await sql(`UPDATE journal_entries SET memo = 'diubah' WHERE id = '${item1.id}'`).then(() => 'changed', (e) => (/final/i.test(String(e)) ? 'refused' : String(e)));
  const rawLine = await sql(`DELETE FROM journal_lines WHERE journal_entry_id = '${item1.id}'`).then(() => 'changed', (e) => (/draft journal/i.test(String(e)) ? 'refused' : String(e)));
  check('even direct SQL cannot change a posted journal', rawEdit === 'refused' && rawLine === 'refused', `${rawEdit} ${rawLine}`);

  // Maker-checker: self-posting needs solo mode
  const ownerDraft = (await draft(crew.owner)).json.item;
  const managerDraft = (await draft(crew.manager)).json.item;
  const selfBlocked = await Promise.all([post(crew.owner, ownerDraft.id, ownerDraft.row_version), post(crew.manager, managerDraft.id, managerDraft.row_version)]);
  check('an owner or manager cannot post their own draft by default', selfBlocked.every((r) => r.status === 403 && r.json?.error === 'maker_checker'), selfBlocked.map((r) => `${r.status}:${r.json?.error}`).join());
  const crossPost = await post(crew.manager, ownerDraft.id, ownerDraft.row_version);
  check('a manager posts the owner\'s draft', crossPost.status === 200 && crossPost.json.item.self_posted === false && crossPost.json.item.ledger_seq === '2', JSON.stringify(crossPost.json));
  const settingsNow = (await call('GET', `${J}/ledger-settings`, { cookie: crew.owner.cookie })).json.item;
  const soloOn = await call('POST', `${J}/ledger-settings`, { cookie: crew.owner.cookie, body: { solo_override: true, expected_version: settingsNow.row_version, reason: 'Usaha dijalankan satu orang' } });
  const selfAllowed = await post(crew.manager, managerDraft.id, managerDraft.row_version);
  check('with solo mode on, the author posts their own draft and it is marked self-approved', soloOn.status === 200 && selfAllowed.status === 200 && selfAllowed.json.item.self_posted === true && selfAllowed.json.item.ledger_seq === '3', JSON.stringify(selfAllowed.json));
  const listed = await call('GET', `${J}/journals?status=posted`, { cookie: crew.auditor.cookie });
  check('the list shows posted journals with numbers and the self-approved mark', listed.status === 200 && listed.json.items.some((r) => r.number === 'J-000003' && r.self_posted === true) && listed.json.items.some((r) => r.number === 'J-000001' && r.self_posted === false), JSON.stringify(listed.json?.items?.map((r) => [r.number, r.self_posted])));
  const soloOff = await call('POST', `${J}/ledger-settings`, { cookie: crew.owner.cookie, body: { solo_override: false, expected_version: soloOn.json.item.row_version, reason: 'Tim bertambah' } });
  check('solo mode off again', soloOff.status === 200 && soloOff.json.item.solo_override === false);

  // Role removed and subscription between draft and post; locked period
  const toPost = (await draft(crew.preparer)).json.item;
  await sql(`UPDATE membership_roles SET status = 'inactive' WHERE membership_id = '${reviewer2.member}'`);
  const removedRole = await post(reviewer2, toPost.id, toPost.row_version);
  check('a reviewer whose role was removed cannot post', removedRole.status === 403, `${removedRole.status} ${JSON.stringify(removedRole.json)}`);
  await sql(`UPDATE companies SET status = 'suspended' WHERE id = '${JA.company}'`);
  const suspendedPost = await post(crew.reviewer, toPost.id, toPost.row_version);
  const suspendedRead = await call('GET', `${J}/journals/${toPost.id}`, { cookie: crew.auditor.cookie });
  const suspendedDraft = await draft(crew.preparer);
  await sql(`UPDATE companies SET status = 'active' WHERE id = '${JA.company}'`);
  check('a suspended company reads journals but cannot draft or post', suspendedPost.status === 403 && suspendedDraft.status === 403 && suspendedRead.status === 200, `${suspendedPost.status},${suspendedDraft.status},${suspendedRead.status}`);
  const lockedMonth = await call('POST', `${J}/periods`, { cookie: crew.closer.cookie, body: { year: 2031, month: 4 } });
  const lockedLock = await call('POST', `${J}/periods/2031-04/lock`, { cookie: crew.closer.cookie, body: { expected_version: lockedMonth.json?.item?.row_version, reason: 'Tutup buku April' } });
  const aprilDraft = await draft(crew.preparer, 40000, { entry_date: '2031-04-30' });
  const aprilPost = await post(crew.reviewer, aprilDraft.json?.item?.id, aprilDraft.json?.item?.row_version);
  check('a locked month still takes drafts but blocks the post', lockedLock.status === 200 && aprilDraft.status === 201 && aprilPost.status === 422 && aprilPost.json?.error === 'period_locked', `${lockedLock.status},${aprilDraft.status},${aprilPost.status} ${JSON.stringify(aprilPost.json)}`);
  const afterLock = await counterOf(JA.company);
  const reopened = await call('POST', `${J}/periods/2031-04/reopen`, { cookie: crew.closer.cookie, body: { expected_version: lockedLock.json?.item?.row_version, reason: 'Koreksi' } });
  const aprilPosted = await post(crew.reviewer, aprilDraft.json?.item?.id, aprilDraft.json?.item?.row_version);
  check('a refused post took no number; after reopening the same draft posts with the next one', afterLock === '3' && reopened.status === 200 && aprilPosted.status === 200 && aprilPosted.json.item.ledger_seq === '4', `${afterLock} ${aprilPosted.status} ${aprilPosted.json?.item?.ledger_seq}`);
  const raceDraft = (await draft(crew.preparer, 1000, { entry_date: '2031-04-02' })).json.item;
  const lockRace = await Promise.all([
    call('POST', `${J}/periods/2031-04/lock`, { cookie: crew.closer.cookie, body: { expected_version: reopened.json?.item?.row_version, reason: 'Tutup lagi' } }),
    post(crew.reviewer, raceDraft.id, raceDraft.row_version),
  ]);
  const raced = data(await sql(`SELECT status FROM journal_entries WHERE company_id = '${JA.company}' AND id = '${raceDraft.id}'`));
  check('lock and post race: the post lands before the lock or is refused, never after it', lockRace[0].status === 200 && ((lockRace[1].status === 200 && raced[0]?.status === 'posted') || (lockRace[1].status === 422 && raced[0]?.status === 'draft')), `${lockRace.map((r) => r.status)} ${JSON.stringify(raced)}`);

  // Concurrent posts: consecutive numbers
  const pair2 = await Promise.all([draft(crew.preparer, 11000), draft(crew.preparer, 12000)]);
  const racing = await Promise.all([post(crew.reviewer, pair2[0].json.item.id, pair2[0].json.item.row_version), post(crew.manager, pair2[1].json.item.id, pair2[1].json.item.row_version)]);
  const racingSeqs = racing.map((r) => BigInt(r.json?.item?.ledger_seq ?? 0)).sort((a, b) => (a < b ? -1 : 1));
  check('two concurrent posts get consecutive numbers', racing.every((r) => r.status === 200) && racingSeqs[1] - racingSeqs[0] === 1n, JSON.stringify(racing.map((r) => [r.status, r.json?.item?.ledger_seq])));

  // Reversal
  const original = (await call('GET', `${J}/journals/${item1.id}`, { cookie: crew.auditor.cookie })).json.item;
  const reverseOfDraft = await call('POST', `${J}/journals/${otherDraft.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: day } });
  const reviewerReverse = await call('POST', `${J}/journals/${original.id}/reverse`, { cookie: crew.reviewer.cookie, body: { entry_date: day } });
  const reversed = await call('POST', `${J}/journals/${original.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: '2031-03-20' } });
  const rev = reversed.json?.item;
  check('a posted journal reverses into a new draft; a draft and a reviewer cannot', reversed.status === 201 && rev?.status === 'draft' && rev.number === null && reverseOfDraft.status === 409 && reviewerReverse.status === 403, `${reversed.status},${reverseOfDraft.status},${reviewerReverse.status}`);
  const revGot = (await call('GET', `${J}/journals/${rev.id}`, { cookie: crew.auditor.cookie })).json.item;
  check('the reversal draft swaps every line and names the original', revGot.source_type === 'reversal' && revGot.reversal_of_entry_id === original.id && revGot.memo === 'Pembalikan J-000001' && revGot.lines.length === 2 && revGot.lines[0].debit === '0' && revGot.lines[0].credit === '65000' && revGot.lines[1].debit === '65000' && revGot.lines[0].account_id === original.lines[0].account_id && revGot.lines[0].account_name === original.lines[0].account_name, JSON.stringify(revGot));
  const originalUnchanged = (await call('GET', `${J}/journals/${original.id}`, { cookie: crew.auditor.cookie })).json.item;
  check('reversing leaves the original unchanged and shows the link', originalUnchanged.status === 'posted' && originalUnchanged.row_version === original.row_version && originalUnchanged.ledger_seq === '1' && JSON.stringify(originalUnchanged.lines) === JSON.stringify(original.lines) && originalUnchanged.reversal_id === rev.id && originalUnchanged.reversal_status === 'draft', JSON.stringify([originalUnchanged.row_version, original.row_version, originalUnchanged.reversal_id]));
  const secondDraft = await call('POST', `${J}/journals/${original.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: day } });
  const editReverse = await call('POST', `${J}/journals/${rev.id}/save`, { cookie: crew.preparer.cookie, body: { expected_version: rev.row_version, entry_date: '2031-03-21', memo: 'Koreksi biaya bank' } });
  const editReverseLines = await call('POST', `${J}/journals/${rev.id}/save`, { cookie: crew.preparer.cookie, body: { expected_version: editReverse.json?.item?.row_version, entry_date: '2031-03-21', lines: two(1) } });
  check('one reversal draft at a time; its date and memo can change, its lines cannot', secondDraft.status === 409 && secondDraft.json?.error === 'already_reversed' && editReverse.status === 200 && editReverseLines.status === 422 && editReverseLines.json?.error === 'reversal_lines_fixed', `${secondDraft.status},${editReverse.status},${editReverseLines.status}`);
  const reversePosted = await post(crew.reviewer, rev.id, editReverse.json.item.row_version);
  const originalAfter = (await call('GET', `${J}/journals/${original.id}`, { cookie: crew.auditor.cookie })).json.item;
  const seqOfReversal = reversePosted.json?.item?.ledger_seq;
  check('posting the reversal gives it its own number and keeps the original\'s', reversePosted.status === 200 && BigInt(seqOfReversal) > 1n && originalAfter.ledger_seq === '1' && originalAfter.reversal_status === 'posted' && originalAfter.reversal_number === `J-${String(seqOfReversal).padStart(6, '0')}`, JSON.stringify([reversePosted.status, seqOfReversal, originalAfter.reversal_status]));
  const thirdTry = await call('POST', `${J}/journals/${original.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: day } });
  const reverseReversal = await call('POST', `${J}/journals/${rev.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: day } });
  check('a posted original reverses once; a reversal cannot be reversed', thirdTry.status === 409 && reverseReversal.status === 422 && reverseReversal.json?.error === 'cannot_reverse_reversal', `${thirdTry.status},${reverseReversal.status} ${JSON.stringify(reverseReversal.json)}`);
  // A reversal posts after the account was renamed, with the original names.
  const renameBase = (await draft(crew.preparer, 9000, { lines: two(9000, acc.opex, acc.cash) })).json.item;
  const renamePosted = await post(crew.reviewer, renameBase.id, renameBase.row_version);
  const cashNow = (await call('GET', `${J}/accounts/${acc.cash}`, { cookie: crew.owner.cookie })).json.item;
  await call('POST', `${J}/accounts/${acc.cash}`, { cookie: crew.owner.cookie, body: { code: cashNow.code, name: 'Kas utama', expected_version: cashNow.row_version, reason: 'ganti nama' } });
  const renameRev = (await call('POST', `${J}/journals/${renameBase.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: day } })).json.item;
  const renameRevPost = await post(crew.reviewer, renameRev.id, renameRev.row_version);
  const renameRevGot = (await call('GET', `${J}/journals/${renameRev.id}`, { cookie: crew.auditor.cookie })).json.item;
  check('a reversal posts after a rename and keeps the original account name', renamePosted.status === 200 && renameRevPost.status === 200 && renameRevGot.lines.some((l) => l.account_name === 'Kas'), JSON.stringify([renamePosted.status, renameRevPost.status, renameRevGot.lines?.map((l) => l.account_name)]));
  // An ordinary draft saved before the rename must be saved again.
  const staleName = (await draft(crew.preparer, 8000)).json.item;
  const cashAgain = (await call('GET', `${J}/accounts/${acc.cash}`, { cookie: crew.owner.cookie })).json.item;
  await call('POST', `${J}/accounts/${acc.cash}`, { cookie: crew.owner.cookie, body: { code: cashAgain.code, name: 'Kas induk', expected_version: cashAgain.row_version } });
  const stalePost = await post(crew.reviewer, staleName.id, staleName.row_version);
  check('a draft whose account changed after saving is refused until it is saved again', stalePost.status === 422 && stalePost.json?.error === 'reference_changed', JSON.stringify(stalePost.json));
  const usedCode = await call('POST', `${J}/accounts/${acc.cash}`, { cookie: crew.owner.cookie, body: { code: '1-9990', name: 'Kas induk', expected_version: (await call('GET', `${J}/accounts/${acc.cash}`, { cookie: crew.owner.cookie })).json.item.row_version } });
  const usedChild = await call('POST', `${J}/accounts`, { cookie: crew.owner.cookie, body: { code: '1-1011', name: 'Kas kecil', kind: 'asset', parent_id: acc.cash } });
  check('an account with a posted line keeps its code and stays a leaf', usedCode.status === 409 && usedCode.json?.error === 'account_in_use' && usedChild.status === 409 && usedChild.json?.error === 'account_in_use', `${usedCode.status} ${JSON.stringify(usedCode.json)} ${usedChild.status} ${JSON.stringify(usedChild.json)}`);

  // Sequence stays 1..N after failed and successful posts; refused commands wrote nothing
  const posted = data(await sql(`SELECT CAST(ledger_seq AS TEXT) AS s FROM journal_entries WHERE company_id = '${JA.company}' AND status = 'posted' ORDER BY ledger_seq`)).map((r) => Number(r.s));
  const finalCounter = await counterOf(JA.company);
  check('posted numbers are exactly 1..N and equal the counter', posted.length > 5 && posted.every((s, i) => s === i + 1) && String(posted.length) === finalCounter, `${posted.join(',')} vs ${finalCounter}`);
  const assertionsLeft = await count(`SELECT count(*) AS n FROM posting_assertions`);
  check('no guard rows are left behind', assertionsLeft === 0, String(assertionsLeft));
  const receipts = await count(`SELECT count(*) AS n FROM post_receipts WHERE company_id = '${JA.company}'`);
  check('one receipt per posted journal', receipts === posted.length, `${receipts} vs ${posted.length}`);

  // Operators and signed-out callers; paging
  const signedOutJournal = await call('GET', `${J}/journals`);
  const operatorJournal = await call('GET', `${J}/journals`, { cookie: second });
  check('journals need a customer session', signedOutJournal.status === 401 && operatorJournal.status === 404, `${signedOutJournal.status},${operatorJournal.status}`);
  const paged = await call('GET', `${J}/journals?status=posted&limit=2`, { cookie: crew.auditor.cookie });
  const pagedNext = await call('GET', `${J}/journals?status=posted&limit=2&after_date=${paged.json?.next?.date}&after_id=${paged.json?.next?.id}`, { cookie: crew.auditor.cookie });
  check('the journal list pages by date and id', paged.json?.items?.length === 2 && paged.json.next && pagedNext.json?.items?.length === 2 && !pagedNext.json.items.some((r) => paged.json.items.some((p) => p.id === r.id)), JSON.stringify([paged.json?.next, pagedNext.status]));

  // Create and save retries: one key, one result
  const retryBody = { entry_date: day, memo: 'Coba ulang', lines: two(777) };
  const createKey = key();
  const [c1, c2] = await Promise.all([
    call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: { ...retryBody, idempotency_key: createKey } }),
    call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: { ...retryBody, idempotency_key: createKey } }),
  ]);
  const c3 = await call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: { ...retryBody, idempotency_key: createKey } });
  const sameDrafts = await count(`SELECT count(*) AS n FROM journal_entries WHERE company_id = '${JA.company}' AND memo = 'Coba ulang'`);
  check('a retried create (lost 201, double click) makes one draft and answers the same each time', [c1, c2, c3].every((r) => r.status === 201) && new Set([c1, c2, c3].map((r) => r.json?.item?.id)).size === 1 && JSON.stringify(c1.json) === JSON.stringify(c3.json) && sameDrafts === 1, JSON.stringify([c1.status, c2.status, c3.status, sameDrafts]));
  const changedCreate = await call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: { ...retryBody, memo: 'Lain', idempotency_key: createKey } });
  const otherCompanyKey = await call('POST', `${JBP}/journals`, { cookie: JB.cookie, body: { ...retryBody, lines: two(777), idempotency_key: createKey } });
  check('a reused create key with another payload is 409; keys are per company', changedCreate.status === 409 && changedCreate.json?.error === 'idempotency_conflict' && otherCompanyKey.status === 201, `${changedCreate.status} ${otherCompanyKey.status}`);
  const saveKey = key();
  const savedOnce = await call('POST', `${J}/journals/${c1.json.item.id}/save`, { cookie: crew.preparer.cookie, body: saveBody(c1.json.item.row_version, { memo: 'Sekali', idempotency_key: saveKey }) });
  const savedTwice = await call('POST', `${J}/journals/${c1.json.item.id}/save`, { cookie: crew.preparer.cookie, body: saveBody(c1.json.item.row_version, { memo: 'Sekali', idempotency_key: saveKey }) });
  const savedChanged = await call('POST', `${J}/journals/${c1.json.item.id}/save`, { cookie: crew.preparer.cookie, body: saveBody(c1.json.item.row_version, { memo: 'Beda', idempotency_key: saveKey }) });
  const savedVersions = await count(`SELECT count(*) AS n FROM journal_versions WHERE company_id = '${JA.company}' AND entry_id = '${c1.json.item.id}'`);
  check('a retried save answers the first result without a second version; a changed payload is 409', savedOnce.status === 200 && savedTwice.status === 200 && JSON.stringify(savedOnce.json) === JSON.stringify(savedTwice.json) && savedChanged.status === 409 && savedVersions === 2, JSON.stringify([savedOnce.status, savedTwice.status, savedChanged.status, savedVersions]));
  const memoOnly = await call('POST', `${J}/journals/${c1.json.item.id}/save`, { cookie: crew.preparer.cookie, body: { expected_version: savedOnce.json.item.row_version, entry_date: day, document_date: '2031-03-10', memo: 'Sekali', lines: [{ account_id: acc.fees, debit: '777', credit: '0', memo: 'baris satu' }, { account_id: acc.cash, debit: '0', credit: '777', contact_id: null }] } });
  const memoGot = (await call('GET', `${J}/journals/${c1.json.item.id}`, { cookie: crew.auditor.cookie })).json?.item;
  check('document date and line memo survive a save and a read', memoOnly.status === 200 && memoGot?.document_date === '2031-03-10' && memoGot.lines[0].memo === 'baris satu', JSON.stringify([memoOnly.status, memoGot?.document_date, memoGot?.lines?.[0]?.memo]));
  const discardKey = key();
  const dis1 = await call('POST', `${J}/journals/${c1.json.item.id}/discard`, { cookie: crew.preparer.cookie, body: { expected_version: memoOnly.json.item.row_version, reason: 'Coba', idempotency_key: discardKey } });
  const dis2 = await call('POST', `${J}/journals/${c1.json.item.id}/discard`, { cookie: crew.preparer.cookie, body: { expected_version: memoOnly.json.item.row_version, reason: 'Coba', idempotency_key: discardKey } });
  check('a retried discard answers the first result', dis1.status === 200 && dis2.status === 200 && JSON.stringify(dis1.json) === JSON.stringify(dis2.json), `${dis1.status},${dis2.status}`);

  // Reverse retries share the same rule
  const revBase = (await draft(crew.preparer, 4321)).json.item;
  const revPosted = await post(crew.reviewer, revBase.id, revBase.row_version);
  const revKey = key();
  const [r1, r2] = await Promise.all([
    call('POST', `${J}/journals/${revBase.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: day, idempotency_key: revKey } }),
    call('POST', `${J}/journals/${revBase.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: day, idempotency_key: revKey } }),
  ]);
  const reversalDrafts = await count(`SELECT count(*) AS n FROM journal_entries WHERE company_id = '${JA.company}' AND reversal_of_entry_id = '${revBase.id}'`);
  check('a retried reverse makes one reversal draft', revPosted.status === 200 && r1.status === 201 && r2.status === 201 && r1.json.item.id === r2.json.item.id && reversalDrafts === 1, JSON.stringify([r1.status, r2.status, reversalDrafts]));

  // One key is one command, whatever the action
  const claimKey1 = key();
  const keyCreate = await call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: { entry_date: day, memo: 'Kunci silang 1', lines: two(901), idempotency_key: claimKey1 } });
  const keyTarget = (await draft(crew.preparer, 902)).json.item;
  const counterKey = await counterOf(JA.company);
  const keyPost = await post(crew.reviewer, keyTarget.id, keyTarget.row_version, claimKey1);
  const keyStatus = (await call('GET', `${J}/journals/${keyTarget.id}`, { cookie: crew.auditor.cookie })).json.item.status;
  check('a post cannot reuse a key that made a draft: 409, no number, the draft stays a draft', keyCreate.status === 201 && keyPost.status === 409 && keyPost.json?.error === 'idempotency_conflict' && keyStatus === 'draft' && (await counterOf(JA.company)) === counterKey && (await count(`SELECT count(*) AS n FROM post_receipts WHERE company_id = '${JA.company}' AND idempotency_key = '${claimKey1}'`)) === 0, `${keyPost.status} ${JSON.stringify(keyPost.json)} ${keyStatus}`);
  const claimKey2 = key();
  const keyPosted = await post(crew.reviewer, keyTarget.id, keyTarget.row_version, claimKey2);
  const draftsBefore = await count(`SELECT count(*) AS n FROM journal_entries WHERE company_id = '${JA.company}'`);
  const keyMade = await call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: { entry_date: day, memo: 'Kunci silang 2', lines: two(903), idempotency_key: claimKey2 } });
  const keySaved = await call('POST', `${J}/journals/${keyCreate.json?.item?.id}/save`, { cookie: crew.preparer.cookie, body: saveBody(keyCreate.json?.item?.row_version, { idempotency_key: claimKey2 }) });
  check('a create or a save cannot reuse a key that posted: 409, nothing created or changed', keyPosted.status === 200 && keyMade.status === 409 && keyMade.json?.error === 'idempotency_conflict' && keySaved.status === 409 && (await count(`SELECT count(*) AS n FROM journal_entries WHERE company_id = '${JA.company}'`)) === draftsBefore && (await count(`SELECT count(*) AS n FROM journal_commands WHERE company_id = '${JA.company}' AND idempotency_key = '${claimKey2}'`)) === 0, `${keyMade.status} ${keySaved.status}`);
  for (let round = 0; round < 3; round += 1) {
    const raceKey = key();
    const target = (await draft(crew.preparer, 910 + round)).json.item;
    const memo = `Kunci balapan ${round} ${key()}`;
    const [racePost, raceCreate] = await Promise.all([
      post(crew.reviewer, target.id, target.row_version, raceKey),
      call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: { entry_date: day, memo, lines: two(920 + round), idempotency_key: raceKey } }),
    ]);
    const targetNow = (await call('GET', `${J}/journals/${target.id}`, { cookie: crew.auditor.cookie })).json.item.status;
    const made = await count(`SELECT count(*) AS n FROM journal_entries WHERE company_id = '${JA.company}' AND memo = '${memo}'`);
    const claims = (await count(`SELECT count(*) AS n FROM post_receipts WHERE company_id = '${JA.company}' AND idempotency_key = '${raceKey}'`)) + (await count(`SELECT count(*) AS n FROM journal_commands WHERE company_id = '${JA.company}' AND idempotency_key = '${raceKey}'`));
    const postWon = racePost.status === 200 && raceCreate.status === 409 && targetNow === 'posted' && made === 0;
    const createWon = raceCreate.status === 201 && racePost.status === 409 && targetNow === 'draft' && made === 1;
    check(`a post and a create racing on one key: exactly one wins, the other is 409 (round ${round + 1})`, (postWon || createWon) && claims === 1, JSON.stringify([racePost.status, raceCreate.status, targetNow, made, claims]));
  }

  // Same-key posts in parallel: always 200 with one number
  for (let round = 0; round < 3; round += 1) {
    const racer = (await draft(crew.preparer, 2000 + round)).json.item;
    const sharedKey = key();
    const burst = await Promise.all(Array.from({ length: 6 }, () => post(crew.reviewer, racer.id, racer.row_version, sharedKey)));
    const seqs = new Set(burst.map((r) => r.json?.item?.ledger_seq));
    const same = new Set(burst.map((r) => JSON.stringify(r.json)));
    check(`six parallel posts with one key (round ${round + 1}): all 200, one number, one answer`, burst.every((r) => r.status === 200) && seqs.size === 1 && same.size === 1, JSON.stringify(burst.map((r) => [r.status, r.json?.error ?? r.json?.item?.ledger_seq])));
  }

  // History of a missing or foreign id is 404 even with a cursor; an existing one pages
  const histMissing = await Promise.all([
    call('GET', `${J}/journals/nope/history?before=5`, { cookie: crew.auditor.cookie }),
    call('GET', `${J}/journals/${draftB.id}/history?before=5`, { cookie: crew.auditor.cookie }),
    call('GET', `${J}/journals/${draftB.id}/history?before=1`, { cookie: crew.auditor.cookie }),
    call('GET', `${J}/journals/nope/history`, { cookie: crew.auditor.cookie }),
  ]);
  const histEmptyPage = await call('GET', `${J}/journals/${item1.id}/history?before=1`, { cookie: crew.auditor.cookie });
  const histBadCursor = await call('GET', `${J}/journals/${item1.id}/history?before=1.5`, { cookie: crew.auditor.cookie });
  check('history of a missing or another company\'s journal is 404 with or without a cursor', histMissing.every((r) => r.status === 404) && histEmptyPage.status === 200 && histEmptyPage.json?.items?.length === 0 && histBadCursor.status === 400, `${histMissing.map((r) => r.status)} ${histEmptyPage.status} ${histBadCursor.status}`);

  // Periods: a draft opens its month; posting needs an open row
  const mayDraft = await draft(crew.preparer, 1500, { entry_date: '2031-05-10' });
  const mayPeriod = await call('GET', `${J}/periods`, { cookie: crew.auditor.cookie });
  const mayRow = mayPeriod.json?.items?.find((p) => p.id === '2031-05');
  check('the first draft of a month opens it (open, audited)', mayRow?.status === 'open' && (await count(`SELECT count(*) AS n FROM customer_audit WHERE company_id = '${JA.company}' AND action = 'period_create' AND target LIKE '%2031-05%'`)) === 1, JSON.stringify([mayRow, mayPeriod.status]));
  const mayAgain = await call('POST', `${J}/periods`, { cookie: crew.closer.cookie, body: { year: 2031, month: 5 } });
  check('opening a month that a draft already opened is period_exists', mayAgain.status === 409 && mayAgain.json?.error === 'period_exists', `${mayAgain.status} ${JSON.stringify(mayAgain.json)}`);
  const counterBeforeMissing = await counterOf(JA.company);
  const missingRow = await sql(`DELETE FROM periods WHERE company_id = '${JA.company}' AND period_year = 2031 AND period_month = 5`).then(() => 'deleted', () => 'refused');
  if (missingRow === 'deleted') {
    const missingPost = await post(crew.reviewer, mayDraft.json.item.id, mayDraft.json.item.row_version);
    check('a month without a period row refuses the post', missingPost.status === 422 && missingPost.json?.error === 'period_locked' && (await counterOf(JA.company)) === counterBeforeMissing, `${missingPost.status} ${JSON.stringify(missingPost.json)}`);
  } else {
    check('a period row cannot be deleted, so a post never meets a missing one', missingRow === 'refused');
  }

  // A direct line edit after saving is caught by the post
  const sneaky = (await draft(crew.preparer, 3000)).json.item;
  const counterBeforeSneaky = await counterOf(JA.company);
  await sql(`UPDATE journal_lines SET memo = 'disusupi' WHERE company_id = '${JA.company}' AND journal_entry_id = '${sneaky.id}' AND line_no = 1`);
  const sneakyPost = await post(crew.reviewer, sneaky.id, sneaky.row_version);
  check('lines changed behind the version are refused (409) and take no number', sneakyPost.status === 409 && sneakyPost.json?.error === 'conflict' && (await counterOf(JA.company)) === counterBeforeSneaky, `${sneakyPost.status} ${JSON.stringify(sneakyPost.json)}`);

  // Versions at the top of the i64 range
  const topDraft = (await draft(crew.preparer, 1234)).json.item;
  await sql(`UPDATE journal_entries SET row_version = 9223372036854775807 WHERE company_id = '${JA.company}' AND id = '${topDraft.id}'`).catch(() => null);
  const topGot = (await call('GET', `${J}/journals/${topDraft.id}`, { cookie: crew.auditor.cookie })).json?.item;
  if (topGot?.row_version === '9223372036854775807') {
    const topSave = await call('POST', `${J}/journals/${topDraft.id}/save`, { cookie: crew.preparer.cookie, body: saveBody('9223372036854775807') });
    const topPost = await post(crew.reviewer, topDraft.id, '9223372036854775807');
    check('a version at i64 max is exact in the answer; saving or posting it says the row is exhausted', topSave.status === 422 && topSave.json?.error === 'version_exhausted' && topPost.status === 422 && topPost.json?.error === 'version_exhausted', `${topSave.status} ${JSON.stringify(topSave.json)} ${topPost.status} ${JSON.stringify(topPost.json)}`);
  } else {
    check('a draft version can be set to i64 max for the exhaustion check', false, JSON.stringify(topGot?.row_version));
  }
  const numberVersion = await call('POST', `${J}/journals/${topDraft.id}/save`, { cookie: crew.preparer.cookie, body: { ...saveBody('1'), expected_version: 1 } });
  const floatVersion = await call('POST', `${J}/journals/${topDraft.id}/save`, { cookie: crew.preparer.cookie, body: saveBody('1.5') });
  const bigVersion = await call('POST', `${J}/journals/${topDraft.id}/post`, { cookie: crew.reviewer.cookie, body: { expected_version: '9223372036854775808' } });
  check('versions must be digit strings that fit i64: numbers, fractions and overflow are 400', [numberVersion, floatVersion, bigVersion].every((r) => r.status === 400), [numberVersion, floatVersion, bigVersion].map((r) => r.status).join());

  // Worst case: 100 distinct accounts and contacts, the longest names, a body at the limit
  const wcOwner = crew.owner;
  const long = (prefix) => (prefix + 'x'.repeat(120)).slice(0, 120);
  const wcAccounts = [];
  const wcContacts = [];
  for (let index = 0; index < 100; index += 1) {
    const code = `6-${String(index).padStart(4, '0')}`;
    const made = await call('POST', `${J}/accounts`, { cookie: wcOwner.cookie, body: { code, name: long(`Akun ${index} `), kind: 'expense' } });
    const contact = await call('POST', `${J}/contacts`, { cookie: wcOwner.cookie, body: { name: long(`Kontak ${index} `), kind: 'other' } });
    if (made.status !== 201 || contact.status !== 201) throw new Error(`worst-case setup ${index}: ${made.status} ${contact.status}`);
    wcAccounts.push(made.json.item.id);
    wcContacts.push(contact.json.item.id);
  }
  const wcLines = wcAccounts.map((account, index) => ({ account_id: account, contact_id: wcContacts[index], debit: index % 2 === 0 ? '9223372036854' : '0', credit: index % 2 === 0 ? '0' : '9223372036854', memo: 'm'.repeat(200) }));
  const wcBody = { entry_date: day, document_date: day, memo: 'M'.repeat(300), lines: wcLines };
  const wcBytes = Buffer.byteLength(JSON.stringify(wcBody));
  const timed = async (fn) => { const started = performance.now(); const result = await fn(); return { result, ms: Math.round(performance.now() - started) }; };
  // Lines cannot make a body larger than ~36 KB, so the limit itself is reached with JSON whitespace: the body is read and parsed at 128 KiB.
  const limitBody = JSON.stringify({ ...wcBody, idempotency_key: key() }).padEnd(128 * 1024, ' ');
  const wcLimit = await timed(() => call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, raw: limitBody }));
  const overBody = JSON.stringify({ ...wcBody, idempotency_key: key() }).padEnd(128 * 1024 + 1, ' ');
  const wcOver = await call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, raw: overBody });
  const wcCreate = await timed(() => call('POST', `${J}/journals`, { cookie: crew.preparer.cookie, body: wcBody }));
  const wcId = wcCreate.result.json?.item?.id;
  const wcGet = await timed(() => call('GET', `${J}/journals/${wcId}`, { cookie: crew.auditor.cookie }));
  const wcSave = await timed(() => call('POST', `${J}/journals/${wcId}/save`, { cookie: crew.preparer.cookie, body: { ...wcBody, expected_version: wcCreate.result.json?.item?.row_version } }));
  const wcPost = await timed(() => post(crew.reviewer, wcId, wcSave.result.json?.item?.row_version));
  const wcReverse = await timed(() => call('POST', `${J}/journals/${wcId}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: day } }));
  console.log(`worst case (100 accounts, 100 contacts, ${wcBytes} byte body; a 128 KiB padded body creates in ${wcLimit.ms} ms): create ${wcCreate.ms} ms, get ${wcGet.ms} ms, save ${wcSave.ms} ms, post ${wcPost.ms} ms, reverse ${wcReverse.ms} ms (local, one request at a time)`);
  check('a 100-line journal with the longest names (and a body of exactly 128 KiB) drafts, saves, posts and reverses', wcLimit.result.status === 201 && wcOver.status === 413 && wcCreate.result.status === 201 && wcGet.result.json?.item?.lines?.length === 100 && wcSave.result.status === 200 && wcPost.result.status === 200 && wcReverse.result.status === 201, JSON.stringify([wcBytes, wcLimit.result.status, wcOver.status, wcCreate.result.status, wcSave.result.status, wcPost.result.status, wcReverse.result.status, wcPost.result.json]));

  // A sequence past 2^53 stays exact end to end (the counter protocol is dropped only to place the counter)
  const JC = await seedOwner(`${id('jc')}@example.test`, 'Journal C', 5);
  const JCP = `/api/companies/${JC.company}`;
  const migrationText = await readFile(path.join(root, 'crates/store/migrations/0004_journals.sql'), 'utf8');
  const triggers = ['ledger_counters_step', 'journal_entries_promote'].map((name) => migrationText.match(new RegExp(`CREATE TRIGGER ${name}[\\s\\S]*?\\nEND;`))[0]);
  for (const name of ['ledger_counters_step', 'journal_entries_promote']) await sql(`DROP TRIGGER ${name}`);
  const cPrep = await seedMember(JC.company, 'preparer');
  const cRev = await seedMember(JC.company, 'reviewer');
  const postAt = async (last) => {
    await sql(`UPDATE ledger_counters SET last_seq = ${last} WHERE company_id = '${JC.company}'`);
    const made = (await call('POST', `${JCP}/journals`, { cookie: cPrep.cookie, body: { entry_date: day, lines: two(12345) } })).json.item;
    return post(cRev, made.id, made.row_version, key(), JCP);
  };
  const below = await postAt('9007199254740991');
  const at = await postAt('9007199254740992');
  check('numbers around 2^53 are exact text in the answer, the label and the counter', below.status === 200 && below.json.item.ledger_seq === '9007199254740992' && at.status === 200 && at.json.item.ledger_seq === '9007199254740993' && at.json.item.number === 'J-9007199254740993' && (await counterOf(JC.company)) === '9007199254740993', JSON.stringify([below.json, at.json]));
  const last = await postAt('9223372036854775807');
  check('a counter at i64 max says the sequence is exhausted and takes nothing', last.status === 422 && last.json?.error === 'ledger_exhausted' && (await counterOf(JC.company)) === '9223372036854775807', `${last.status} ${JSON.stringify(last.json)}`);
  await sql(triggers.join('\n'));
  const triggerCount = await count(`SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger' AND name IN ('ledger_counters_step', 'journal_entries_promote')`);
  const stepBack = await sql(`UPDATE ledger_counters SET last_seq = 5 WHERE company_id = '${JC.company}'`).then(() => 'changed', () => 'refused');
  check('the counter protocol is back and refuses a jump', triggerCount === 2 && stepBack === 'refused', `${triggerCount} ${stepBack}`);

  // Refusals are named without the database's error text: with the guard triggers gone, a failed guard is a bare CHECK failure
  const guardTriggers = data(await sql(`SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'posting_assertions_%'`));
  const juneDraft = (await draft(crew.preparer, 2100, { entry_date: '2031-06-12' })).json.item;
  const juneMonth = await call('POST', `${J}/periods/2031-06/lock`, { cookie: crew.closer.cookie, body: { expected_version: '1', reason: 'Tutup Juni' } });
  const stripDraft = (await draft(crew.owner, 2200)).json.item;
  const staleDraft = (await draft(crew.preparer, 2300)).json.item;
  const editedDraft = (await draft(crew.preparer, 2400)).json.item;
  const renamedDraft = (await draft(crew.preparer, 2500, { lines: two(2500, acc.opex, acc.revenue) })).json.item;
  for (const trigger of guardTriggers) await sql(`DROP TRIGGER ${trigger.name}`);
  const counterStripped = await counterOf(JA.company);
  const strippedLocked = await post(crew.reviewer, juneDraft.id, juneDraft.row_version);
  const strippedMaker = await post(crew.owner, stripDraft.id, stripDraft.row_version);
  const strippedStale = await post(crew.reviewer, staleDraft.id, String(BigInt(staleDraft.row_version) + 1n));
  const strippedSave = await call('POST', `${J}/journals/${staleDraft.id}/save`, { cookie: crew.preparer.cookie, body: saveBody(String(BigInt(staleDraft.row_version) + 1n)) });
  const strippedRole = await post(crew.preparer, staleDraft.id, staleDraft.row_version);
  await sql(`UPDATE journal_lines SET memo = 'diubah' WHERE company_id = '${JA.company}' AND journal_entry_id = '${editedDraft.id}' AND line_no = 1`);
  const strippedEdit = await post(crew.reviewer, editedDraft.id, editedDraft.row_version);
  const opexNow = (await call('GET', `${J}/accounts/${acc.opex}`, { cookie: crew.owner.cookie })).json.item;
  await call('POST', `${J}/accounts/${acc.opex}`, { cookie: crew.owner.cookie, body: { code: opexNow.code, name: 'Beban lain', expected_version: opexNow.row_version } });
  const strippedRef = await post(crew.reviewer, renamedDraft.id, renamedDraft.row_version);
  await sql(guardTriggers.map((trigger) => `${trigger.sql};`).join('\n'));
  check('without any guard text, a failed post is still named: locked month, edited lines, changed account, stale version, missing role', juneMonth.status === 200 && guardTriggers.length === 16
    && strippedLocked.status === 422 && strippedLocked.json?.error === 'period_locked' && strippedMaker.status === 403 && strippedMaker.json?.error === 'maker_checker'
    && strippedStale.status === 409 && strippedStale.json?.error === 'conflict' && strippedEdit.status === 409 && strippedEdit.json?.error === 'conflict' && strippedRef.status === 422 && strippedRef.json?.error === 'reference_changed' && strippedSave.status === 409 && strippedRole.status === 403 && (await counterOf(JA.company)) === counterStripped,
  JSON.stringify([guardTriggers.length, strippedLocked.status, strippedLocked.json, strippedMaker.status, strippedMaker.json, strippedStale.status, strippedEdit.status, strippedRef.status, strippedSave.status, strippedRole.status]));
  const triggersBack = await count(`SELECT count(*) AS n FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'posting_assertions_%'`);
  check('the guard triggers are back', triggersBack === 16, String(triggersBack));

  // ---- CPU guard: D1 round trips per route ----
  // Every D1 call costs Worker CPU (binding, marshalling) and about 100 ms on the real network. The session,
  // roles and subscription are read in one call together with what the request itself reads, and a write is
  // one more call. Wrangler's local trace store has one span per D1 call; a route that grows past its budget
  // fails here instead of showing up as error 1102 on the free plan. It is a call-count proxy, not CPU time.
  // The evidence must be complete: every request below must show up with a positive D1 count, none may be
  // missing, late or unexpected. Counts include every span, so the session's last-seen touch (once per 60 s)
  // is kept out by setting last_seen_at of the three sessions to now just before the store is cleared (a warm-up
  // request can land just under the 60 s mark and cross it inside the window), not by ignoring spans.
  {
  const owner = crew.owner;
  const settingsBefore = (await call('GET', `${J}/ledger-settings`, { cookie: owner.cookie })).json.item;
  await call('POST', `${J}/ledger-settings/emkm`, { cookie: owner.cookie, body: { emkm_from: '2030-01-01', expected_version: settingsBefore.row_version, reason: 'guard' } });
  await sql(`UPDATE sessions SET last_seen_at = '${new Date().toISOString()}' WHERE status = 'active' AND identity_id IN ('${owner.person}', '${crew.preparer.person}', '${crew.reviewer.person}')`);
  const cleared = await clearTraces();
  const left = cleared.ok ? (await trace("SELECT count(*) FROM spans"))[0][0] : -1;
  check('the trace store is cleared before the D1 budget is measured', cleared.ok && left === 0, `${cleared.status} spans left: ${left}`);
  const live = (await draft(owner)).json.item;
  const toSave = (await draft(owner)).json.item;
  const toDiscard = (await draft(owner)).json.item;
  const body = (extra) => ({ cookie: owner.cookie, body: extra });
  await call('GET', '/api/session', { cookie: owner.cookie });
  await call('GET', `${J}/journals?status=draft`, { cookie: owner.cookie });
  await call('GET', `${J}/audit`, { cookie: owner.cookie });
  await call('GET', `${J}/journals/${live.id}`, { cookie: owner.cookie });
  await call('POST', `${J}/journals/${toSave.id}/save`, body({ entry_date: day, memo: 'guard', lines: two(70000), expected_version: toSave.row_version }));
  await call('POST', `${J}/journals/${toDiscard.id}/discard`, body({ expected_version: toDiscard.row_version, reason: 'guard' }));
  await call('POST', `${J}/journals/${live.id}/post`, { cookie: crew.preparer.cookie, body: { expected_version: live.row_version } });
  const posted = await post(crew.reviewer, live.id, live.row_version);
  const reversal = await call('POST', `${J}/journals/${live.id}/reverse`, body({ entry_date: day }));
  // Reports on a partial month: month totals and posted lines, in the one call of the authorization.
  await call('GET', `${J}/trial-balance?from=2031-03-02&to=2031-03-20`, { cookie: owner.cookie });
  const firstPage = await call('GET', `${J}/ledger?account=${acc.cash}&from=2031-03-02&to=2031-03-20&limit=1`, { cookie: owner.cookie });
  const after = new URLSearchParams(firstPage.json?.next ?? {});
  await call('GET', `${J}/ledger?account=${acc.cash}&from=2031-03-02&to=2031-03-20&limit=1&${after}`, { cookie: owner.cookie });
  const books = await call('GET', `${J}/statements?from=2031-03&to=2031-03`, { cookie: owner.cookie });
  const N = `${J}/statement-notes/2031-03_2031-03`;
  const noted = { title: 'Informasi umum', body: 'guard' };
  await call('GET', N, { cookie: owner.cookie });
  await call('POST', N, body({ expected_version: null, sections: [noted] }));
  await call('POST', N, body({ expected_version: '1', sections: [] }));
  await call('POST', N, body({ expected_version: '1', sections: [] }));
  await call('GET', `${N}/history`, { cookie: owner.cookie });
  // An opening set is drafted and posted like any journal, within the same budgets.
  const set = (await draft(owner, 1000, { source_type: 'opening', entry_date: '2030-12-31' })).json?.item;
  const setPosted = await post(crew.reviewer, set?.id, set?.row_version);
  const sets = await call('GET', `${J}/opening-balances`, { cookie: owner.cookie });
  // How many requests of each kind were made above, and the most D1 calls each may use.
  const expected = {
    'GET /api/session 200': { n: 1, most: 1 },
    'GET /journals 200': { n: 1, most: 1 },
    'GET /audit 200': { n: 1, most: 1 },
    'GET /journals/:id 200': { n: 1, most: 1 },
    'POST /journals 201': { n: 4, most: 2 },
    'POST /journals/:id/save 200': { n: 1, most: 2 },
    'POST /journals/:id/discard 200': { n: 1, most: 2 },
    'POST /journals/:id/post 403': { n: 1, most: 1 },
    'POST /journals/:id/post 200': { n: 2, most: 2 },
    'POST /journals/:id/reverse 201': { n: 1, most: 2 },
    'GET /trial-balance 200': { n: 1, most: 1 },
    'GET /ledger 200': { n: 2, most: 1 },
    'GET /statements 200': { n: 1, most: 1 },
    'GET /statement-notes/2031-03_2031-03 200': { n: 1, most: 1 },
    'POST /statement-notes/2031-03_2031-03 200': { n: 2, most: 2 },
    'POST /statement-notes/2031-03_2031-03 409': { n: 1, most: 2 },
    'GET /statement-notes/2031-03_2031-03/history 200': { n: 1, most: 2 },
    'GET /opening-balances 200': { n: 1, most: 1 },
  };
  const total = Object.values(expected).reduce((sum, item) => sum + item.n, 0);
  // One joined snapshot: each request span with its own D1 span count. A trace that is still being written
  // shows fewer requests or a zero count, so read again a bounded number of times until all are there.
  const snapshot = async () => {
    const samples = {};
    const rows = await trace("SELECT json(h.attributes), (SELECT count(*) FROM spans d WHERE d.trace_id = h.trace_id AND d.kind = 'd1') FROM spans h WHERE h.kind = 'http'");
    for (const [attributes, d1] of rows) {
      const a = JSON.parse(attributes);
      const where = new URL(a['url.full']).pathname.replace(/\/api\/companies\/[^/]+/, '').replace(/\/journals\/[^/]+/, '/journals/:id');
      (samples[`${a['http.request.method']} ${where} ${a['http.response.status_code']}`] ??= []).push(d1);
    }
    return { samples, seen: rows.length, complete: rows.length === total && rows.every((row) => row[1] > 0) };
  };
  let seen = await snapshot();
  for (let attempt = 0; attempt < 20 && !seen.complete; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    seen = await snapshot();
  }
  const problems = [];
  for (const [route, { n, most }] of Object.entries(expected)) {
    const got = seen.samples[route] ?? [];
    if (got.length !== n) problems.push(`${route}: ${got.length} of ${n} requests traced`);
    for (const calls of got) if (!(calls >= 1 && calls <= most)) problems.push(`${route}: ${calls} D1 calls, allowed 1 to ${most}`);
  }
  for (const route of Object.keys(seen.samples)) if (!(route in expected)) problems.push(`${route}: unexpected request`);
  check('journal, report and audit routes stay within their D1 call budgets (read 1, write 2, refusal 1)', posted.status === 200 && reversal.status === 201 && setPosted.status === 200 && sets.json?.active_id === set.id && books.status === 200 && problems.length === 0, `${JSON.stringify(seen.samples)} ${JSON.stringify(problems)}`);
  }

  // ---- A member sets their full name; the journal screens show it ----
  {
  const prep = crew.preparer;
  const named = (await draft(prep)).json.item;
  const before = (await call('GET', `${J}/journals/${named.id}`, { cookie: prep.cookie })).json.item.drafted_by_name;
  const noOrigin = await call('POST', '/api/profile/name', { cookie: prep.cookie, body: { name: 'Siti Rahayu' }, withOrigin: false });
  const signedOut = await call('POST', '/api/profile/name', { body: { name: 'Siti Rahayu' } });
  const bad = await Promise.all(['', '   ', 'a\nb', 'a\tb', 'x'.repeat(101)].map((name) => call('POST', '/api/profile/name', { cookie: prep.cookie, body: { name } })));
  const wrongType = await call('POST', '/api/profile/name', { cookie: prep.cookie, body: { name: 5 } });
  const extra = await call('POST', '/api/profile/name', { cookie: prep.cookie, body: { name: 'Siti Rahayu', identity_id: crew.owner.person } });
  const set = await call('POST', '/api/profile/name', { cookie: prep.cookie, body: { name: '  Siti Rahayu  ' } });
  const sessionNow = await call('GET', '/api/session', { cookie: prep.cookie });
  const detail = (await call('GET', `${J}/journals/${named.id}`, { cookie: crew.auditor.cookie })).json.item;
  const ownerSession = await call('GET', '/api/session', { cookie: crew.owner.cookie });
  const auditRows = data(await sql(`SELECT action, target FROM platform_audit WHERE actor_id = '${prep.person}' AND action = 'name_changed'`));
  check('a member sets their full name: trimmed, in the session and in drafted_by_name', before === 'preparer person' && set.status === 200 && set.json?.name === 'Siti Rahayu' && sessionNow.json?.identity?.name === 'Siti Rahayu' && detail.drafted_by_name === 'Siti Rahayu', JSON.stringify([before, set.status, set.json, sessionNow.json?.identity?.name, detail.drafted_by_name]));
  check('an empty, blank, multi-line, control-character or over-long name is 422 invalid_name; a non-string name is 400; an unknown field is ignored', bad.every((r) => r.status === 422 && r.json?.error === 'invalid_name') && wrongType.status === 400 && extra.status === 200 && noOrigin.status === 403 && signedOut.status === 401, JSON.stringify([bad.map((r) => `${r.status}:${r.json?.error}`), wrongType.status, extra.status, noOrigin.status, signedOut.status]));
  check('setting a name changes only the caller and is audited', ownerSession.json?.identity?.name !== 'Siti Rahayu' && auditRows.length === 2 && auditRows.every((row) => row.target === 'name'), JSON.stringify([ownerSession.json?.identity?.name, auditRows]));
  }

  // ---- A session replaced before the rename changes nothing; the check in between is the store test ----
  {
  const spare = await seedMember(JA.company, 'auditor');
  const stale = spare.cookie;
  const fresh = await login(spare.email);
  const refused = await call('POST', '/api/profile/name', { cookie: stale, body: { name: 'Lama' } });
  const nameOf = async () => data(await sql(`SELECT name FROM identities WHERE id = '${spare.person}'`))[0]?.name;
  const unchanged = await nameOf();
  const audited = await count(`SELECT count(*) AS n FROM platform_audit WHERE actor_id = '${spare.person}' AND action = 'name_changed'`);
  const accepted = await call('POST', '/api/profile/name', { cookie: fresh, body: { name: 'Baru' } });
  check('a replaced session cannot rename: 401 other_device, no name change, no audit row', refused.status === 401 && refused.json?.error === 'other_device' && unchanged === 'auditor person' && audited === 0 && accepted.status === 200 && (await nameOf()) === 'Baru', JSON.stringify([refused.status, refused.json, unchanged, audited, accepted.status]));
  }

  // ---- One membership id in two companies: each company shows only its own roles ----
  // Memberships are keyed by (company_id, id). The same person holds id M as owner in A and as preparer in B.
  {
  const M = JA.member;
  await sql(`INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${M}', '${JB.company}', '${JA.person}', 'active'); INSERT INTO membership_roles (company_id, membership_id, role, status) VALUES ('${JB.company}', '${M}', 'preparer', 'active')`);
  const rolesOf = (session, company) => session.json?.companies?.find((item) => item.id === company)?.roles;
  const inA = await call('GET', '/api/session', { cookie: JA.cookie });
  const switched = await call('POST', '/api/session/company', { cookie: JA.cookie, body: { company_id: JB.company } });
  const inB = await call('GET', '/api/session', { cookie: JA.cookie });
  const mine = (session) => session.json?.members?.find((member) => member.membership_id === M)?.roles;
  const chartB = (await call('GET', `${JBP}/accounts?limit=100`, { cookie: JB.cookie })).json.items;
  const linesB = two(1000, chartB.find((row) => row.code === '5-1030').id, chartB.find((row) => row.code === '1-1010').id);
  const theirDraft = (await call('POST', `${JBP}/journals`, { cookie: JB.cookie, body: { entry_date: day, memo: 'drafted by B owner', lines: linesB } })).json.item;
  const ownDraft = await call('POST', `${JBP}/journals`, { cookie: JA.cookie, body: { entry_date: day, memo: 'preparer in B', lines: linesB } });
  const asPreparer = await call('POST', `${JBP}/journals/${theirDraft.id}/post`, { cookie: JA.cookie, body: { expected_version: theirDraft.row_version, idempotency_key: key() } });
  await call('POST', '/api/session/company', { cookie: JA.cookie, body: { company_id: JA.company } });
  const backInA = await call('GET', '/api/session', { cookie: JA.cookie });
  check('a membership id shared by two companies keeps its roles apart: session companies, members, journal permissions', JSON.stringify(rolesOf(inA, JA.company)) === '["owner"]' && JSON.stringify(rolesOf(inA, JB.company)) === '["preparer"]'
    && switched.status === 200 && JSON.stringify(rolesOf(inB, JB.company)) === '["preparer"]' && JSON.stringify(rolesOf(inB, JA.company)) === '["owner"]' && JSON.stringify(mine(inB)) === '["preparer"]' && JSON.stringify(mine(inA)) === '["owner"]'
    && inB.json?.company?.id === JB.company && JSON.stringify(inB.json?.company?.roles) === '["preparer"]'
    && ownDraft.status === 201 && asPreparer.status === 403 && asPreparer.json?.error !== 'maker_checker' && backInA.json?.company?.id === JA.company && JSON.stringify(backInA.json?.company?.roles) === '["owner"]',
  JSON.stringify([rolesOf(inA, JA.company), rolesOf(inA, JB.company), switched.status, rolesOf(inB, JB.company), rolesOf(inB, JA.company), mine(inB), mine(inA), ownDraft.status, asPreparer.status, asPreparer.json, backInA.json?.company?.roles]));
  }
  }

  // ---- Reports: trial balance and general ledger (PR3A) ----
  {
  const RA = await seedOwner(`${id('ra')}@example.test`, 'Report A', 12);
  const RB = await seedOwner(`${id('rb')}@example.test`, 'Report B', 5);
  const R = `/api/companies/${RA.company}`;
  const crew = {};
  for (const role of ['preparer', 'reviewer', 'manager', 'closer', 'auditor']) crew[role] = await seedMember(RA.company, role);
  crew.owner = RA;
  const addAccount = async (owner, code, name, kind) => (await call('POST', `/api/companies/${owner.company}/accounts`, { cookie: owner.cookie, body: { code, name, kind } })).json.item.id;
  await addAccount(RA, '1-1025', 'Piutang lain', 'asset');
  await addAccount(RA, '2-1020', 'Utang lain', 'liability');
  const chart = (await call('GET', `${R}/accounts?limit=100`, { cookie: RA.cookie })).json.items;
  const of = (code) => chart.find((row) => row.code === code).id;
  // Lines as [code, debit, credit]: drafted by the preparer, posted by the reviewer.
  const record = async (date, lines) => {
    const made = await call('POST', `${R}/journals`, { cookie: crew.preparer.cookie, body: { entry_date: date, memo: `Uji ${date}`, lines: lines.map(([code, debit, credit]) => ({ account_id: of(code), debit: String(debit), credit: String(credit) })) } });
    const posted = await call('POST', `${R}/journals/${made.json?.item?.id}/post`, { cookie: crew.reviewer.cookie, body: { expected_version: made.json?.item?.row_version } });
    if (posted.status !== 200) throw new Error(`report journal ${date}: ${made.status} ${posted.status} ${JSON.stringify(posted.json)}`);
    return posted.json.item;
  };
  const trial = (from, to, cookie = crew.auditor.cookie) => call('GET', `${R}/trial-balance?from=${from}&to=${to}`, { cookie });
  const ledger = (code, from, to, extra = '', cookie = crew.auditor.cookie) => call('GET', `${R}/ledger?account=${of(code)}&from=${from}&to=${to}${extra}`, { cookie });
  const pair2 = (sides) => `${sides?.debit}/${sides?.credit}`;
  const threePairs = (totals) => [totals?.opening, totals?.movement, totals?.closing].map(pair2).join(' ');
  const rowOf = (report, code) => report.json?.rows?.find((row) => row.code === code);

  // The books to 30 November 2026, then two journals in December.
  await record('2026-11-30', [['1-1010', 12000000, 0], ['1-1015', 30000000, 0], ['1-1025', 13000000, 0], ['2-1020', 0, 6000000], ['3-1010', 0, 25000000],
    ['3-2010', 0, 10000000], ['4-1010', 0, 40000000], ['5-1010', 25500000, 0], ['5-1030', 500000, 0]]);
  await record('2026-12-05', [['1-1010', 3000000, 0], ['4-1010', 0, 3000000]]);
  await record('2026-12-10', [['5-1030', 50000, 0], ['1-1015', 0, 50000]]);

  const december = await trial('2026-12-01', '2026-12-31');
  check('trial balance of December: opening, movement and closing tie', december.status === 200 && december.json.fiscal_year_start === '2026-01-01' && december.json.prior_earnings === null
    && threePairs(december.json.totals) === '81000000/81000000 3050000/3050000 84000000/84000000'
    && pair2(rowOf(december, '1-1010').closing) === '15000000/0' && pair2(rowOf(december, '1-1015').closing) === '29950000/0' && pair2(rowOf(december, '4-1010').closing) === '0/43000000'
    && pair2(rowOf(december, '1-1015').movement) === '0/50000' && rowOf(december, '4-1010').name === 'Pendapatan' && rowOf(december, '4-1010').kind === 'revenue'
    && rowOf(december, '1-1010').account_id === of('1-1010') && !rowOf(december, '1-1020') && december.json.rows.map((row) => row.code).join() === [...december.json.rows.map((row) => row.code)].sort().join(), JSON.stringify(december.json));
  const early = await trial('2026-12-06', '2026-12-10');
  check('a partial month is read to the day', threePairs(early.json?.totals) === '84000000/84000000 50000/50000 84000000/84000000', JSON.stringify(early.json?.totals));
  const january = await trial('2027-01-01', '2027-01-31');
  check('a new fiscal year restarts income and expense, with last year on a computed row', january.status === 200 && !rowOf(january, '4-1010') && !rowOf(january, '5-1010') && !rowOf(january, '5-1030')
    && pair2(january.json.prior_earnings) === '0/16950000' && threePairs(january.json.totals) === '57950000/57950000 0/0 57950000/57950000', JSON.stringify(january.json));

  const everyAccount = [];
  for (const row of december.json.rows) {
    const one = await ledger(row.code, '2026-12-01', '2026-12-31');
    const net = (sides) => String(BigInt(sides.debit) - BigInt(sides.credit));
    everyAccount.push(one.json?.opening === net(row.opening) && one.json?.closing === net(row.closing));
  }
  check('each ledger opens and closes on its trial balance row', everyAccount.length === 9 && everyAccount.every(Boolean), everyAccount.join());

  const kas = await ledger('1-1010', '2026-12-01', '2026-12-31');
  check('the Kas ledger of December', kas.status === 200 && kas.json.opening === '12000000' && kas.json.closing === '15000000' && kas.json.next === null && kas.json.posted_seq === '3'
    && kas.json.account.code === '1-1010' && kas.json.items.length === 1 && kas.json.items[0].balance === '15000000' && kas.json.items[0].debit === '3000000' && kas.json.items[0].number === 'J-000002'
    && kas.json.items[0].ledger_seq === '2' && kas.json.items[0].line_no === 1 && kas.json.items[0].memo === 'Uji 2026-12-05' && kas.json.items[0].source_type === 'manual', JSON.stringify(kas.json));

  await record('2026-12-15', [['1-1010', 200000, 0], ['4-1010', 0, 200000]]);
  await record('2026-12-20', [['1-1010', 30000, 0], ['1-1010', 20000, 0], ['4-1010', 0, 50000]]);
  const whole = await ledger('1-1010', '2026-12-01', '2026-12-31');
  const paged = [];
  let cursor = '';
  for (let page = 0; page < 6; page += 1) {
    const got = (await ledger('1-1010', '2026-12-01', '2026-12-31', `&limit=1${cursor}`)).json;
    paged.push(got);
    if (!got?.next) break;
    cursor = `&${new URLSearchParams(got.next)}`;
  }
  const balances = '15000000,15200000,15230000,15250000';
  check('one line a page carries the balance across pages and inside one journal', paged.map((p) => p.items[0].balance).join() === balances && whole.json.items.map((row) => row.balance).join() === balances
    && paged.map((p) => p.opening).join() === '12000000,15000000,15200000,15230000' && paged.every((p) => p.closing === '15250000' && p.posted_seq === '5')
    && paged.map((p) => `${p.items[0].number}.${p.items[0].line_no}`).join() === 'J-000002.1,J-000004.1,J-000005.1,J-000005.2', JSON.stringify(paged));

  // Back-dated postings behind a cursor that cancel out: the balance looks the same, posted_seq does not.
  await record('2026-12-02', [['1-1010', 1000000, 0], ['1-1015', 0, 1000000]]);
  await record('2026-12-02', [['1-1015', 1000000, 0], ['1-1010', 0, 1000000]]);
  const later = (await ledger('1-1010', '2026-12-01', '2026-12-31', `&limit=1&${new URLSearchParams(paged[0].next)}`)).json;
  check('a posting between two pages moves posted_seq even when the balance does not', later.opening === paged[1].opening && later.posted_seq === '7', JSON.stringify([later.opening, later.posted_seq]));

  const sales = await ledger('4-1010', '2026-12-10', '2026-12-31');
  const salesNext = await ledger('4-1010', '2027-01-01', '2027-01-31');
  const cashNext = await ledger('1-1010', '2027-01-01', '2027-01-31');
  check('a balance is debit minus credit, and income restarts with the year', sales.json.opening === '-43000000' && sales.json.closing === '-43250000'
    && salesNext.json.opening === '0' && salesNext.json.closing === '0' && salesNext.json.items.length === 0 && cashNext.json.opening === '15250000', JSON.stringify([sales.json, salesNext.json, cashNext.json]));

  // A fiscal year from April: January still belongs to the year that began in April 2026.
  await sql(`UPDATE ledger_settings SET fiscal_year_start_month = 4 WHERE company_id = '${RA.company}'`);
  const aprilYear = await trial('2027-01-01', '2027-01-31');
  const nextYear = await trial('2027-04-01', '2027-04-30');
  const across = await trial('2027-03-01', '2027-04-30');
  const acrossLedger = await ledger('1-1010', '2027-03-01', '2027-04-30');
  check('the fiscal year start moves where income restarts and what one report may cover', aprilYear.json?.fiscal_year_start === '2026-04-01' && aprilYear.json.prior_earnings === null && pair2(rowOf(aprilYear, '4-1010').opening) === '0/43250000'
    && nextYear.json?.fiscal_year_start === '2027-04-01' && !rowOf(nextYear, '4-1010') && pair2(nextYear.json.prior_earnings) === '0/17200000'
    && [across, acrossLedger].every((r) => r.status === 422 && r.json?.error === 'invalid_range'), JSON.stringify([aprilYear.json, nextYear.json, across.json, acrossLedger.status]));
  await sql(`UPDATE ledger_settings SET fiscal_year_start_month = 1 WHERE company_id = '${RA.company}'`);

  const badRanges = await Promise.all([
    trial('2026-12-31', '2026-12-01'),
    trial('2026-12-01', '2027-01-31'),
    trial('2027-02-29', '2027-03-31'),
    call('GET', `${R}/trial-balance?to=2026-12-31`, { cookie: crew.auditor.cookie }),
    ledger('1-1010', '2026-12-31', '2026-12-01'),
  ]);
  check('a bad range is 422 invalid_range', badRanges.every((r) => r.status === 422 && r.json?.error === 'invalid_range'), badRanges.map((r) => `${r.status} ${r.json?.error}`).join());
  const badCursors = await Promise.all([
    '&after_date=2026-12-05',
    '&after_date=2026-12-05&after_seq=2',
    '&after_date=2026-11-30&after_seq=1&after_line=1',
    '&after_date=2027-01-01&after_seq=1&after_line=1',
    '&after_date=2026-12-05&after_seq=1.5&after_line=1',
    '&after_date=2026-12-05&after_seq=2&after_line=-1',
  ].map((extra) => ledger('1-1010', '2026-12-01', '2026-12-31', extra)));
  const noAccount = await call('GET', `${R}/ledger?from=2026-12-01&to=2026-12-31`, { cookie: crew.auditor.cookie });
  check('a broken or out-of-range cursor, or no account, is 400', [...badCursors, noAccount].every((r) => r.status === 400 && r.json?.error === 'invalid_request'), [...badCursors, noAccount].map((r) => r.status).join());

  // Every role reads; another company's account, session or URL is the same 404.
  const readers = await Promise.all(Object.values(crew).flatMap((who) => [trial('2026-12-01', '2026-12-31', who.cookie), ledger('1-1010', '2026-12-01', '2026-12-31', '', who.cookie)]));
  check('every role with books.read gets both reports', readers.length === 12 && readers.every((r) => r.status === 200), readers.map((r) => r.status).join());
  const theirs = await addAccount(RB, '1-9000', 'Hanya B', 'asset');
  const range = 'from=2026-12-01&to=2026-12-31';
  const foreign = await Promise.all([
    trial('2026-12-01', '2026-12-31', RB.cookie),
    ledger('1-1010', '2026-12-01', '2026-12-31', '', RB.cookie),
    call('GET', `/api/companies/${RB.company}/trial-balance?${range}`, { cookie: RA.cookie }),
    call('GET', `/api/companies/${RB.company}/ledger?account=${theirs}&${range}`, { cookie: RA.cookie }),
    call('GET', `${R}/ledger?account=${theirs}&${range}`, { cookie: RA.cookie }),
    call('GET', `${R}/ledger?account=nope&${range}`, { cookie: RA.cookie }),
  ]);
  const signedOut = await call('GET', `${R}/trial-balance?${range}`);
  const signedOutBad = await call('GET', `${R}/trial-balance?from=x`);
  check('another company\'s account, session or id is 404 and no session is 401', foreign.every((r) => r.status === 404 && r.json?.error === 'not_found') && signedOut.status === 401 && signedOutBad.status === 401, [...foreign, signedOut, signedOutBad].map((r) => r.status).join());
  const theirBooks = await call('GET', `/api/companies/${RB.company}/trial-balance?${range}`, { cookie: RB.cookie });
  check('a company with no posted journal has an empty trial balance', theirBooks.status === 200 && theirBooks.json.rows.length === 0 && theirBooks.json.prior_earnings === null && threePairs(theirBooks.json.totals) === '0/0 0/0 0/0', JSON.stringify(theirBooks.json));

  const asState = async (status) => {
    await sql(`UPDATE companies SET status = '${status}' WHERE id = '${RA.company}'`);
    const got = await Promise.all([call('GET', `${R}/accounts`, { cookie: crew.auditor.cookie }), trial('2026-12-01', '2026-12-31'), ledger('1-1010', '2026-12-01', '2026-12-31')]);
    return got.map((r) => r.status).join();
  };
  const suspended = await asState('suspended');
  const ended = await asState('ended');
  await sql(`UPDATE companies SET status = 'active' WHERE id = '${RA.company}'`);
  check('reports read while suspended and not after the company ended, like the other books', suspended === '200,200,200' && ended === '403,403,403', `${suspended} ${ended}`);

  // The totals D1 keeps are a plain sum of the posted lines, after a reversal too.
  const undone = await record('2027-01-05', [['5-1010', 7000, 0], ['1-1010', 0, 7000]]);
  const reversal = (await call('POST', `${R}/journals/${undone.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: '2027-01-06' } })).json?.item;
  await call('POST', `${R}/journals/${reversal?.id}/post`, { cookie: crew.reviewer.cookie, body: { expected_version: reversal?.row_version } });
  const stored = async () => data(await sql(`SELECT account_id, ym, CAST(debit_idr AS TEXT) AS d, CAST(credit_idr AS TEXT) AS c, CAST(last_seq AS TEXT) AS s FROM account_month_totals WHERE company_id = '${RA.company}' ORDER BY account_id, ym`));
  const summed = data(await sql(`SELECT l.account_id, e.period_year * 100 + e.period_month AS ym, CAST(sum(l.debit_idr) AS TEXT) AS d, CAST(sum(l.credit_idr) AS TEXT) AS c, CAST(max(e.ledger_seq) AS TEXT) AS s FROM journal_entries e JOIN journal_lines l ON l.company_id = e.company_id AND l.journal_entry_id = e.id WHERE e.company_id = '${RA.company}' AND e.status = 'posted' GROUP BY 1, 2 ORDER BY 1, 2`));
  const built = await stored();
  check('the month totals in D1 equal a plain sum of the posted lines', built.length > 0 && JSON.stringify(built) === JSON.stringify(summed), JSON.stringify([built, summed]));

  // Figures that do not tie are never shown; running the migration's rebuild puts them right.
  await sql(`UPDATE account_month_totals SET debit_idr = debit_idr + 1 WHERE company_id = '${RA.company}' AND account_id = '${of('1-1010')}' AND ym = 202611`);
  const untied = await trial('2026-12-01', '2026-12-31');
  for (let i = 0; i < 40 && !log.includes('does not tie'); i += 1) await delay(100);
  check('a trial balance that does not tie is server_error, logged, with no figures', untied.status === 500 && JSON.stringify(untied.json) === '{"error":"server_error"}' && log.includes(`report refused for company ${RA.company}: the trial balance does not tie`), `${untied.status} ${JSON.stringify(untied.json)}`);
  const totalsMigration = await readFile(path.join(root, 'crates/store/migrations/0009_account_month_totals.sql'), 'utf8');
  await sql(totalsMigration.slice(totalsMigration.indexOf('\nINSERT OR REPLACE')));
  const rebuilt = await trial('2026-12-01', '2026-12-31');
  check('the rebuild restores the totals', rebuilt.status === 200 && JSON.stringify(await stored()) === JSON.stringify(built), `${rebuilt.status}`);
  }

  // ---- Opening balances (PR3C) ----
  // The cut-off is 30 November 2026 and the books of December follow. Figures are the plan's shared ones.
  {
  const OA = await seedOwner(`${id('oa')}@example.test`, 'Opening A', 12);
  const OB = await seedOwner(`${id('ob')}@example.test`, 'Opening B', 5);
  const OC = await seedOwner(`${id('oc')}@example.test`, 'Opening C', 5);
  const O = `/api/companies/${OA.company}`;
  const crew = {};
  for (const role of ['preparer', 'reviewer', 'manager', 'closer', 'auditor']) crew[role] = await seedMember(OA.company, role);
  crew.owner = OA;
  const key = () => randomBytes(12).toString('hex');
  const count = async (query) => data(await sql(query))[0]?.n;
  // What one company's lines are made of: its chart by code, and its contacts.
  const booksOf = async (owner) => {
    const base = `/api/companies/${owner.company}`;
    const chart = (await call('GET', `${base}/accounts?limit=100`, { cookie: owner.cookie })).json.items;
    const contact = async (name, kind) => (await call('POST', `${base}/contacts`, { cookie: owner.cookie, body: { name, kind } })).json.item.id;
    const of = (code) => chart.find((row) => row.code === code).id;
    const maju = await contact('PT Maju', 'customer');
    const karya = await contact('CV Karya', 'customer');
    const sumber = await contact('UD Sumber', 'supplier');
    const line = (code, debit, credit, extra = {}) => ({ account_id: of(code), debit: String(debit), credit: String(credit), ...extra });
    const doc = (contact_id, document_ref, document_date) => ({ contact_id, document_ref, document_date });
    // Kas, Bank, two receivables, one payable, capital, earnings, income and expense of January to November.
    const set = (second = 5000000, earnings = 10000000) => [
      line('1-1010', 12000000, 0),
      line('1-1015', 30000000, 0),
      line('1-1020', 8000000, 0, doc(maju, 'INV-101', '2026-11-12')),
      line('1-1020', second, 0, doc(karya, 'INV-107', '2026-11-20')),
      line('2-1010', 0, 6000000, doc(sumber, 'B-55', '2026-11-25')),
      line('3-1010', 0, 25000000),
      line('3-2010', 0, earnings),
      line('4-1010', 0, 40000000),
      line('5-1010', 25500000, 0),
      line('5-1030', 500000, 0),
    ];
    return { base, of, line, doc, maju, set };
  };
  const A = await booksOf(OA);
  const B = await booksOf(OB);
  const C = await booksOf(OC);
  const cutOff = '2026-11-30';
  const opening = (who, lines, extra = {}, base = O) => call('POST', `${base}/journals`, { cookie: who.cookie, body: { source_type: 'opening', entry_date: cutOff, lines, ...extra } });
  const manual = (who, date, lines, base = O) => call('POST', `${base}/journals`, { cookie: who.cookie, body: { entry_date: date, memo: `Uji ${date}`, lines } });
  const postIt = (who, entry, idempotency_key = key(), base = O) => call('POST', `${base}/journals/${entry?.id}/post`, { cookie: who.cookie, body: { expected_version: entry?.row_version, idempotency_key } });
  const getIt = async (entry, base = O, cookie = crew.auditor.cookie) => (await call('GET', `${base}/journals/${entry}`, { cookie })).json?.item;
  const list = (cookie = crew.auditor.cookie, base = O) => call('GET', `${base}/opening-balances`, { cookie });
  const trial = (from, to) => call('GET', `${O}/trial-balance?from=${from}&to=${to}`, { cookie: crew.auditor.cookie });
  const ledger = (code, from, to, extra = '') => call('GET', `${O}/ledger?account=${A.of(code)}&from=${from}&to=${to}${extra}`, { cookie: crew.auditor.cookie });
  const pairOf = (sides) => `${sides?.debit}/${sides?.credit}`;
  const totalsOf = (report) => [report.json?.totals?.opening, report.json?.totals?.movement, report.json?.totals?.closing].map(pairOf).join(' ');
  const closingOf = (report, code) => pairOf(report.json?.rows?.find((row) => row.code === code)?.closing);
  const answer = (r) => `${r.status}:${r.json?.error}${r.json?.line === undefined ? '' : `@${r.json.line}`}`;

  const readers = await Promise.all(Object.values(crew).map((who) => list(who.cookie)));
  check('every role reads the opening sets; without one there is no active set and no date', readers.every((r) => r.status === 200 && JSON.stringify(r.json) === '{"active_id":null,"first_entry_date":null,"items":[]}'), JSON.stringify(readers.map((r) => [r.status, r.json])));
  const beforeSet = await Promise.all([trial('2026-12-01', '2026-12-31'), ledger('1-1010', '2026-12-01', '2026-12-31')]);
  check('the reports carry a null opening cut-off without a set', beforeSet.every((r) => r.status === 200 && r.json.opening_cut_off === null), JSON.stringify(beforeSet.map((r) => r.json)));
  const drafted = {};
  for (const role of ['owner', 'manager', 'preparer', 'reviewer', 'closer', 'auditor']) drafted[role] = (await opening(crew[role], A.set())).status;
  check('only owner, manager and preparer draft an opening set', JSON.stringify(drafted) === JSON.stringify({ owner: 201, manager: 201, preparer: 201, reviewer: 403, closer: 403, auditor: 403 }), JSON.stringify(drafted));

  // The draft: its own source, a default memo, documents on the receivable and payable lines.
  const createKey = key();
  const first = await opening(crew.preparer, A.set(), { idempotency_key: createKey });
  const again = await opening(crew.preparer, A.set(), { idempotency_key: createKey });
  const asManual = await call('POST', `${O}/journals`, { cookie: crew.preparer.cookie, body: { entry_date: cutOff, lines: A.set(), idempotency_key: createKey } });
  check('a retried create returns the first set; the same key as a manual journal conflicts', first.status === 201 && again.status === 201 && again.json.item.id === first.json.item.id && answer(asManual) === '409:idempotency_conflict', `${first.status} ${again.status} ${answer(asManual)}`);
  const stored = await getIt(first.json.item.id);
  check('an opening draft is its own source, defaults its memo and keeps the documents', stored?.source_type === 'opening' && stored.source_id === stored.id && stored.memo === 'Saldo awal per 30 November 2026' && stored.entry_date === cutOff && stored.total === '81000000'
    && stored.lines[2].document_ref === 'INV-101' && stored.lines[2].document_date === '2026-11-12' && stored.lines[2].contact_name === 'PT Maju' && stored.lines[0].document_ref === null && stored.original_source_type === null, JSON.stringify(stored));
  const otherType = await call('POST', `${O}/journals`, { cookie: crew.preparer.cookie, body: { source_type: 'reversal', entry_date: cutOff, lines: [] } });
  const typeOnSave = await call('POST', `${O}/journals/${stored.id}/save`, { cookie: crew.preparer.cookie, body: { source_type: 'manual', entry_date: cutOff, lines: A.set(), expected_version: stored.row_version } });
  check('the type is manual or opening at create, and never in a save', answer(otherType) === '400:invalid_request' && answer(typeOnSave) === '400:invalid_request', `${answer(otherType)} ${answer(typeOnSave)}`);

  // Every refused line is named, for typed and imported rows alike.
  const doc = A.doc(A.maju, 'INV-1', '2026-11-01');
  const ok = A.line('3-1010', 0, 5);
  const receivable = (extra) => A.line('1-1020', 5, 0, extra);
  const badSets = {
    'contact_required': [ok, receivable({ document_ref: 'INV-1', document_date: '2026-11-01' })],
    'document_required': [ok, receivable({ contact_id: A.maju, document_date: '2026-11-01' })],
    'invalid_document': [ok, receivable({ ...doc, document_date: '2026-11-31' })],
    'document_after_cutoff': [ok, receivable({ ...doc, document_date: '2026-12-01' })],
    'document_duplicate': [receivable(doc), receivable({ ...doc, document_ref: ' INV-1 ' })],
    'account_duplicate': [ok, ok],
    'document_not_allowed': [ok, A.line('1-1010', 5, 0, doc)],
    'line_one_side': [ok, A.line('1-1010', 0, 0)],
    'invalid_amount': [ok, A.line('1-1010', '1.5', 0)],
  };
  for (const [code, lines] of Object.entries(badSets)) {
    const made = await opening(crew.preparer, lines);
    check(`an opening line is refused as ${code}`, answer(made) === `422:${code}@2`, answer(made));
  }
  const cashContact = await opening(crew.preparer, [A.line('1-1010', 5, 0, { contact_id: A.maju })]);
  // The starter chart has the same account ids in every company, so another company's row is a contact here.
  const foreignLine = await opening(crew.preparer, [ok, receivable(A.doc(B.maju, 'INV-1', '2026-11-01'))]);
  const manualDoc = await manual(crew.preparer, '2026-12-01', [ok, A.line('1-1010', 5, 0, { document_ref: 'INV-1' })]);
  const manualControl = await manual(crew.preparer, '2026-12-01', [ok, receivable(doc)]);
  const refusedLines = [cashContact, foreignLine, manualDoc, manualControl].map(answer).join();
  check('a contact on another line, a foreign contact, a document or a control account on a manual journal are refused by line', refusedLines === '422:document_not_allowed@1,404:not_found@2,422:document_not_allowed@2,422:control_account@2', refusedLines);

  // 100 lines pass and 101 do not.
  const invoices = (n) => [...Array.from({ length: n - 1 }, (_, i) => receivable(A.doc(A.maju, `INV-${i}`, '2026-11-01'))), A.line('3-1010', 0, 5 * (n - 1))];
  const hundred = await opening(crew.preparer, invoices(100));
  const tooMany = await opening(crew.preparer, invoices(101));
  const hundredGot = await getIt(hundred.json?.item?.id);
  check('100 lines draft an opening set, 101 are too_many_lines', hundred.status === 201 && hundredGot?.lines?.length === 100 && answer(tooMany) === '422:too_many_lines', `${hundred.status} ${answer(tooMany)}`);
  const resaved = await call('POST', `${O}/journals/${hundred.json.item.id}/save`, { cookie: crew.preparer.cookie, body: { entry_date: cutOff, memo: 'Seratus baris', lines: invoices(100), expected_version: hundred.json.item.row_version } });
  const badSave = await call('POST', `${O}/journals/${hundred.json.item.id}/save`, { cookie: crew.preparer.cookie, body: { entry_date: '2026-10-31', lines: invoices(100), expected_version: resaved.json?.item?.row_version } });
  check('a save keeps the set an opening and checks its documents against the new cut-off', resaved.status === 200 && (await getIt(hundred.json.item.id))?.source_type === 'opening' && answer(badSave) === '422:document_after_cutoff@1', `${resaved.status} ${answer(badSave)}`);

  // An older journal waits as a draft. The month of the cut-off is locked, then reopened.
  const older = (await manual(crew.preparer, '2026-11-15', [A.line('1-1010', 10, 0), A.line('4-1010', 0, 10)])).json.item;
  const second = (await opening(crew.manager, A.set())).json.item;
  const ownPost = await postIt(crew.manager, second);
  const preparerPost = await postIt(crew.preparer, first.json.item);
  const locked = await call('POST', `${O}/periods/2026-11/lock`, { cookie: crew.closer.cookie, body: { expected_version: '1', reason: 'uji' } });
  const intoLocked = await postIt(crew.reviewer, first.json.item);
  const reopened = await call('POST', `${O}/periods/2026-11/reopen`, { cookie: crew.manager.cookie, body: { expected_version: locked.json?.item?.row_version, reason: 'uji' } });
  check('a set keeps maker-checker and the period lock', answer(ownPost) === '403:maker_checker' && preparerPost.status === 403 && locked.status === 200 && answer(intoLocked) === '422:period_locked' && reopened.status === 200, [answer(ownPost), answer(preparerPost), locked.status, answer(intoLocked), reopened.status].join());

  // Two sets posted together: one wins.
  const winnerKeys = [key(), key()];
  const pairOfSets = [first.json.item, second];
  const both = await Promise.all([postIt(crew.reviewer, first.json.item, winnerKeys[0]), postIt(crew.reviewer, second, winnerKeys[1])]);
  const won = both.findIndex((r) => r.status === 200);
  const active = pairOfSets[won];
  const retried = await postIt(crew.reviewer, active, winnerKeys[won]);
  check('two sets posted together: one posts, the other is opening_exists; the retry answers the same', both.map((r) => r.status).sort().join() === '200,409' && answer(both[1 - won]) === '409:opening_exists' && retried.status === 200 && retried.json.item.ledger_seq === both[won].json.item.ledger_seq, JSON.stringify(both.map((r) => [r.status, r.json])));
  const late = await postIt(crew.reviewer, older);
  const onCutOff = (await manual(crew.preparer, cutOff, [A.line('1-1010', 10, 0), A.line('4-1010', 0, 10)])).json.item;
  const onCutOffPost = await postIt(crew.reviewer, onCutOff);
  check('journals on or before the cut-off draft but do not post: before_cutoff', answer(late) === '422:before_cutoff' && answer(onCutOffPost) === '422:before_cutoff', `${answer(late)} ${answer(onCutOffPost)}`);

  // December, and the shared numbers.
  const cashSale = (await manual(crew.preparer, '2026-12-05', [A.line('1-1010', 3000000, 0), A.line('4-1010', 0, 3000000)])).json.item;
  const bankFee = (await manual(crew.preparer, '2026-12-10', [A.line('5-1030', 50000, 0), A.line('1-1015', 0, 50000)])).json.item;
  const decemberPosts = [await postIt(crew.reviewer, cashSale), await postIt(crew.reviewer, bankFee)];
  const december = await trial('2026-12-01', '2026-12-31');
  check('December ties out after the opening set', decemberPosts.every((r) => r.status === 200) && december.json.opening_cut_off === cutOff
    && totalsOf(december) === '81000000/81000000 3050000/3050000 84000000/84000000' && closingOf(december, '1-1010') === '15000000/0' && closingOf(december, '1-1015') === '29950000/0' && closingOf(december, '4-1010') === '0/43000000', JSON.stringify(december.json));
  // ---- SAK EMKM statements (PR4A): the books here are the worked example of the plan ----
  {
    const statements = (from, to, cookie = crew.auditor.cookie, base = O) => call('GET', `${base}/statements?from=${from}&to=${to}`, { cookie });
    const settingsOf = async () => (await call('GET', `${O}/ledger-settings`, { cookie: crew.auditor.cookie })).json.item;
    const framework = async (who, emkm_from, extra = {}) => call('POST', `${O}/ledger-settings/emkm`, { cookie: who.cookie, body: { emkm_from, expected_version: (await settingsOf()).row_version, reason: 'memenuhi syarat', ...extra } });
    const roles = ['owner', 'manager', 'preparer', 'reviewer', 'closer', 'auditor'];
    const columnsOf = (got) => got.json.columns.map((c) => [c.from, c.to, c.position, c.income, c.opening_total].join()).join(' ');

    const unrecorded = await statements('2026-01', '2026-12');
    check('without a recorded SAK EMKM date there are no statements', answer(unrecorded) === '409:framework_not_recorded' && Object.keys(unrecorded.json).join() === 'error' && (await settingsOf()).emkm_from === null, JSON.stringify(unrecorded.json));
    const refused = [];
    for (const role of ['preparer', 'reviewer', 'closer', 'auditor']) refused.push(answer(await framework(crew[role], '2024-01-01')));
    const badFramework = [
      await framework(crew.owner, '2024-01-02'),
      await framework(crew.owner, '2024-13-01'),
      await framework(crew.owner, '2024-01-01', { reason: ' ' }),
      await framework(crew.owner, undefined),
      await framework(crew.owner, '2024-01-01', { company_id: OB.company }),
      await framework(crew.owner, '2024-01-01', { expected_version: '99' }),
      await framework(crew.owner, null),
    ];
    check('only owner and manager record SAK EMKM, with a real first of a month, a reason and the version', refused.every((r) => r === '403:forbidden')
      && badFramework.map(answer).join() === '400:invalid_date,400:invalid_date,400:reason_required,400:invalid_request,400:invalid_request,409:conflict,409:conflict', `${refused.join()} ${badFramework.map(answer).join()}`);
    const byManager = await framework(crew.manager, '2025-01-01');
    const recorded = await framework(crew.owner, '2024-01-01');
    const history = (await call('GET', `${O}/ledger-settings/history`, { cookie: crew.auditor.cookie })).json.items;
    const audited = data(await sql(`SELECT action, reason, json_extract(after_json, '$.emkm_from') AS since FROM customer_audit WHERE company_id = '${OA.company}' AND action LIKE 'emkm%' ORDER BY rowid`));
    check('recording SAK EMKM keeps a version and an audit row each time', byManager.status === 200 && recorded.status === 200 && recorded.json.item.emkm_from === '2024-01-01' && recorded.json.item.solo_override === false
      && history[0].action === 'emkm_record' && history[0].snapshot.emkm_from === '2024-01-01' && history[1].snapshot.emkm_from === '2025-01-01'
      && JSON.stringify(audited) === JSON.stringify([{ action: 'emkm_record', reason: 'memenuhi syarat', since: '2025-01-01' }, { action: 'emkm_record', reason: 'memenuhi syarat', since: '2024-01-01' }]), JSON.stringify([byManager.status, recorded.json, history, audited]));

    const year = await statements('2026-01', '2026-12');
    const flat = (got, part) => Object.fromEntries(got.json[part].lines.flatMap((line) => line.accounts.map((account) => [account.code, [line.line, ...account.amounts]])));
    check('the year of the set: every figure of the worked example, and no comparative before the cut-off', year.status === 200 && year.json.emkm_from === '2024-01-01' && year.json.fiscal_year_start === '2026-01-01' && year.json.opening_cut_off === cutOff
      && columnsOf(year) === '2026-01-01,2026-12-31,ok,ok,true 2025-01-01,2025-12-31,before_cut_off,before_cut_off,false'
      && JSON.stringify(flat(year, 'position')) === JSON.stringify({
        '1-1010': ['cash', '15000000', null], '1-1015': ['cash', '29950000', null], '1-1020': ['receivable', '13000000', null], '2-1010': ['payable', '6000000', null],
        '3-1010': ['capital', '25000000', null], '3-2010': ['retained_earnings', '10000000', null],
      })
      && JSON.stringify(year.json.position.lines[0].amounts) === '["44950000",null]'
      && JSON.stringify(['assets', 'liabilities', 'equity', 'prior_earnings', 'current_earnings'].map((name) => year.json.position[name][0])) === '["57950000","6000000","51950000","0","16950000"]'
      && JSON.stringify(['revenue', 'expenses', 'before_tax', 'income_tax', 'profit'].map((name) => year.json.income[name])) === JSON.stringify([['43000000', null], ['26050000', null], ['16950000', null], ['0', null], ['16950000', null]]), JSON.stringify(year.json));
    const lastMonth = await statements('2026-12', '2026-12');
    const newYear = await statements('2027-01', '2027-01');
    check('the cut-off month alone is not income, and a month with nothing after it is a true zero', columnsOf(lastMonth) === '2026-12-01,2026-12-31,ok,ok,false 2026-11-01,2026-11-30,ok,opening_total_only,false'
      && JSON.stringify(lastMonth.json.position.assets) === '["57950000","55000000"]' && JSON.stringify(lastMonth.json.position.current_earnings) === '["16950000","14000000"]' && JSON.stringify(lastMonth.json.income.profit) === '["2950000",null]'
      && JSON.stringify(newYear.json.position.prior_earnings) === '["16950000","0"]' && JSON.stringify(newYear.json.position.current_earnings) === '["0","16950000"]' && JSON.stringify(newYear.json.income.profit) === '["0","2950000"]' && newYear.json.fiscal_year_start === '2027-01-01',
    JSON.stringify([lastMonth.json, newYear.json]));
    const tb = await trial('2026-01-01', '2026-12-31');
    const net = (code) => { const row = tb.json.rows.find((item) => item.code === code).closing; return BigInt(row.debit) - BigInt(row.credit); };
    const everyRow = { ...flat(year, 'position'), ...flat(year, 'income') };
    check('retained earnings is the account and the computed row together', String(year.json.position.retained_earnings) === '10000000,' && String(newYear.json.position.retained_earnings) === '26950000,10000000', JSON.stringify([year.json.position.retained_earnings, newYear.json.position.retained_earnings]));
    check('each statement row is the closing figure of its trial balance row', tb.json.rows.length === Object.keys(everyRow).length
      && tb.json.rows.every((row) => BigInt(everyRow[row.code][1]) === (/^[15]/.test(row.code) ? net(row.code) : -net(row.code))), JSON.stringify([tb.json.rows, everyRow]));

    await framework(crew.owner, '2026-01-01');
    const sinceThisYear = await statements('2026-01', '2026-12');
    const tooEarly = await statements('2025-12', '2025-12');
    check('a range before the SAK EMKM date is refused and a comparative before it is empty', sinceThisYear.json.columns[1].position === 'before_framework' && sinceThisYear.json.columns[1].income === 'before_framework' && sinceThisYear.json.position.assets[1] === null
      && answer(tooEarly) === '409:framework_not_effective' && Object.keys(tooEarly.json).join() === 'error', JSON.stringify([sinceThisYear.json.columns, tooEarly.json]));
    const badQueries = await Promise.all(['', '?from=2026-01', '?from=2026-01-01&to=2026-12', '?from=2026-13&to=2026-12'].map((query) => call('GET', `${O}/statements${query}`, { cookie: crew.auditor.cookie })));
    const badRanges = await Promise.all([statements('2026-12', '2026-11'), statements('2026-12', '2027-01')]);
    check('months that are missing or wrong are 400, a range out of order or over two years 422', badQueries.map(answer).join() === Array(4).fill('400:invalid_request').join() && badRanges.map(answer).join() === Array(2).fill('422:invalid_range').join(), [...badQueries, ...badRanges].map(answer).join());

    const readers = await Promise.all(roles.map((role) => statements('2026-01', '2026-12', crew[role].cookie)));
    const outsiders = await Promise.all([
      statements('2026-01', '2026-12', OB.cookie),
      statements('2026-01', '2026-12', OA.cookie, B.base),
      call('POST', `${O}/ledger-settings/emkm`, { cookie: OB.cookie, body: { emkm_from: null, expected_version: (await settingsOf()).row_version, reason: 'x' } }),
    ]);
    const signedOut = await call('GET', `${O}/statements?from=2026-01&to=2026-12`);
    check('every role reads the statements; another company is 404 and no session is 401', readers.every((r) => r.status === 200 && JSON.stringify(r.json) === JSON.stringify(readers[0].json))
      && outsiders.every((r) => answer(r) === '404:not_found') && signedOut.status === 401, [...readers.map((r) => r.status), ...outsiders.map(answer), signedOut.status].join());

    // The line of an account: by default, chosen, left alone and returned to the default.
    const accountOf = async (code) => (await call('GET', `${O}/accounts/${A.of(code)}`, { cookie: crew.auditor.cookie })).json.item;
    const listed = (await call('GET', `${O}/accounts?limit=100`, { cookie: crew.auditor.cookie })).json.items;
    check('account answers carry the line each account is on', listed.map((row) => `${row.code}:${row.statement_line}`).join() === '1-1010:cash,1-1015:cash,1-1020:receivable,2-1010:payable,3-1010:capital,3-2010:retained_earnings,4-1010:operating_revenue,5-1010:operating_expense,5-1030:operating_expense'
      && (await accountOf('5-1030')).statement_line === 'operating_expense', listed.map((row) => `${row.code}:${row.statement_line}`).join());
    const edit = async (who, code, extra) => {
      const account = await accountOf(code);
      return call('POST', `${O}/accounts/${account.id}`, { cookie: who.cookie, body: { code: account.code, name: account.name, expected_version: account.row_version, ...extra } });
    };
    const lineDenied = [];
    for (const role of ['preparer', 'reviewer', 'closer', 'auditor']) lineDenied.push(answer(await edit(crew[role], '5-1030', { statement_line: 'finance_cost' })));
    const wrongKind = await edit(crew.owner, '5-1030', { statement_line: 'cash' });
    const unknown = await edit(crew.owner, '5-1030', { statement_line: 'other' });
    const chosen = await edit(crew.manager, '5-1030', { statement_line: 'finance_cost' });
    const renamed = await edit(crew.owner, '5-1030', {});
    const moved = await statements('2026-12', '2026-12');
    const back = await edit(crew.owner, '5-1030', { statement_line: null });
    const versions = (await call('GET', `${O}/accounts/${A.of('5-1030')}/history`, { cookie: crew.auditor.cookie })).json.items.map((item) => item.snapshot.statement_line ?? null);
    check('owner and manager choose a line of the account\'s kind; left out it stays and null is the default', lineDenied.every((r) => r === '403:forbidden') && answer(wrongKind) === '400:invalid_statement_line' && answer(unknown) === '400:invalid_statement_line'
      && chosen.json?.item?.statement_line === 'finance_cost' && renamed.json?.item?.statement_line === 'finance_cost' && flat(moved, 'income')['5-1030'][0] === 'finance_cost' && back.json?.item?.statement_line === 'operating_expense'
      && JSON.stringify(versions) === '[null,"finance_cost","finance_cost",null]', JSON.stringify([lineDenied, answer(wrongKind), answer(unknown), chosen.json, renamed.json, back.json, versions]));
    const create = (code, kind, statement_line) => call('POST', `${O}/accounts`, { cookie: crew.owner.cookie, body: { code, name: `Akun ${code}`, kind, statement_line } });
    const createdWrong = await create('1-9001', 'asset', 'payable');
    const created = await create('1-9002', 'asset', 'fixed_asset');
    const createdPlain = await create('1-9003', 'asset');
    check('a new account takes a line of its kind or the default', answer(createdWrong) === '400:invalid_statement_line' && created.status === 201 && created.json.item.statement_line === 'fixed_asset' && createdPlain.json.item.statement_line === 'other_asset', JSON.stringify([createdWrong.json, created.json, createdPlain.json]));

    // The versions are read before the company loses its reads.
    const version = (await settingsOf()).row_version;
    const fees = await accountOf('5-1030');
    const asState = async (status) => {
      await sql(`UPDATE companies SET status = '${status}' WHERE id = '${OA.company}'`);
      const got = [
        await statements('2026-01', '2026-12'),
        await call('POST', `${O}/ledger-settings/emkm`, { cookie: crew.owner.cookie, body: { emkm_from: '2025-01-01', expected_version: version, reason: 'x' } }),
        await call('POST', `${O}/accounts/${fees.id}`, { cookie: crew.owner.cookie, body: { code: fees.code, name: fees.name, statement_line: 'finance_cost', expected_version: fees.row_version } }),
      ];
      return got.map((r) => r.status).join();
    };
    const suspended = await asState('suspended');
    const ended = await asState('ended');
    await sql(`UPDATE companies SET status = 'active' WHERE id = '${OA.company}'`);
    check('a suspended company reads statements and records nothing; an ended one neither', suspended === '200,403,403' && ended === '403,403,403', `${suspended} ${ended}`);
    const withdrawn = await framework(crew.manager, null);
    const after = await statements('2026-01', '2026-12');
    check('withdrawing SAK EMKM takes the statements away', withdrawn.status === 200 && withdrawn.json.item.emkm_from === null && answer(after) === '409:framework_not_recorded', `${answer(withdrawn)} ${answer(after)}`);

    // Figures that do not tie are never shown.
    await framework(crew.owner, '2026-01-01');
    const broken = (by) => sql(`UPDATE account_month_totals SET debit_idr = debit_idr + ${by} WHERE company_id = '${OA.company}' AND account_id = '${A.of('1-1010')}' AND ym = 202612`);
    await broken(1);
    const untied = await statements('2026-01', '2026-12');
    await broken(-1);
    for (let i = 0; i < 40 && !log.includes('statements do not tie'); i += 1) await delay(100);
    check('statements that do not tie are server_error, logged, with no figures', untied.status === 500 && JSON.stringify(untied.json) === '{"error":"server_error"}' && log.includes(`report refused for company ${OA.company}: the statements do not tie`)
      && (await statements('2026-01', '2026-12')).status === 200, `${untied.status} ${JSON.stringify(untied.json)}`);
  }
  // ---- Notes to the statements (PR4C): SAK EMKM is recorded since 2026-01-01 here ----
  {
    const at = (period) => `${O}/statement-notes/${period}`;
    const notes = (period, who = crew.auditor, base = O) => call('GET', `${base}/statement-notes/${period}`, { cookie: who.cookie });
    const save = (period, who, expected_version, sections, extra = {}) => call('POST', at(period), { cookie: who.cookie, body: { expected_version, sections, ...extra } });
    const history = (period, who = crew.auditor) => call('GET', `${at(period)}/history`, { cookie: who.cookie });
    const text = [{ title: 'Informasi umum', body: '<script>alert("rahasia-catatan")</script>\nbaris dua' }];
    const YEAR = '2026-01_2026-12';

    const unsaved = await notes(YEAR);
    check('notes never saved are empty, with no version and no history', unsaved.status === 200 && JSON.stringify(unsaved.json) === '{"row_version":null,"sections":[]}' && answer(await history(YEAR)) === '404:not_found', JSON.stringify(unsaved.json));
    const refused = [];
    for (const role of ['reviewer', 'closer', 'auditor']) refused.push(answer(await save(YEAR, crew[role], null, text)));
    check('reviewer, closer and auditor write no notes', refused.every((r) => r === '403:forbidden') && (await notes(YEAR)).json.row_version === null, refused.join());
    const first = await save(YEAR, crew.preparer, null, [{ title: '  Informasi umum ', body: '<script>alert("rahasia-catatan")</script>\r\nbaris dua ' }]);
    const second = await save(YEAR, crew.manager, '1', [...text, { title: 'Kas', body: 'Kas di tangan.' }]);
    const stale = await save(YEAR, crew.owner, '1', text);
    const again = await save(YEAR, crew.owner, null, text);
    const read = await notes(YEAR);
    const pairs = (sections) => JSON.stringify((sections ?? []).map((section) => [section.title, section.body]));
    check('each save compares the version; text is stored as typed, trimmed, with its line breaks', first.status === 200 && first.json.row_version === '1' && pairs(first.json.sections) === pairs(text)
      && second.json.row_version === '2' && answer(stale) === '409:conflict' && answer(again) === '409:conflict' && JSON.stringify(read.json) === JSON.stringify(second.json), JSON.stringify([first.json, second.json, stale.json, again.json, read.json]));
    const race = await Promise.all([save('2026-12_2026-12', crew.preparer, null, text), save('2026-12_2026-12', crew.owner, null, text)]);
    check('two first saves at once: one wins, the other gets 409 conflict', race.map(answer).map((r) => r.slice(0, 3)).sort().join() === '200,409' && race.some((r) => answer(r) === '409:conflict') && (await notes('2026-12_2026-12')).json.row_version === '1', race.map(answer).join());

    const long = (body) => Array.from({ length: 20 }, (_, i) => ({ title: `Bagian ${i}`, body }));
    const limits = [
      await save(YEAR, crew.owner, '2', [{ title: '', body: 'x' }]),
      await save(YEAR, crew.owner, '2', [{ title: 'x'.repeat(121), body: 'x' }]),
      await save(YEAR, crew.owner, '2', [{ title: 'x', body: ' ' }]),
      await save(YEAR, crew.owner, '2', [{ title: 'x', body: 'x'.repeat(4001) }]),
      await save(YEAR, crew.owner, '2', [{ title: 'x', body: 'a\u0007b' }]),
      await save(YEAR, crew.owner, '2', [...long('x'), { title: 'x', body: 'x' }]),
      await save(YEAR, crew.owner, '2', long('"'.repeat(2600))),
      await save(YEAR, crew.owner, '2', long('x'.repeat(7000))),
      await save(YEAR, crew.owner, '2', text, { company_id: OB.company }),
      await call('POST', at(YEAR), { cookie: crew.owner.cookie, body: { sections: text } }),
      await save(YEAR, crew.owner, 'dua', text),
    ];
    const atLimit = await save('2026-02_2026-02', crew.owner, null, long('é'.repeat(3000)));
    check('limits: 400 invalid_notes, 413 over 128 KiB, 400 for a body of another shape', limits.map(answer).join() === [...Array(7).fill('400:invalid_notes'), '413:body_too_large', ...Array(3).fill('400:invalid_request')].join()
      && atLimit.status === 200 && (await notes(YEAR)).json.row_version === '2', `${limits.map(answer).join()} ${atLimit.status}`);
    const periods = [await notes('2026-1_2026-12'), await notes('2026-01'), await notes('2026-12_2026-01'), await notes('2025-12_2026-01'), await save('2025-12_2026-01', crew.owner, null, text)];
    check('a period is two months of one fiscal year', periods.map(answer).join() === '400:invalid_request,400:invalid_request,422:invalid_range,422:invalid_range,422:invalid_range', periods.map(answer).join());

    const readers = await Promise.all(['owner', 'manager', 'preparer', 'reviewer', 'closer', 'auditor'].map((role) => notes(YEAR, crew[role])));
    const outsiders = [await notes(YEAR, { cookie: OB.cookie }), await notes(YEAR, { cookie: OA.cookie }, B.base), await call('POST', at(YEAR), { cookie: OB.cookie, body: { expected_version: '2', sections: [] } })];
    const signedOut = await call('GET', at(YEAR));
    check('every role reads the notes; another company is 404 and no session is 401', readers.every((r) => r.status === 200 && r.json.row_version === '2') && outsiders.every((r) => answer(r) === '404:not_found') && signedOut.status === 401, [...readers.map((r) => r.status), ...outsiders.map(answer), signedOut.status].join());

    // A locked month takes notes.
    await sql(`INSERT OR IGNORE INTO periods (company_id, period_year, period_month, status) VALUES ('${OA.company}', 2026, 3, 'open'); UPDATE periods SET status = 'locked' WHERE company_id = '${OA.company}' AND period_year = 2026 AND period_month = 3`);
    const locked = await save('2026-03_2026-03', crew.preparer, null, text);
    check('a locked month does not block notes', locked.status === 200, answer(locked));

    const asState = async (status) => {
      await sql(`UPDATE companies SET status = '${status}' WHERE id = '${OA.company}'`);
      const got = [await notes(YEAR), await history(YEAR), await save(YEAR, crew.owner, '2', text)];
      return got.map((r) => r.status).join();
    };
    const suspended = await asState('suspended');
    await sql(`UPDATE companies SET status = 'active' WHERE id = '${OA.company}'`);
    check('a suspended company reads notes and history and writes nothing', suspended === '200,200,403', suspended);

    const framework = async (emkm_from) => call('POST', `${O}/ledger-settings/emkm`, { cookie: crew.owner.cookie, body: { emkm_from, expected_version: (await call('GET', `${O}/ledger-settings`, { cookie: crew.owner.cookie })).json.item.row_version, reason: 'catatan' } });
    const before = await save('2025-12_2025-12', crew.owner, null, text);
    await framework(null);
    const withdrawn = [await save(YEAR, crew.owner, '2', text), await save('2026-04_2026-04', crew.owner, null, text)];
    const kept = await notes(YEAR);
    const versions = await history(YEAR);
    await framework('2026-01-01');
    check('saving needs a record that covers the range; saved notes and history stay readable without one', answer(before) === '409:framework_not_effective' && withdrawn.map(answer).join() === '409:framework_not_recorded,409:framework_not_recorded'
      && kept.status === 200 && kept.json.row_version === '2' && versions.json.items.map((item) => `${item.version}:${item.action}:${item.snapshot.sections.length}`).join() === '2:notes_save:2,1:notes_save:1' && versions.json.items.every((item) => item.actor_name), JSON.stringify([answer(before), withdrawn.map(answer), kept.json, versions.json]));

    const records = data(await sql(`SELECT (SELECT count(*) FROM statement_notes_versions WHERE company_id = '${OA.company}') AS versions, (SELECT count(*) FROM customer_audit WHERE company_id = '${OA.company}' AND action = 'statement_notes_save') AS audits`))[0];
    const label = async (locale) => (await call('GET', `${O}/audit?locale=${locale}&limit=100`, { cookie: crew.auditor.cookie })).json.items.filter((row) => row.action === 'statement_notes_save').map((row) => row.target_label);
    const [indonesian, english] = [await label('id'), await label('en')];
    check('one version and one audit row for each save, named by its period', records.versions === 5 && records.audits === 5 && indonesian.includes('Januari 2026 – Desember 2026') && indonesian.includes('Maret 2026') && english.includes('January 2026 – December 2026') && english.includes('December 2026'), JSON.stringify([records, indonesian, english]));
    check('what is written in a note never reaches the log', !log.includes('rahasia-catatan'), '');
  }
  const january = await trial('2027-01-01', '2027-01-31');
  check('January restarts income and expense, with the year of the set on the computed row', pairOf(january.json.prior_earnings) === '0/16950000' && totalsOf(january) === '57950000/57950000 0/0 57950000/57950000' && !january.json.rows.some((row) => row.code.startsWith('4-') || row.code.startsWith('5-')) && january.json.opening_cut_off === cutOff, JSON.stringify(january.json));
  const receivables = await ledger('1-1020', '2026-11-01', '2026-12-31');
  const itemized = receivables.json.items.reduce((sum, row) => sum + BigInt(row.debit) - BigInt(row.credit), 0n);
  check('the itemized receivables equal the control account', receivables.json.opening_cut_off === cutOff && receivables.json.items.every((row) => row.contact_name && row.source_type === 'opening') && itemized === 13000000n && receivables.json.closing === '13000000', JSON.stringify(receivables.json));
  const kas = await ledger('1-1010', '2026-12-01', '2026-12-31');
  check('the Kas ledger of December starts at the opening balance', kas.json.opening === '12000000' && kas.json.closing === '15000000' && kas.json.opening_cut_off === cutOff, JSON.stringify(kas.json));
  const listed = await list();
  check('the list names the active set, its total and the first date a new cut-off cannot reach', listed.json.active_id === active.id && listed.json.items[0].id === active.id && listed.json.items[0].total === '81000000' && listed.json.items[0].status === 'posted' && listed.json.items[0].number === 'J-000001' && listed.json.items[0].line_count === 10
    && listed.json.items[0].reversal_id === null && listed.json.items.slice(1).every((row) => row.status === 'draft' && row.source_type === 'opening') && listed.json.first_entry_date === '2026-12-05', JSON.stringify(listed.json));

  // Reverse and replace.
  const replacementLines = A.set(4500000, 9500000);
  const replacement = (await opening(crew.preparer, replacementLines)).json.item;
  const early = await postIt(crew.reviewer, replacement);
  const reverseAt = (date) => call('POST', `${O}/journals/${active.id}/reverse`, { cookie: crew.preparer.cookie, body: { entry_date: date } });
  const offDate = await reverseAt('2026-12-01');
  const reversed = await reverseAt(cutOff);
  const rev = reversed.json?.item;
  const moved = await call('POST', `${O}/journals/${rev?.id}/save`, { cookie: crew.preparer.cookie, body: { entry_date: '2026-12-01', expected_version: rev?.row_version } });
  const renamed = await call('POST', `${O}/journals/${rev?.id}/save`, { cookie: crew.preparer.cookie, body: { entry_date: cutOff, memo: 'Salah saldo', expected_version: rev?.row_version } });
  const revGot = await getIt(rev?.id);
  check('the reversal of a set carries the cut-off date and the documents', answer(early) === '409:opening_exists' && answer(offDate) === '422:opening_reversal_date' && reversed.status === 201 && answer(moved) === '422:opening_reversal_date' && renamed.status === 200
    && revGot.original_source_type === 'opening' && revGot.original_entry_date === cutOff && revGot.lines[2].document_ref === 'INV-101' && revGot.lines[2].credit === '8000000', JSON.stringify([answer(early), answer(offDate), reversed.status, answer(moved), renamed.status, revGot]));
  const reversalPosted = await postIt(crew.reviewer, renamed.json.item);
  const gone = await list();
  const unreplaced = await trial('2026-12-01', '2026-12-31');
  const onTheDay = await trial(cutOff, cutOff);
  check('reversed and not yet replaced: no cut-off, and the pair nets to zero', reversalPosted.status === 200 && gone.json.active_id === null && unreplaced.json.opening_cut_off === null
    && pairOf(unreplaced.json.totals.closing) === '3050000/3050000' && onTheDay.json.opening_cut_off === null && pairOf(onTheDay.json.totals.closing) === '0/0', JSON.stringify([reversalPosted.status, gone.json.active_id, unreplaced.json.totals, onTheDay.json.totals]));
  const replaced = await postIt(crew.reviewer, replacement);
  const after = await trial('2026-12-01', '2026-12-31');
  const listedAfter = await list();
  check('replaced: the new set counts once', replaced.status === 200 && pairOf(after.json.totals.opening) === '80500000/80500000' && pairOf(after.json.totals.closing) === '83500000/83500000' && closingOf(after, '1-1020') === '12500000/0'
    && listedAfter.json.active_id === replacement.id && listedAfter.json.items[0].id === replacement.id && listedAfter.json.items.some((row) => row.id === active.id && row.reversal_status === 'posted' && row.reversal_number), JSON.stringify([replaced.json, after.json.totals, listedAfter.json]));

  // Pages of one line carry the balances of one page, inside one journal too.
  const twice = (await manual(crew.preparer, '2026-12-20', [A.line('1-1010', 30000, 0), A.line('1-1010', 20000, 0), A.line('4-1010', 0, 50000)])).json.item;
  await postIt(crew.reviewer, twice);
  const whole = await ledger('1-1010', '2026-12-01', '2026-12-31');
  const paged = [];
  let cursor = '';
  for (let page = 0; page < 5; page += 1) {
    const got = (await ledger('1-1010', '2026-12-01', '2026-12-31', `&limit=1${cursor}`)).json;
    paged.push(...got.items.map((row) => row.balance));
    if (!got.next) break;
    cursor = `&${new URLSearchParams(got.next)}`;
  }
  check('the Kas ledger pages one line at a time to the same balances', paged.join() === '15000000,15030000,15050000' && whole.json.items.map((row) => row.balance).join() === paged.join() && whole.json.closing === '15050000', JSON.stringify([paged, whole.json]));

  const kept = data(await sql(`SELECT account_id, ym, CAST(debit_idr AS TEXT) AS d, CAST(credit_idr AS TEXT) AS c, CAST(last_seq AS TEXT) AS s FROM account_month_totals WHERE company_id = '${OA.company}' ORDER BY account_id, ym`));
  const plain = data(await sql(`SELECT l.account_id, e.period_year * 100 + e.period_month AS ym, CAST(sum(l.debit_idr) AS TEXT) AS d, CAST(sum(l.credit_idr) AS TEXT) AS c, CAST(max(e.ledger_seq) AS TEXT) AS s FROM journal_entries e JOIN journal_lines l ON l.company_id = e.company_id AND l.journal_entry_id = e.id WHERE e.company_id = '${OA.company}' AND e.status = 'posted' GROUP BY 1, 2 ORDER BY 1, 2`));
  check('posting, reversing and replacing sets keeps the month totals equal to a plain sum', kept.length > 0 && JSON.stringify(kept) === JSON.stringify(plain), JSON.stringify([kept, plain]));
  check('the audit and the revisions carry the set and its documents', (await count(`SELECT count(*) AS n FROM customer_audit WHERE company_id = '${OA.company}' AND target = '${replacement.id}' AND action IN ('journal_create', 'journal_post') AND json_extract(after_json, '$.source_type') = 'opening' AND json_extract(after_json, '$.lines[2].document_ref') = 'INV-101'`)) === 2);

  // Another company's set, account and session are the same 404.
  const theirs = await Promise.all([
    call('GET', `/api/companies/${OB.company}/opening-balances`, { cookie: OA.cookie }),
    call('GET', `/api/companies/${OA.company}/opening-balances`, { cookie: OB.cookie }),
    call('GET', `${B.base}/journals/${replacement.id}`, { cookie: OB.cookie }),
    call('POST', `${B.base}/journals/${replacement.id}/reverse`, { cookie: OB.cookie, body: { entry_date: cutOff } }),
    postIt(OB, replacement, key(), B.base),
  ]);
  const signedOut = await call('GET', `${O}/opening-balances`);
  check('another company\'s set or session is 404 and no session is 401', theirs.every((r) => answer(r) === '404:not_found') && signedOut.status === 401, [...theirs, signedOut].map(answer).join());

  // Solo mode: the author may post their own set.
  const own = (await opening(OB, B.set(), {}, B.base)).json.item;
  const refusedOwn = await postIt(OB, own, key(), B.base);
  const settingsB = (await call('GET', `${B.base}/ledger-settings`, { cookie: OB.cookie })).json.item;
  await call('POST', `${B.base}/ledger-settings`, { cookie: OB.cookie, body: { solo_override: true, expected_version: settingsB.row_version, reason: 'satu orang' } });
  const allowedOwn = await postIt(OB, own, key(), B.base);
  check('the author posts their own set only in solo mode', answer(refusedOwn) === '403:maker_checker' && allowedOwn.status === 200 && allowedOwn.json.item.self_posted === true, `${answer(refusedOwn)} ${allowedOwn.status}`);

  // A company with posted journals: a set races an older draft, then takes a cut-off before the first one.
  const cPrep = await seedMember(OC.company, 'preparer');
  const cRev = await seedMember(OC.company, 'reviewer');
  const cLines = [C.line('1-1010', 10, 0), C.line('4-1010', 0, 10)];
  const racingManual = (await manual(cPrep, '2026-11-15', cLines, C.base)).json.item;
  const racingSet = (await opening(cPrep, C.set(), {}, C.base)).json.item;
  const race = await Promise.all([postIt(cRev, racingManual, key(), C.base), postIt(cRev, racingSet, key(), C.base)]);
  const raced = race.map(answer).join();
  check('a set and an older journal posted together: one wins, the other names why', raced === '200:undefined,422:opening_date' || raced === '422:before_cutoff,200:undefined', raced);
  if (race[1].status === 200) {
    const undo = (await call('POST', `${C.base}/journals/${racingSet.id}/reverse`, { cookie: cPrep.cookie, body: { entry_date: cutOff } })).json.item;
    await postIt(cRev, undo, key(), C.base);
    await postIt(cRev, racingManual, key(), C.base);
  }
  const hint = (await list(cPrep.cookie, C.base)).json;
  const tooLate = (await opening(cPrep, [C.line('1-1010', 10, 0), C.line('3-1010', 0, 10)], { entry_date: '2026-11-15' }, C.base)).json.item;
  const dayBefore = (await opening(cPrep, [C.line('1-1010', 10, 0), C.line('3-1010', 0, 10)], { entry_date: '2026-11-14' }, C.base)).json.item;
  const onFirst = await postIt(cRev, tooLate, key(), C.base);
  const beforeFirst = await postIt(cRev, dayBefore, key(), C.base);
  check('with journals already posted, the cut-off has to come before the first one', hint.first_entry_date === '2026-11-15' && answer(onFirst) === '422:opening_date' && beforeFirst.status === 200, `${hint.first_entry_date} ${answer(onFirst)} ${beforeFirst.status}`);
  }

  // ---- Login and session security ----
  {
  const one = async (statement) => data(await sql(statement))[0];
  const count = async (table, where) => (await one(`SELECT count(*) AS n FROM ${table} WHERE ${where}`))?.n;
  const seedOperator = async () => {
    const person = id('id');
    const email = `${id('op')}@example.test`;
    const link = pair();
    await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${person}', 'operator', '${email}', 'Second Operator', 'active');
      INSERT INTO operator_roles (identity_id, role) VALUES ('${person}', 'platform_owner');
      INSERT INTO invitations (id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${email}', '${person}', '${link.hash}', '[]', 'recovery', 'pending', '${hoursFromNow(2)}')`);
    await call('POST', '/api/recovery/password/confirm', { body: { token: link.token, password } });
    return { person, email, cookie: await login(email) };
  };
  // The newest session of a person, made active again with its two clocks set as given.
  const age = (person, { seen = 0, ends = 6 } = {}) => sql(`UPDATE sessions SET status = 'active', last_seen_at = '${hoursFromNow(-seen)}', absolute_expires_at = '${hoursFromNow(ends)}'
    WHERE id = (SELECT id FROM sessions WHERE identity_id = '${person}' ORDER BY rowid DESC LIMIT 1)`);
  const clocks = [['idle', { seen: 3 }], ['absolute', { ends: -1 }]];
  const contextOf = async (person, company) => (await one(`SELECT c.id AS id FROM session_contexts c JOIN sessions s ON s.id = c.session_id
    WHERE s.identity_id = '${person}' AND s.status = 'active' AND c.company_id = '${company}'`))?.id;
  const join = async (company, person, role) => {
    const member = id('mem');
    await sql(`INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${member}', '${company}', '${person}', 'active');
      INSERT INTO membership_roles (company_id, membership_id, role, status) VALUES ('${company}', '${member}', '${role}', 'active')`);
    return member;
  };
  const answer = (r) => `${r.status} ${r.json?.error ?? ''}`.trim();

  const op = await seedOperator();
  const co = await seedOwner(`${id('sec')}@example.test`, 'Secure Co', 10);
  const two = await seedOwner(`${id('sec')}@example.test`, 'Second Co', 10);
  const base = `/api/companies/${co.company}`;
  const member = await seedMember(co.company, 'preparer');
  await join(two.company, member.person, 'preparer');
  const switchTo = (company, cookie) => call('POST', '/api/session/company', { cookie, body: { company_id: company } });

  // A revoked session does not get its company back.
  for (const [who, revoker, actorKind] of [['owner', co.cookie, 'customer'], ['operator', op.cookie, 'operator']]) {
    const cookie = await login(member.email);
    await switchTo(co.company, cookie);
    const ctx = await contextOf(member.person, co.company);
    const revoke = () => call('POST', `${base}/sessions/${ctx}/revoke`, { cookie: revoker });
    const revoked = await revoke();
    const back = await switchTo(co.company, cookie);
    const books = await call('GET', `${base}/accounts`, { cookie });
    check(`${who} revoke: the same session cannot reopen the company`, revoked.status === 200 && answer(back) === '403 access_revoked' && books.status === 404, `${answer(revoked)} / ${answer(back)} / ${books.status}`);
    const elsewhere = await switchTo(two.company, cookie);
    const again = await switchTo(co.company, cookie);
    const view = await call('GET', '/api/session', { cookie });
    check(`${who} revoke: another company still opens and a refused switch keeps it`, elsewhere.status === 200 && again.status === 403 && view.json?.company?.id === two.company, `${elsewhere.status} ${again.status} ${view.json?.company?.id}`);
    const fresh = await login(member.email);
    await switchTo(co.company, fresh);
    const reopened = await call('GET', `${base}/accounts`, { cookie: fresh });
    check(`${who} revoke: a new sign-in opens the company`, reopened.status === 200, String(reopened.status));
    const repeated = await revoke();
    const owned = data(await sql(`SELECT actor_kind FROM customer_audit WHERE action = 'session_revoke' AND target = '${ctx}'`));
    const platform = await count('platform_audit', `action = 'session_revoke' AND target = '${ctx}'`);
    check(`${who} revoke is audited once, where the owner reads it`, repeated.status === 404 && owned.length === 1 && owned[0].actor_kind === actorKind && platform === (who === 'operator' ? 1 : 0), `${repeated.status} ${JSON.stringify(owned)} ${platform}`);
  }
  const atomicCookie = await login(member.email);
  const atomicCtx = await contextOf(member.person, co.company);
  await sql(`CREATE TRIGGER test_no_revoke_audit BEFORE INSERT ON customer_audit WHEN NEW.action = 'session_revoke' BEGIN SELECT RAISE(ABORT, 'test'); END`);
  const failedRevoke = await call('POST', `${base}/sessions/${atomicCtx}/revoke`, { cookie: co.cookie });
  await sql('DROP TRIGGER test_no_revoke_audit');
  check('a revoke whose audit row fails revokes nothing', atomicCookie && failedRevoke.status === 500 && await count('session_contexts', `id = '${atomicCtx}' AND revoked_at IS NULL`) === 1, String(failedRevoke.status));

  // The idle and absolute limits hold on every operator route and on accept.
  const operatorRoutes = [
    ['GET', '/api/admin/companies', 403],
    ['GET', `/api/admin/companies/${co.company}`, 403],
    ['GET', '/api/admin/requests', 403],
    ['GET', '/api/admin/audit', 403],
    ['POST', '/api/admin/companies', 403, { name: 'x', owner_email: 'x@example.test', owner_name: 'x', seat_limit: 1 }],
    ['POST', '/api/admin/requests/none', 403, { decision: 'fulfill' }],
    ['POST', '/api/admin/identities/none/setup-link', 403],
    ['POST', `${base}/sessions/none/revoke`, 404],
  ];
  const limits = await seedOperator();
  await age(limits.person, { seen: 1 });
  const within = await call('GET', '/api/admin/companies', { cookie: limits.cookie });
  check('an operator session inside both limits works', within.status === 200, String(within.status));
  for (const [clock, times] of clocks) {
    const got = [];
    for (const [method, url, , body] of operatorRoutes) {
      await age(limits.person, times);
      got.push((await call(method, url, { cookie: limits.cookie, body })).status);
    }
    check(`${clock} expiry closes every operator route`, got.join() === operatorRoutes.map((route) => route[2]).join(), got.join());
  }
  const joiner = await seedMember(two.company, 'preparer');
  const pendingMember = id('mem');
  const joinLink = pair();
  await sql(`INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${pendingMember}', '${co.company}', '${joiner.person}', 'pending');
    INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${co.company}', '${joiner.email}', '${joiner.person}', '${joinLink.hash}', '["reviewer"]', 'invitation', 'pending', '${hoursFromNow(2)}')`);
  const accept = (cookie) => call('POST', '/api/invitations/accept', { cookie, body: { token: joinLink.token } });
  for (const [clock, times] of clocks) {
    await age(joiner.person, times);
    const refused = await accept(joiner.cookie);
    check(`${clock} expiry blocks accepting an invitation`, answer(refused) === '401 sign_in_required' && await count('memberships', `id = '${pendingMember}' AND status = 'pending'`) === 1, answer(refused));
  }
  const joined = await accept(await login(joiner.email));
  const replayed = await accept(await login(joiner.email));
  check('accepting an invitation is audited once', joined.status === 200 && replayed.status === 404
    && await count('customer_audit', `company_id = '${co.company}' AND action = 'invitation_accept' AND actor_id = '${joiner.person}' AND target = '${pendingMember}'`) === 1, `${answer(joined)} / ${replayed.status}`);

  // Writes are accepted from this environment's origin only.
  const from = (url) => call('POST', '/api/logout', { withOrigin: false, testHeaders: { Origin: url } });
  const origins = [];
  for (const url of ['https://aequitas.andresholivin.tech', 'https://aequitas.staging.andresholivin.tech', 'http://localhost:3000']) origins.push((await from(url)).status);
  check('a local run refuses the deployed origins and takes a local one', origins.join() === '403,403,200', origins.join());

  // The session lists show live sessions only.
  const list = await seedOwner(`${id('list')}@example.test`, 'List Co', 5);
  const lister = await seedMember(list.company, 'preparer');
  await login(lister.email);
  const listerCookie = await login(lister.email);
  const lengths = async () => [
    (await call('GET', `/api/companies/${list.company}/sessions`, { cookie: list.cookie })).json?.sessions?.length,
    (await call('GET', `/api/admin/companies/${list.company}`, { cookie: op.cookie })).json?.sessions?.length,
  ].join();
  check('replaced sessions are not listed', await lengths() === '2,2', await lengths());
  await call('POST', '/api/logout', { cookie: listerCookie });
  check('a signed-out session is not listed', await lengths() === '1,1', await lengths());
  await login(lister.email);
  for (const [clock, times] of clocks) {
    await age(lister.person, times);
    check(`a session past the ${clock} limit is not listed`, await lengths() === '1,1', await lengths());
  }

  // A signed-out or replaced session cannot switch company or accept ownership.
  const heir = await seedMember(co.company, 'manager');
  const transferId = id('tr');
  const acceptTransfer = (cookie, pass = password, company = co.company) => call('POST', `/api/companies/${company}/transfer/accept`, { cookie, body: { password: pass } });
  await sql(`INSERT INTO ownership_transfers (id, company_id, from_membership_id, to_membership_id, reason, keep_outgoing, status, created_at) VALUES ('${transferId}', '${co.company}', '${co.member}', '${heir.member}', 'N1 test', 1, 'pending', '${hoursFromNow(0)}')`);
  const signedOutCookie = await login(heir.email);
  await call('POST', '/api/logout', { cookie: signedOutCookie });
  const replacedCookie = await login(heir.email);
  await login(heir.email);
  const stale = [await switchTo(co.company, signedOutCookie), await acceptTransfer(signedOutCookie), await switchTo(co.company, replacedCookie), await acceptTransfer(replacedCookie)].map(answer);
  check('a signed-out or replaced session cannot switch or accept ownership', stale.join() === '401 signed_out,401 signed_out,401 other_device,401 other_device' && await count('ownership_transfers', `id = '${transferId}' AND status = 'pending'`) === 1, stale.join());
  await sql(`UPDATE ownership_transfers SET status = 'cancelled' WHERE id = '${transferId}'`);

  // Start and accept of a transfer are audited once each.
  const heirCookie = await login(heir.email);
  await call('POST', '/api/step-up', { cookie: co.cookie, body: { password } });
  const startTransfer = () => call('POST', `${base}/transfer`, { cookie: co.cookie, body: { successor_membership_id: heir.member, reason: 'Handover to the manager', keep_outgoing: true } });
  const started = await startTransfer();
  const startedTwice = await startTransfer();
  const accepted = await acceptTransfer(heirCookie);
  const acceptedTwice = await acceptTransfer(heirCookie);
  check('starting a transfer is audited once with its reason', started.status === 200 && startedTwice.status !== 200
    && await count('customer_audit', `company_id = '${co.company}' AND action = 'ownership_transfer_start' AND actor_id = '${co.person}' AND target = '${heir.member}' AND reason = 'Handover to the manager'`) === 1, `${started.status} ${startedTwice.status}`);
  check('accepting a transfer is audited once', accepted.status === 200 && acceptedTwice.status === 404
    && await count('customer_audit', `company_id = '${co.company}' AND action = 'ownership_transfer_accept' AND actor_id = '${heir.person}' AND target = '${heir.member}'`) === 1, `${accepted.status} ${acceptedTwice.status}`);

  // Setup links, account requests and new passwords are audited, and only when they happen.
  const linkFor = (person) => call('POST', `/api/admin/identities/${person}/setup-link`, { cookie: op.cookie });
  await linkFor(member.person);
  const noIdentity = await linkFor('none');
  check('a setup link is audited for the platform and for each company of the person', noIdentity.status === 404
    && await count('platform_audit', `action = 'setup_link' AND actor_id = '${op.person}' AND target = '${member.person}'`) === 1
    && await count('customer_audit', `action = 'setup_link' AND actor_id = '${op.person}' AND company_id IN ('${co.company}', '${two.company}')`) === 2, String(noIdentity.status));
  const request = async (email) => {
    const requestId = id('req');
    await sql(`INSERT INTO login_requests (id, company_id, email_normalized, roles_json, purpose, status) VALUES ('${requestId}', '${two.company}', '${email}', '["preparer"]', 'audit test', 'pending')`);
    return { requestId, decide: (body) => call('POST', `/api/admin/requests/${requestId}`, { cookie: op.cookie, body }) };
  };
  const audited = async (action, target) => [
    await count('platform_audit', `action = '${action}' AND target = '${target}' AND actor_kind = 'operator'`),
    await count('customer_audit', `action = '${action}' AND target = '${target}' AND company_id = '${two.company}'`),
  ].join();
  const declining = await request(`${id('no')}@example.test`);
  await declining.decide({ decision: 'decline', reason: 'Not on the contract' });
  const declinedTwice = await declining.decide({ decision: 'decline', reason: 'Not on the contract' });
  check('a declined request is audited once', declinedTwice.status === 409 && await audited('login_request_decline', declining.requestId) === '1,1', await audited('login_request_decline', declining.requestId));
  const fulfilling = await request(`${id('request')}@example.test`);
  const unsent = await fulfilling.decide({ decision: 'fulfill' });
  const afterUnsent = await audited('login_request_fulfill', fulfilling.requestId);
  const sentNow = await fulfilling.decide({ decision: 'fulfill' });
  check('a request is audited as fulfilled only when the invitation was sent', unsent.status === 502 && afterUnsent === '0,0' && sentNow.status === 200 && await audited('login_request_fulfill', fulfilling.requestId) === '1,1', `${unsent.status} ${afterUnsent} ${sentNow.status}`);
  const reset = pair();
  await sql(`INSERT INTO invitations (id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${member.email}', '${member.person}', '${reset.hash}', '[]', 'recovery', 'pending', '${hoursFromNow(2)}')`);
  const before = await count('platform_audit', `action = 'password_set' AND target = '${member.person}'`);
  const confirm = () => call('POST', '/api/recovery/password/confirm', { body: { token: reset.token, password } });
  const set = await confirm();
  const setTwice = await confirm();
  check('a new password is audited once', set.status === 200 && setTwice.status === 404 && await count('platform_audit', `action = 'password_set' AND target = '${member.person}'`) === before + 1, `${set.status} ${setTwice.status} ${before}`);
  const secrets = [joinLink.token, joinLink.hash, reset.token, reset.hash, password];
  const written = JSON.stringify([data(await sql('SELECT * FROM customer_audit')), data(await sql('SELECT * FROM platform_audit'))]);
  check('audit rows hold no token, hash or password', !secrets.some((secret) => written.includes(secret)));
  const trail = (await call('GET', `${base}/audit?limit=100`, { cookie: heirCookie })).json?.items ?? [];
  const labelled = ['session_revoke', 'invitation_accept', 'ownership_transfer_start', 'ownership_transfer_accept', 'setup_link']
    .map((action) => [action, trail.find((row) => row.action === action)]);
  check('the company audit names the person behind each access event', labelled.every(([, row]) => row && row.target_label !== row.target.slice(0, 8) && !row.target.startsWith(row.target_label)), JSON.stringify(labelled.map(([action, row]) => [action, row?.target_label])));
  const requests = (await call('GET', `/api/companies/${two.company}/audit?limit=100`, { cookie: two.cookie })).json?.items ?? [];
  const byOperator = trail.filter((row) => row.actor_kind === 'operator');
  const shown = JSON.stringify(trail);
  check('the company audit never sends an operator name or address', byOperator.length > 0 && byOperator.every((row) => row.actor_name === null)
    && !shown.includes('Second Operator') && !shown.includes(op.email) && trail.some((row) => row.actor_kind === 'customer' && row.actor_name), JSON.stringify(byOperator.map((row) => row.actor_name)));
  check('the company audit names the requested address', ['login_request_fulfill', 'login_request_decline'].every((action) => requests.find((row) => row.action === action)?.target_label?.endsWith('@example.test')), JSON.stringify(requests.map((row) => [row.action, row.target_label])));

  // Password re-checks share the sign-in failure limit.
  const guess = await seedOwner(`${id('guess')}@example.test`, 'Guess Co', 5);
  const stepUp = (pass) => call('POST', '/api/step-up', { cookie: guess.cookie, body: { password: pass } });
  const tries = [];
  for (let i = 0; i < 10; i += 1) tries.push((await stepUp('wrong-password-here')).status);
  const locked = await stepUp(password);
  check('step-up stops after ten wrong passwords', tries.every((status) => status === 401) && answer(locked) === '429 too_many_attempts'
    && await count('sessions', `identity_id = '${guess.person}' AND step_up_at IS NOT NULL`) === 0, `${tries.join()} ${answer(locked)}`);
  const guessHeir = await seedMember(guess.company, 'manager');
  const guessTransfer = id('tr');
  await sql(`INSERT INTO ownership_transfers (id, company_id, from_membership_id, to_membership_id, reason, keep_outgoing, status, created_at) VALUES ('${guessTransfer}', '${guess.company}', '${guess.member}', '${guessHeir.member}', 'S5 test', 1, 'pending', '${hoursFromNow(0)}')`);
  const heirTries = [];
  for (let i = 0; i < 10; i += 1) heirTries.push((await acceptTransfer(guessHeir.cookie, 'wrong-password-here', guess.company)).status);
  const heirLocked = await acceptTransfer(guessHeir.cookie, password, guess.company);
  check('accepting a transfer stops after ten wrong passwords', heirTries.every((status) => status === 401) && answer(heirLocked) === '429 too_many_attempts'
    && await count('ownership_transfers', `id = '${guessTransfer}' AND status = 'pending'`) === 1, `${heirTries.join()} ${answer(heirLocked)}`);

  // Password recovery: limited per address, the same answer for any address, and the mail is sent after the answer.
  const attempts = async (email) => (await call('GET', `/__test/mail?email=${encodeURIComponent(email)}`)).json.attempts;
  const settled = async (email, n) => {
    for (let i = 0; i < 40 && await attempts(email) < n; i += 1) await delay(100);
    await delay(500);
    return attempts(email);
  };
  const recover = (email) => call('POST', '/api/recovery/password', { body: { email } });
  const known = guessHeir.email;
  const unknown = `${id('nobody')}@example.test`;
  const answers = [];
  for (let i = 0; i < 3; i += 1) {
    answers.push(await recover(known), await recover(unknown));
    await settled(known, i + 1);
  }
  const kept = pair();
  await sql(`UPDATE invitations SET status = 'superseded' WHERE email_normalized = '${known}' AND kind = 'recovery' AND status = 'pending';
    INSERT INTO invitations (id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${known}', '${guessHeir.person}', '${kept.hash}', '[]', 'recovery', 'pending', '${hoursFromNow(2)}')`);
  answers.push(await recover(known), await recover(unknown));
  const sent = await settled(known, 4);
  const stillValid = await call('POST', '/api/recovery/password/preview', { body: { token: kept.token } });
  check('recovery sends at most three links an hour and keeps the last one', sent === 3 && stillValid.status === 200, `${sent} ${stillValid.status}`);
  check('recovery answers every request the same way', new Set(answers.map((r) => `${r.status} ${JSON.stringify(r.json)}`)).size === 1 && await attempts(unknown) === 0, JSON.stringify(answers.map((r) => r.status)));
  const slow = `slow-${id('r')}@example.test`;
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${id('id')}', 'customer', '${slow}', 'Slow mail', 'active')`);
  const startedAt = Date.now();
  await recover(slow);
  const took = Date.now() - startedAt;
  check('recovery does not wait for the mail service', took < 2000 && await settled(slow, 1) === 1, `${took} ms`);

  // The mock accepts mail for "sent-" addresses and refuses the others used here.
  const someone = async (prefix) => {
    const person = id('id');
    const email = `${id(prefix)}@example.test`;
    await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${person}', 'customer', '${email}', 'Recovering person', 'active')`);
    const earlier = pair();
    await sql(`INSERT INTO invitations (id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${email}', '${person}', '${earlier.hash}', '[]', 'recovery', 'pending', '${hoursFromNow(2)}')`);
    return { person, email, earlier };
  };
  const preview = async (link) => (await call('POST', '/api/recovery/password/preview', { body: { token: link.token } })).status;
  const open = (person) => count('invitations', `identity_id = '${person}' AND kind = 'recovery' AND status = 'pending'`);

  // Sign-in cannot use up a person's recovery allowance.
  const target = await someone('target');
  for (let i = 0; i < 3; i += 1) await call('POST', '/api/login', { body: { email: `recovery:${target.email}`, password: 'wrong-password-here' } });
  await recover(target.email);
  check('failed sign-ins cannot use up password recovery', await settled(target.email, 1) === 1, String(await attempts(target.email)));

  const undelivered = await someone('down');
  await recover(undelivered.email);
  await settled(undelivered.email, 1);
  const stillWorks = await preview(undelivered.earlier);
  check('a recovery mail that fails leaves the earlier link working', stillWorks === 200, String(stillWorks));
  const used = await call('POST', '/api/recovery/password/confirm', { body: { token: undelivered.earlier.token, password } });
  check('a new password ends every other recovery link', used.status === 200 && await open(undelivered.person) === 0, `${used.status} ${await open(undelivered.person)}`);
  const delivered = await someone('sent');
  await recover(delivered.email);
  await settled(delivered.email, 1);
  check('a delivered recovery link cancels the earlier one', await preview(delivered.earlier) === 404 && await open(delivered.person) === 1, `${await open(delivered.person)}`);

  // ---- Operator pages, the owner invitation and ownership transfer ----
  const newOwnerless = async (prefix, seats = 3) => {
    const email = `${id(prefix)}@example.test`;
    const made = await call('POST', '/api/admin/companies', { cookie: op.cookie, body: { name: `${prefix} company`, owner_email: email, owner_name: `${prefix} owner`, seat_limit: seats } });
    const row = await one(`SELECT m.company_id AS company, m.id AS member, m.identity_id AS person FROM memberships m JOIN identities i ON i.id = m.identity_id WHERE i.email_normalized = '${email}'`);
    return { email, made, ...row };
  };
  const view = async (company) => (await call('GET', `/api/admin/companies/${company}`, { cookie: op.cookie })).json;
  const invite = (company, cookie = op.cookie) => call('POST', `/api/admin/companies/${company}/owner-invitation`, { cookie });
  const ownerLinks = (company, status) => count('invitations', `company_id = '${company}' AND kind = 'invitation' AND roles_json = '["owner"]' AND status = '${status}'`);
  // A link with a known token, in place of the one that was mailed.
  const withToken = async (company) => {
    const link = pair();
    await sql(`UPDATE invitations SET token_hash = '${link.hash}' WHERE company_id = '${company}' AND status = 'pending' AND roles_json = '["owner"]'`);
    return link;
  };
  const inviteWorks = async (link) => (await call('POST', '/api/invitations/preview', { body: { token: link.token } })).status;

  // S8: a failed first mail saves the company, says so, and can be sent again.
  const lost = await newOwnerless('request');
  check('a failed owner mail still reports the saved company', lost.made.status === 200 && lost.made.json?.company_id === lost.company && lost.made.json?.invitation_sent === false, `${lost.made.status} ${JSON.stringify(lost.made.json)}`);
  const firstLink = await withToken(lost.company);
  const resent = await invite(lost.company);
  check('the owner invitation is sent again and supersedes the old one', resent.status === 200 && await inviteWorks(firstLink) === 404
    && await ownerLinks(lost.company, 'pending') === 1 && await ownerLinks(lost.company, 'superseded') === 1, `${answer(resent)} ${await ownerLinks(lost.company, 'pending')}`);
  check('sending it again is audited for the platform and the company', await count('platform_audit', `action = 'owner_invitation' AND company_id = '${lost.company}' AND actor_id = '${op.person}' AND target = '${lost.person}'`) === 1
    && await count('customer_audit', `action = 'owner_invitation' AND company_id = '${lost.company}' AND actor_id = '${op.person}' AND target = '${lost.member}'`) === 1);
  const expiring = await newOwnerless('request');
  await sql(`UPDATE invitations SET expires_at = '${hoursFromNow(-1)}' WHERE company_id = '${expiring.company}'`);
  const expiredView = await view(expiring.company);
  check('an expired owner invitation is not shown as waiting, and names who to invite again', expiredView?.setup === null && expiredView?.invitee_email === expiring.email, JSON.stringify([expiredView?.setup, expiredView?.invitee_email]));
  const revived = await invite(expiring.company);
  const revivedView = await view(expiring.company);
  check('an expired owner invitation can be sent again', revived.status === 200 && revivedView?.setup?.kind === 'invitation' && Date.parse(revivedView.setup.expires_at) > Date.now(), `${answer(revived)} ${JSON.stringify(revivedView?.setup)}`);
  const unsendable = await newOwnerless('down');
  const stillDown = await invite(unsendable.company);
  check('a resend whose mail fails says so and keeps one live invitation', answer(stillDown) === '502 send_failed' && await ownerLinks(unsendable.company, 'pending') === 1, answer(stillDown));
  const full = await newOwnerless('request', 1);
  await seedMember(full.company, 'auditor');
  const fullLinks = await ownerLinks(full.company, 'pending');
  const noRoom = await invite(full.company);
  check('a full company gets no new owner invitation', answer(noRoom) === '409 seats_full' && await ownerLinks(full.company, 'pending') === fullLinks && await ownerLinks(full.company, 'superseded') === 0, answer(noRoom));
  const owned = await invite(co.company);
  check('a company with an owner gets no owner invitation', answer(owned) === '409 owner_exists', answer(owned));
  check('only the operator sends an owner invitation', (await invite(lost.company, co.cookie)).status === 403);
  const unaudited = await newOwnerless('request');
  await sql(`CREATE TRIGGER test_no_invite_audit BEFORE INSERT ON platform_audit WHEN NEW.action = 'owner_invitation' BEGIN SELECT RAISE(ABORT, 'test'); END`);
  const failedInvite = await invite(unaudited.company);
  await sql('DROP TRIGGER test_no_invite_audit');
  check('a resend whose audit row fails changes nothing', failedInvite.status === 500 && await ownerLinks(unaudited.company, 'pending') === 1 && await ownerLinks(unaudited.company, 'superseded') === 0, String(failedInvite.status));

  // N2: the status counts only links that work for the right person.
  const status = await seedOwner(`${id('n2')}@example.test`, 'Status Co', 5);
  const staff = await seedMember(status.company, 'preparer');
  const link = (kind, person, company, hours, roles = '[]') => sql(`INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', ${company ? `'${company}'` : 'NULL'}, '${id('x')}@example.test', '${person}', '${pair().hash}', '${roles}', '${kind}', 'pending', '${hoursFromNow(hours)}')`);
  await link('invitation', staff.person, status.company, 2, '["preparer"]');
  await link('setup', staff.person, null, 2);
  await link('invitation', status.person, status.company, 2, '["owner"]');
  const others = await view(status.company);
  check('links of other people are not the owner setup link', others?.setup === null, JSON.stringify(others?.setup));
  await link('setup', status.person, null, -1);
  check('an expired setup link is not waiting', (await view(status.company))?.setup === null);
  await link('setup', status.person, null, 2);
  const waiting = await view(status.company);
  check('the owner setup link is waiting', waiting?.setup?.kind === 'setup', JSON.stringify(waiting?.setup));

  // Item 9: the session lists say whose each session is.
  await sql(`UPDATE identities SET name = '' WHERE id = '${staff.person}'`);
  const ownerList = (await call('GET', `/api/companies/${status.company}/sessions`, { cookie: status.cookie })).json?.sessions ?? [];
  const operatorList = (await view(status.company))?.sessions ?? [];
  const who = (list) => list.map((row) => `${row.member}:${Boolean(row.current)}`).sort().join('|');
  check('the owner list names each member and marks the owner\'s own session', who(ownerList) === [`${staff.email}:false`, 'Status Co owner:true'].sort().join('|'), who(ownerList));
  check('the operator list names each member', who(operatorList) === [`${staff.email}:false`, 'Status Co owner:false'].sort().join('|'), who(operatorList));

  // S7: failed sign-ins cannot bury real actions, and the list pages by (at, id).
  await sql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 250)
    INSERT INTO platform_audit (id, action_id, at, actor_kind, actor_id, action, target, request_id)
    SELECT 'flood-' || i, 'flood-' || i, '2099-01-01T00:00:00.000Z', 'anonymous', 'unknown', 'login_failed', 'nobody' || i || '@example.test', 'flood-' || i FROM n`);
  const trailPage = async (query) => (await call('GET', `/api/admin/audit${query}`, { cookie: op.cookie })).json;
  const real = await trailPage('');
  check('failed sign-ins are hidden by default', (real?.items ?? []).length > 0 && real.items.every((row) => row.action !== 'login_failed') && real.items.some((row) => row.action === 'owner_invitation'), JSON.stringify((real?.items ?? []).slice(0, 3)));
  const walk = async (failed) => {
    const seen = [];
    let next = null;
    do {
      const query = new URLSearchParams({ limit: '100', ...(failed ? { failed: '1' } : {}), ...(next ? { before: next } : {}) });
      const body = await trailPage(`?${query}`);
      seen.push(...(body?.items ?? []).map((row) => row.id));
      next = body?.next;
    } while (next && seen.length < 5000);
    return seen;
  };
  const everything = await walk(true);
  const actions = await walk(false);
  check('the operator audit pages through every row once', everything.length === await count('platform_audit', '1') && new Set(everything).size === everything.length
    && actions.length === await count('platform_audit', "action <> 'login_failed'") && new Set(actions).size === actions.length, `${everything.length} ${actions.length}`);
  check('a bad operator audit cursor is 400', (await call('GET', '/api/admin/audit?before=nonsense', { cookie: op.cookie })).status === 400);
  check('platform_audit has an index on its order', await count('sqlite_master', "type = 'index' AND tbl_name = 'platform_audit' AND sql IS NOT NULL") > 0);

  // N9: the rows name their targets.
  const rows100 = (await trailPage('?limit=100'))?.items ?? [];
  const labelOf = (action, target) => rows100.find((row) => row.action === action && (!target || row.target === target))?.target_label;
  check('the operator audit names its targets', labelOf('owner_invitation', lost.person) === 'request owner' && labelOf('company_create', lost.company) === 'request company'
    && labelOf('login') && !labelOf('login').startsWith('id-'), JSON.stringify([labelOf('owner_invitation', lost.person), labelOf('company_create', lost.company), labelOf('login')]));

  // Item 8: a transfer can be seen, accepted and cancelled.
  const hand = await seedOwner(`${id('hand')}@example.test`, 'Handover Co', 6);
  const taker = await seedMember(hand.company, 'manager');
  const bystander = await seedMember(hand.company, 'preparer');
  const handBase = `/api/companies/${hand.company}/transfer`;
  const pendingOf = async (cookie) => (await call('GET', '/api/session', { cookie })).json?.transfer ?? null;
  const begin = async (to = taker) => {
    await call('POST', '/api/step-up', { cookie: hand.cookie, body: { password } });
    return call('POST', handBase, { cookie: hand.cookie, body: { successor_membership_id: to.member, reason: 'Handing the books over', keep_outgoing: false } });
  };
  const cancel = (cookie = hand.cookie) => call('POST', `${handBase}/cancel`, { cookie });
  const take = () => call('POST', `${handBase}/accept`, { cookie: taker.cookie, body: { password } });
  const trailOf = (action) => count('customer_audit', `company_id = '${hand.company}' AND action = '${action}'`);
  const pendingCount = () => count('ownership_transfers', `company_id = '${hand.company}' AND status = 'pending'`);
  const ownerNow = async () => (await one(`SELECT membership_id AS id FROM membership_roles WHERE company_id = '${hand.company}' AND role = 'owner' AND status = 'active'`))?.id;
  check('no transfer is shown before one starts', await pendingOf(hand.cookie) === null);
  await begin();
  const seen = [await pendingOf(hand.cookie), await pendingOf(taker.cookie), await pendingOf(bystander.cookie)];
  check('the owner and the successor see the pending transfer, nobody else', seen[0]?.to_membership_id === taker.member && seen[1]?.from_membership_id === hand.member && seen[2] === null, JSON.stringify(seen));
  const notOwner = [await cancel(taker.cookie), await cancel(bystander.cookie), await cancel(co.cookie)].map((r) => r.status);
  check('only the owner cancels a transfer', notOwner.join() === '404,404,404' && await pendingCount() === 1, notOwner.join());
  await sql(`CREATE TRIGGER test_no_cancel_audit BEFORE INSERT ON customer_audit WHEN NEW.action = 'ownership_transfer_cancel' BEGIN SELECT RAISE(ABORT, 'test'); END`);
  const failedCancel = await cancel();
  await sql('DROP TRIGGER test_no_cancel_audit');
  check('a cancel whose audit row fails cancels nothing', failedCancel.status === 500 && await pendingCount() === 1, String(failedCancel.status));
  const cancelled = await cancel();
  const cancelledTwice = await cancel();
  const late = await take();
  check('a cancelled transfer is audited once and cannot be accepted', cancelled.status === 200 && answer(cancelledTwice) === '409 not_pending' && late.status === 404
    && await trailOf('ownership_transfer_cancel') === 1 && await ownerNow() === hand.member && await pendingOf(taker.cookie) === null, `${answer(cancelled)} ${answer(cancelledTwice)} ${late.status}`);
  const handTrail = (await call('GET', `/api/companies/${hand.company}/audit`, { cookie: hand.cookie })).json?.items ?? [];
  check('the company audit names the successor of a cancelled transfer', handTrail.find((row) => row.action === 'ownership_transfer_cancel')?.target_label === 'manager person', JSON.stringify(handTrail.slice(0, 2)));
  const restarted = await begin();
  const race = await Promise.all([cancel(), take()]);
  const owner = await ownerNow();
  const counts = [await trailOf('ownership_transfer_cancel') - 1, await trailOf('ownership_transfer_accept')];
  check('a cancel and an accept at once: exactly one wins', restarted.status === 200 && race.filter((r) => r.status === 200).length === 1 && await pendingCount() === 0
    && (race[0].status === 200 ? owner === hand.member && counts.join() === '1,0' : owner === taker.member && counts.join() === '0,1'), `${race.map(answer)} ${owner} ${counts}`);

  // S9: the customer list costs the same number of queries for any number of companies.
  await sql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 30)
    INSERT INTO companies (id, name, status, seat_limit) SELECT 'bulk-' || i, 'Bulk ' || i, 'active', 3 FROM n`);
  await sql(`UPDATE sessions SET last_seen_at = '${new Date().toISOString()}' WHERE status = 'active' AND identity_id = '${op.person}'`);
  await clearTraces();
  const listed = await call('GET', '/api/admin/companies', { cookie: op.cookie });
  let calls = 0;
  for (let i = 0; i < 20 && !calls; i += 1) {
    await delay(250);
    calls = (await trace("SELECT count(*) FROM spans WHERE kind = 'd1'"))[0][0];
  }
  const mine = listed.json?.companies?.find((row) => row.id === status.company);
  const total = await count('companies', '1');
  check('the customer list takes three D1 calls for more than thirty companies', listed.status === 200 && total > 30 && listed.json.companies.length === total && calls >= 1 && calls <= 3, `${listed.status} ${total} companies, ${calls} D1 calls`);
  check('the customer list keeps seats and owner', mine?.seats_used === 2 && mine.owner_name === 'Status Co owner' && mine.owner_email?.startsWith('n2-'), JSON.stringify(mine));

  // ---- Member deactivate and reactivate ----
  const team = await seedOwner(`${id('team')}@example.test`, 'Team Co', 4);
  const lead = await seedMember(team.company, 'manager');
  const clerk = await seedMember(team.company, 'preparer');
  const side = await seedOwner(`${id('side')}@example.test`, 'Side Co', 5);
  const sideMember = await join(side.company, clerk.person, 'preparer');
  const teamBase = `/api/companies/${team.company}`;
  const setStatus = (cookie, member, body, base = teamBase) => call('POST', `${base}/members/${member}`, { cookie, body: { reason: 'Access change for test', ...body } });
  const off = (cookie, member, extra) => setStatus(cookie, member, { status: 'inactive', ...extra });
  const on = (cookie, member, roles, extra) => setStatus(cookie, member, { status: 'active', roles, ...extra });
  const statusOf = async (member) => (await one(`SELECT status FROM memberships WHERE id = '${member}'`))?.status;
  const rolesOf = async (member) => data(await sql(`SELECT role FROM membership_roles WHERE membership_id = '${member}' AND status = 'active' ORDER BY role`)).map((row) => row.role).join(',');
  const trailCount = (action, company = team.company) => count('customer_audit', `company_id = '${company}' AND action = '${action}'`);
  const snapshot = async () => JSON.stringify(data(await sql(`SELECT m.id, m.status, m.row_version,
    (SELECT group_concat(role) FROM membership_roles r WHERE r.company_id = m.company_id AND r.membership_id = m.id AND r.status = 'active') AS roles,
    (SELECT count(*) FROM session_contexts c WHERE c.membership_id = m.id AND c.revoked_at IS NOT NULL) AS revoked,
    (SELECT count(*) FROM customer_audit a WHERE a.company_id = m.company_id) AS audit
    FROM memberships m WHERE m.company_id = '${team.company}' ORDER BY m.id`)));
  const opens = async (cookie, company = team.company) => (await call('GET', `/api/companies/${company}/audit`, { cookie })).status;
  const choose = (cookie, company = team.company) => call('POST', '/api/session/company', { cookie, body: { company_id: company } });

  let clerkCookie = await login(clerk.email);
  await choose(clerkCookie);
  check('the member can open the company before deactivation', await opens(clerkCookie) === 200, String(await opens(clerkCookie)));
  const untouchedBefore = await snapshot();
  const refusals = [
    await off(clerkCookie, lead.member),
    await off(clerkCookie, clerk.member),
    await off(lead.cookie, team.member),
    await off(lead.cookie, lead.member),
    await off(team.cookie, team.member),
    await off(side.cookie, clerk.member),
    await off(team.cookie, sideMember),
    await off(team.cookie, clerk.member, { reason: '  ' }),
    await setStatus(team.cookie, clerk.member, { status: 'pending' }),
    await off(team.cookie, clerk.member, { expected_version: '0' }),
  ].map(answer);
  check('who may not deactivate: preparer, self, owner, another company, no reason, stale version', refusals.join() === '403 forbidden,403 forbidden,403 forbidden,403 forbidden,403 forbidden,404 not_found,404 not_found,400 reason_required,400 invalid_change,409 conflict'
    && await snapshot() === untouchedBefore, refusals.join());

  await sql(`CREATE TRIGGER test_no_status_audit BEFORE INSERT ON customer_audit WHEN NEW.action = 'membership_deactivate' BEGIN SELECT RAISE(ABORT, 'test'); END`);
  const unrecorded = await off(lead.cookie, clerk.member);
  await sql('DROP TRIGGER test_no_status_audit');
  check('a deactivation whose audit row fails changes nothing', unrecorded.status === 500 && await snapshot() === untouchedBefore, String(unrecorded.status));

  const gone = await off(lead.cookie, clerk.member);
  const goneRow = await one(`SELECT actor_id, target, reason FROM customer_audit WHERE company_id = '${team.company}' AND action = 'membership_deactivate'`);
  check('a manager deactivates a member and it is audited', gone.status === 200 && await statusOf(clerk.member) === 'inactive'
    && goneRow?.actor_id === lead.person && goneRow.target === clerk.member && goneRow.reason === 'Access change for test', `${answer(gone)} ${JSON.stringify(goneRow)}`);
  const afterSession = (await call('GET', '/api/session', { cookie: clerkCookie })).json;
  const reswitch = await choose(clerkCookie);
  check('access ends on the next request', await opens(clerkCookie) !== 200 && afterSession?.company === null && !afterSession.companies.some((c) => c.id === team.company) && reswitch.status === 404, `${await opens(clerkCookie)} ${JSON.stringify(afterSession?.company)} ${answer(reswitch)}`);
  const elsewhere = await choose(clerkCookie, side.company);
  check('the same person keeps the other company', elsewhere.status === 200 && await opens(clerkCookie, side.company) === 200 && await statusOf(sideMember) === 'active', answer(elsewhere));
  check('the audit names the deactivated member', (await call('GET', `${teamBase}/audit`, { cookie: team.cookie })).json?.items?.find((row) => row.action === 'membership_deactivate')?.target_label === 'preparer person');
  const twice = [await off(team.cookie, clerk.member), await setStatus(team.cookie, clerk.member, { roles: ['reviewer'] })].map(answer);
  check('an inactive member cannot be deactivated again or role-edited', twice.join() === '409 conflict,403 forbidden' && await trailCount('membership_deactivate') === 1, twice.join());

  // A session made while inactive must also sign in again after the reactivation.
  clerkCookie = await login(clerk.email);
  const inactiveBefore = await snapshot();
  const noBring = [
    await on(team.cookie, clerk.member, []),
    await setStatus(team.cookie, clerk.member, { status: 'active' }),
    await on(team.cookie, clerk.member, ['owner']),
    await on(team.cookie, clerk.member, ['auditor', 'preparer']),
    await on(team.cookie, clerk.member, ['reviewer'], { reason: 'no' }),
    await on(clerkCookie, clerk.member, ['reviewer']),
    await on(side.cookie, clerk.member, ['reviewer']),
  ].map(answer);
  check('reactivation needs a permitted actor, a reason and roles without owner', noBring.join() === '400 invalid_role,400 invalid_role,403 forbidden,400 invalid_role,400 reason_required,404 not_found,404 not_found'
    && await snapshot() === inactiveBefore, noBring.join());
  const back = await on(lead.cookie, clerk.member, ['reviewer']);
  const backRow = await one(`SELECT before_json, after_json FROM customer_audit WHERE company_id = '${team.company}' AND action = 'membership_reactivate'`);
  check('a reactivated member gets exactly the chosen roles, audited', back.status === 200 && await statusOf(clerk.member) === 'active' && await rolesOf(clerk.member) === 'reviewer'
    && backRow?.before_json === '["preparer"]' && backRow.after_json === '["reviewer"]', `${answer(back)} ${JSON.stringify(backRow)}`);
  const oldSwitch = await choose(clerkCookie);
  check('a session from before the reactivation stays shut out', answer(oldSwitch) === '403 access_revoked' && await opens(clerkCookie) !== 200, `${answer(oldSwitch)} ${await opens(clerkCookie)}`);
  clerkCookie = await login(clerk.email);
  await choose(clerkCookie);
  check('a new sign-in opens the company again', await opens(clerkCookie) === 200, String(await opens(clerkCookie)));
  check('an active member cannot be reactivated', answer(await on(team.cookie, clerk.member, ['closer'])) === '409 conflict' && await rolesOf(clerk.member) === 'reviewer');
  // The revoked context of a signed-in session stays revoked through a second round (PR #25).
  await off(team.cookie, clerk.member);
  await on(team.cookie, clerk.member, ['preparer']);
  check('a revoked session stays revoked after reactivation', answer(await choose(clerkCookie)) === '403 access_revoked' && await opens(clerkCookie) !== 200);

  const unpaid = id('mem');
  const waitingPerson = id('id');
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${waitingPerson}', 'customer', '${id('wait')}@example.test', 'Waiting', 'active');
    INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${unpaid}', '${team.company}', '${waitingPerson}', 'pending')`);
  const unseated = [await on(team.cookie, unpaid, ['preparer']), await off(team.cookie, unpaid)].map(answer);
  check('a membership that never took a seat is not reactivated', unseated.join() === '403 forbidden,403 forbidden' && await statusOf(unpaid) === 'pending' && await rolesOf(unpaid) === '', unseated.join());

  // Seats. Team Co: owner, lead, clerk active.
  const extra = await seedMember(team.company, 'closer');
  await off(team.cookie, clerk.member);
  await off(team.cookie, extra.member);
  const seats = (n) => sql(`UPDATE companies SET seat_limit = ${n} WHERE id = '${team.company}'`);
  const active = () => count('memberships', `company_id = '${team.company}' AND status = 'active'`);
  check('deactivation frees the seat at once', (await view(team.company))?.seats_used === 2);
  await seats(2);
  const fullBefore = await snapshot();
  const fullAnswer = answer(await on(team.cookie, clerk.member, ['preparer']));
  check('reactivation without a free seat writes nothing', fullAnswer === '409 seats_full' && await snapshot() === fullBefore, fullAnswer);
  await seats(3);
  const reactivations = await trailCount('membership_reactivate');
  const twoBack = (await Promise.all([on(team.cookie, clerk.member, ['preparer']), on(lead.cookie, extra.member, ['closer'])])).map(answer).sort();
  check('two reactivations for the last seat: one wins', twoBack.join() === '200,409 seats_full' && await active() === 3 && await trailCount('membership_reactivate') === reactivations + 1, twoBack.join());
  for (const who of [clerk, extra]) await off(team.cookie, who.member);
  const newLink = pair();
  const newPerson = id('id');
  const newMember = id('mem');
  const newEmail = `${id('join')}@example.test`;
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${newPerson}', 'customer', '${newEmail}', 'Joiner', 'active');
    INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${newMember}', '${team.company}', '${newPerson}', 'pending');
    INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${team.company}', '${newEmail}', '${newPerson}', '${newLink.hash}', '["preparer"]', 'invitation', 'pending', '${hoursFromNow(2)}')`);
  const mixed = (await Promise.all([on(team.cookie, clerk.member, ['preparer']), acceptLink(newLink.token)])).map(answer).sort();
  check('a reactivation and an accept for the last seat: one wins', mixed.join() === '200,409 seats_full' && await active() === 3, mixed.join());
  await seats(10);

  // Restricted subscriptions, as for role edits.
  const state = (status) => sql(`UPDATE companies SET status = '${status}' WHERE id = '${team.company}'`);
  await on(team.cookie, clerk.member, ['preparer']);
  await on(team.cookie, extra.member, ['closer']);
  await off(team.cookie, extra.member);
  const restricted = [];
  for (const status of ['suspended', 'ended']) {
    await state(status);
    restricted.push(answer(await off(team.cookie, clerk.member)), answer(await on(team.cookie, extra.member, ['closer'])));
  }
  await state('past_due');
  const pastDue = (days) => sql(`INSERT INTO subscription_events (id, company_id, from_status, to_status, actor_id, reason, effective_at, recorded_at) VALUES ('${id('sub')}', '${team.company}', 'active', 'past_due', '${team.person}', 'test', '${hoursFromNow(-days * 24)}', '${hoursFromNow(0)}')`);
  await pastDue(8);
  restricted.push(answer(await off(team.cookie, clerk.member)), answer(await on(team.cookie, extra.member, ['closer'])));
  check('suspended, ended and past-due day 8 block both', restricted.every((r) => r === '403 forbidden') && await statusOf(clerk.member) === 'active' && await statusOf(extra.member) === 'inactive', restricted.join());
  await pastDue(1);
  const grace = [await off(team.cookie, clerk.member), await on(team.cookie, extra.member, ['closer'])].map(answer);
  check('the past-due grace period allows both', grace.join() === '200,200', grace.join());
  await state('active');

  // A pending transfer to a deactivated member is cancelled.
  await call('POST', '/api/step-up', { cookie: team.cookie, body: { password } });
  const handOver = (member, keep = false) => call('POST', `${teamBase}/transfer`, { cookie: team.cookie, body: { successor_membership_id: member, reason: 'Handing over', keep_outgoing: keep } });
  const startedFor = await handOver(lead.member);
  const cancelsBefore = await trailCount('ownership_transfer_cancel');
  const dropped = await off(team.cookie, lead.member);
  const lateAccept = await call('POST', `${teamBase}/transfer/accept`, { cookie: lead.cookie, body: { password } });
  const toInactive = await handOver(lead.member);
  check('deactivating the named successor cancels the transfer', startedFor.status === 200 && dropped.status === 200 && lateAccept.status !== 200 && toInactive.status === 404
    && await count('ownership_transfers', `company_id = '${team.company}' AND status = 'pending'`) === 0 && await trailCount('ownership_transfer_cancel') === cancelsBefore + 1
    && await rolesOf(team.member) === 'owner', `${answer(startedFor)} ${answer(dropped)} ${answer(lateAccept)} ${answer(toInactive)}`);

  // Keep me as a member, or not.
  await on(team.cookie, lead.member, ['manager']);
  const heirCookie2 = await login(lead.email);
  await choose(heirCookie2);
  const seenBy = async (cookie) => (await call('GET', '/api/session', { cookie })).json?.transfer;
  const takeOver = (cookie, company = team.company) => call('POST', `/api/companies/${company}/transfer/accept`, { cookie, body: { password } });
  await call('POST', '/api/step-up', { cookie: team.cookie, body: { password } });
  await handOver(lead.member, true);
  const shownKeep = [(await seenBy(team.cookie))?.keep_outgoing, (await seenBy(heirCookie2))?.keep_outgoing];
  const tookKeep = await takeOver(heirCookie2);
  const keptView = (await call('GET', '/api/session', { cookie: team.cookie })).json;
  check('both parties see the keep choice', shownKeep.join() === 'true,true', JSON.stringify(shownKeep));
  check('a kept outgoing owner stays active with no roles and no books', tookKeep.status === 200 && await statusOf(team.member) === 'active' && await rolesOf(team.member) === ''
    && keptView?.company?.id === team.company && keptView.company.roles.length === 0 && await opens(team.cookie) === 403, `${answer(tookKeep)} ${JSON.stringify(keptView?.company)}`);
  const regrant = await setStatus(heirCookie2, team.member, { roles: ['reviewer'] });
  check('the new owner gives the kept member roles', regrant.status === 200 && await opens(team.cookie) === 200, answer(regrant));
  await call('POST', '/api/step-up', { cookie: heirCookie2, body: { password } });
  await call('POST', `${teamBase}/transfer`, { cookie: heirCookie2, body: { successor_membership_id: team.member, reason: 'Handing back', keep_outgoing: false } });
  const shownLeave = (await seenBy(team.cookie))?.keep_outgoing;
  const tookBack = await takeOver(team.cookie);
  check('the default choice deactivates the outgoing owner', shownLeave === false && tookBack.status === 200 && await statusOf(lead.member) === 'inactive' && await rolesOf(team.member) === 'owner', `${shownLeave} ${answer(tookBack)}`);
  const restored = await on(team.cookie, lead.member, ['manager']);
  const restoredCookie = await login(lead.email);
  await choose(restoredCookie);
  check('the new owner can give the outgoing owner access back', restored.status === 200 && await opens(restoredCookie) === 200, answer(restored));

  // A person without a name shows their email, never a blank.
  await sql(`UPDATE identities SET name = '' WHERE id = '${lead.person}'`);
  await off(restoredCookie, extra.member);
  const namelessTrail = (await call('GET', `${teamBase}/audit`, { cookie: team.cookie })).json?.items?.find((row) => row.action === 'membership_deactivate' && row.target === extra.member);
  const namelessList = (await call('GET', '/api/session', { cookie: restoredCookie })).json?.members?.find((row) => row.membership_id === lead.member);
  check('a nameless actor shows as their email in the audit', namelessTrail?.actor_name === lead.email, JSON.stringify(namelessTrail));
  check('a nameless member shows as their email in the list', namelessList?.name === lead.email, JSON.stringify(namelessList));
  }

} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  failures.push('suite');
} finally {
  if (server) server.kill('SIGTERM');
  await database?.close();
  await rm(persist, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`${failures.length} failed`);
  process.exit(1);
}
console.log('api integration tests passed');
