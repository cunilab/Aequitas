import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { assertRolePermissionsMatch } from './check-role-permissions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(root, 'apps/api');
const persist = path.join('/tmp', `aequitas-api-test-${process.pid}`);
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

async function sql(statement) {
  const result = await wrangler([
    'd1', 'execute', 'aequitas-prod', '--local', '--json',
    '--persist-to', persist,
    '--cwd', apiDir,
    '--command', statement,
  ]);
  if (result.code !== 0) {
    const error = new Error(result.err || result.out || `sql exit ${result.code}`);
    error.sql = true;
    throw error;
  }
  return result.out;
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

async function call(method, urlPath, { cookie, body, withOrigin = true } = {}) {
  const headers = {};
  if (withOrigin) headers.Origin = origin;
  if (cookie) headers.Cookie = `__Host-session=${cookie}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${origin}${urlPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  const setCookie = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie')].filter(Boolean);
  const session = setCookie.map((line) => line.split(';')[0]).find((line) => line.startsWith('__Host-session='));
  return { status: response.status, json, cookie: session ? session.slice('__Host-session='.length) : '' };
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

let server;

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
  await rm(persist, { recursive: true, force: true });
  const pepper = randomBytes(32).toString('hex');
  await putSecret('AEQUITAS_PASSWORD_PEPPER', pepper);
  await putSecret('AEQUITAS_RESEND_API_KEY', 'local-test-key');

  const migrated = await wrangler(['d1', 'migrations', 'apply', 'aequitas-prod', '--local', '--persist-to', persist, '--cwd', apiDir]);
  if (migrated.code !== 0) throw new Error(migrated.err || migrated.out);

  server = spawn('pnpm', ['--filter', '@aequitas/web', 'exec', 'wrangler', 'dev', '--cwd', apiDir, '--port', String(port), '--ip', '127.0.0.1', '--local', '--persist-to', persist], {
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
    await sql(`INSERT INTO invitations (id, company_id, email_normalized, identity_id, token_hash, roles_json, kind, status, expires_at) VALUES ('${id('inv')}', '${seatCompany}', '${racer.email}', '${racer.person}', '${racer.link.hash}', '[]', 'invitation', 'pending', '${hoursFromNow(2)}')`);
  }
  const raced = await Promise.all(racers.map((racer) => acceptLink(racer.link.token)));
  const won = raced.filter((item) => item.status === 200).length;
  const lost = raced.filter((item) => item.status === 409).length;
  check('exactly one last-seat accept succeeds', won === 1 && lost === 1, raced.map((item) => item.status).join(','));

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
  console.log('skipped manager draft post: the API has no journal posting route');

  const preparer = id('mem');
  const preparerPerson = id('id');
  await sql(`INSERT INTO identities (id, kind, email_normalized, name, status) VALUES ('${preparerPerson}', 'customer', '${id('prep')}@example.test', 'Preparer', 'active')`);
  await sql(`INSERT INTO memberships (id, company_id, identity_id, status) VALUES ('${preparer}', '${ownerA.company}', '${preparerPerson}', 'active')`);
  await sql(`INSERT INTO membership_roles (company_id, membership_id, role, status) VALUES ('${ownerA.company}', '${preparer}', 'preparer', 'active')`);
  const openWrite = await call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, {
    cookie: ownerA.cookie,
    body: { assign: 'reviewer' },
  });
  await sql(`UPDATE companies SET status = 'suspended' WHERE id = '${ownerA.company}'`);
  const blockedWrite = await call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, {
    cookie: ownerA.cookie,
    body: { assign: 'closer' },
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
  const pastGrace = await call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, { cookie: ownerA.cookie, body: { assign: 'closer' } });
  await sql(`INSERT INTO subscription_events (id, company_id, from_status, to_status, actor_id, reason, effective_at, recorded_at) VALUES ('${id('sub')}', '${ownerA.company}', 'past_due', 'past_due', '${ownerA.person}', 'day 1', '${hoursFromNow(-1)}', '${hoursFromNow(0)}')`);
  const duringGrace = await call('POST', `/api/companies/${ownerA.company}/members/${preparer}`, { cookie: ownerA.cookie, body: { assign: 'closer' } });
  check('past-due day 8 blocks a role write', pastGrace.status === 403, String(pastGrace.status));
  check('past-due day 1 still allows a role write', duringGrace.status === 200, String(duringGrace.status));

  const beforeEnd = await call('GET', `/api/companies/${ownerB.company}/sessions`, { cookie: ownerB.cookie });
  const endedContext = beforeEnd.json?.sessions?.[0]?.id;
  await sql(`UPDATE companies SET status = 'ended' WHERE id = '${ownerB.company}'`);
  const endedSessions = await call('GET', `/api/companies/${ownerB.company}/sessions`, { cookie: ownerB.cookie });
  const endedRevoke = await call('POST', `/api/companies/${ownerB.company}/sessions/${endedContext}/revoke`, { cookie: second });
  check('ended company cannot list sessions', endedSessions.status === 404, String(endedSessions.status));
  check('operator cannot revoke a session after the company ends', Boolean(endedContext) && endedRevoke.status === 404, `${endedRevoke.status} ${JSON.stringify(endedRevoke.json)}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  failures.push('suite');
} finally {
  if (server) server.kill('SIGTERM');
  await rm(persist, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`${failures.length} failed`);
  process.exit(1);
}
console.log('api integration tests passed');
