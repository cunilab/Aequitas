import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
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

function data(output) {
  return rows(output).filter((row) => !('results' in row));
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
  check('ledger settings start with solo off', settings0.status === 200 && settings0.json?.item?.solo_override === false && settings0.json?.item?.row_version === 1, JSON.stringify(settings0.json));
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
    call('POST', `${A}/accounts/${accountB.id}`, { cookie: LA.cookie, body: { code: '1-8000', name: 'Dibajak', expected_version: 1 } }),
    call('POST', `${A}/accounts/${accountB.id}/archive`, { cookie: LA.cookie, body: { expected_version: 1, reason: 'uji' } }),
    call('GET', `${A}/contacts/${contactB.id}`, { cookie: LA.cookie }),
    call('POST', `${A}/contacts/${contactB.id}`, { cookie: LA.cookie, body: { name: 'Dibajak', kind: 'other', expected_version: 1 } }),
    call('GET', `${A}/contacts/${contactB.id}/history`, { cookie: LA.cookie }),
    call('GET', `${A}/accounts/does-not-exist`, { cookie: LA.cookie }),
    call('POST', `${A}/accounts`, { cookie: LA.cookie, body: { code: '1-8100', name: 'Anak asing', kind: 'asset', parent_id: accountB.id } }),
    call('GET', `${B}/accounts`, { cookie: second }),
  ]);
  check('foreign and missing ids all answer the same 404', foreign.every((r) => r.status === 404 && r.json?.error === 'not_found'), foreign.map((r) => r.status).join(','));
  const bodyCompany = await call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: 'X', kind: 'other', company_id: LB.company } });
  check('a company id in the body is rejected', bodyCompany.status === 400, `${bodyCompany.status} ${JSON.stringify(bodyCompany.json)}`);
  const stillB = await call('GET', `${B}/accounts/${accountB.id}`, { cookie: LB.cookie });
  check('foreign attempts changed nothing', stillB.json?.item?.name === 'Hanya B' && stillB.json?.item?.row_version === 1 && stillB.json?.item?.status === 'active', JSON.stringify(stillB.json));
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
  const classBody = await call('POST', `${A}/accounts/${parent?.id}`, { cookie: LA.cookie, body: { code: '1-2000', name: 'x', kind: 'liability', expected_version: 1 } });
  check('invalid account input is 400', badCode.status === 400 && badKind.status === 400 && classBody.status === 400, `${badCode.status} ${badKind.status} ${classBody.status}`);
  const writers = await Promise.all([1, 2].map((n) => call('POST', `${A}/accounts/${parent?.id}`, { cookie: LA.cookie, body: { code: '1-2000', name: `Aset tetap ${n}`, expected_version: 1, reason: 'balapan' } })));
  const outcome = writers.map((r) => r.status).sort().join(',');
  check('two writers on one version: one 200, one 409', outcome === '200,409', outcome);
  const stale = await call('POST', `${A}/accounts/${parent?.id}`, { cookie: LA.cookie, body: { code: '1-2000', name: 'Basi', expected_version: 1 } });
  check('stale version is 409 conflict', stale.status === 409 && stale.json?.error === 'conflict', JSON.stringify(stale.json));
  const archived = await call('POST', `${A}/accounts/${parent?.id}/archive`, { cookie: LA.cookie, body: { expected_version: 2, reason: 'tidak dipakai' } });
  const noReason = await call('POST', `${A}/accounts/${parent?.id}/archive`, { cookie: LA.cookie, body: { expected_version: 3, reason: '  ' } });
  const archivedAgain = await call('POST', `${A}/accounts/${parent?.id}/archive`, { cookie: LA.cookie, body: { expected_version: 3, reason: 'lagi' } });
  const reactivated = await call('POST', `${A}/accounts/${parent?.id}/reactivate`, { cookie: LA.cookie, body: { expected_version: 3, reason: 'dipakai lagi' } });
  check('archive then reactivate with reasons', archived.status === 200 && archived.json?.item?.status === 'archived' && noReason.status === 400 && archivedAgain.status === 409 && reactivated.json?.item?.status === 'active' && reactivated.json?.item?.row_version === 4, JSON.stringify([archived.status, noReason.status, archivedAgain.status, reactivated.json]));
  const archivedParentChild = await call('POST', `${A}/accounts/${parent?.id}/archive`, { cookie: LA.cookie, body: { expected_version: 4, reason: 'tutup' } });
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
  check('history pages with before', paged.json?.items?.length === 2 && paged.json?.next_before === 4 && pagedNext.json?.items?.[0]?.version === 3, JSON.stringify([paged.json?.next_before, pagedNext.json?.items?.[0]?.version]));

  // Contacts
  const contact = (await call('POST', `${A}/contacts`, { cookie: staff.preparer.cookie, body: { name: 'PT Maju Jaya', kind: 'both', address: 'Jl. Mawar 1', email: 'kas@maju.co.id' } })).json?.item;
  const badEmail = await call('POST', `${A}/contacts`, { cookie: LA.cookie, body: { name: 'Salah', kind: 'other', email: 'bukan-email' } });
  const edited = await call('POST', `${A}/contacts/${contact?.id}`, { cookie: staff.manager.cookie, body: { name: 'PT Maju Jaya Abadi', kind: 'customer', address: 'Jl. Mawar 2', email: '', expected_version: 1 } });
  const reviewerEdit = await call('POST', `${A}/contacts/${contact?.id}`, { cookie: staff.reviewer.cookie, body: { name: 'x', kind: 'other', expected_version: 2 } });
  const staleEdit = await call('POST', `${A}/contacts/${contact?.id}`, { cookie: LA.cookie, body: { name: 'Basi', kind: 'other', expected_version: 1 } });
  const contactArchive = await call('POST', `${A}/contacts/${contact?.id}/archive`, { cookie: staff.preparer.cookie, body: { expected_version: 2, reason: 'dobel' } });
  const closerArchive = await call('POST', `${A}/contacts/${contact?.id}/reactivate`, { cookie: staff.closer.cookie, body: { expected_version: 3, reason: 'uji' } });
  check('contact edit and archive keep versions', badEmail.status === 400 && edited.json?.item?.row_version === 2 && edited.json.item.address === 'Jl. Mawar 2' && reviewerEdit.status === 403 && staleEdit.status === 409 && contactArchive.json?.item?.status === 'archived' && closerArchive.status === 403, JSON.stringify([badEmail.status, edited.json, reviewerEdit.status, staleEdit.status, contactArchive.json, closerArchive.status]));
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
  const lockNoReason = await call('POST', `${A}/periods/2031-02/lock`, { cookie: staff.closer.cookie, body: { expected_version: 1, reason: '' } });
  const locked = await call('POST', `${A}/periods/2031-02/lock`, { cookie: staff.closer.cookie, body: { expected_version: 1, reason: 'Tutup Februari' } });
  const lockedAgain = await call('POST', `${A}/periods/2031-02/lock`, { cookie: staff.closer.cookie, body: { expected_version: 2, reason: 'lagi' } });
  const reviewerLock = await call('POST', `${A}/periods/2031-03/lock`, { cookie: staff.reviewer.cookie, body: { expected_version: 1, reason: 'x' } });
  const missingPeriod = await call('POST', `${A}/periods/2031-04/lock`, { cookie: staff.closer.cookie, body: { expected_version: 1, reason: 'x' } });
  const foreignPeriod = await call('POST', `${B}/periods/2031-02/lock`, { cookie: staff.closer.cookie, body: { expected_version: 1, reason: 'x' } });
  check('lock needs a reason, a period and the right role', lockNoReason.status === 400 && lockNoReason.json?.error === 'reason_required' && locked.status === 200 && locked.json?.item?.status === 'locked' && lockedAgain.status === 409 && reviewerLock.status === 403 && missingPeriod.status === 404 && foreignPeriod.status === 404, JSON.stringify([lockNoReason.status, locked.status, lockedAgain.status, reviewerLock.status, missingPeriod.status, foreignPeriod.status]));
  const reopenNoReason = await call('POST', `${A}/periods/2031-02/reopen`, { cookie: staff.closer.cookie, body: { expected_version: 2 } });
  const reopened = await call('POST', `${A}/periods/2031-02/reopen`, { cookie: staff.closer.cookie, body: { expected_version: 2, reason: 'Koreksi faktur' } });
  const relocked = await call('POST', `${A}/periods/2031-02/lock`, { cookie: staff.manager.cookie, body: { expected_version: 3, reason: 'Selesai koreksi' } });
  check('reopen needs a reason and relock works', reopenNoReason.status === 400 && reopened.json?.item?.status === 'open' && reopened.json.item.row_version === 3 && relocked.json?.item?.status === 'locked', JSON.stringify([reopenNoReason.status, reopened.json, relocked.json]));
  const closerAgain = await login(staff.closer.email);
  const afterLogin = await call('GET', `${A}/periods`, { cookie: closerAgain });
  const persisted = (afterLogin.json?.items ?? []).find((row) => row.id === '2031-02');
  check('locked period survives a new session', persisted?.status === 'locked' && persisted.row_version === 4, JSON.stringify(persisted));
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
  const soloStale = await call('POST', `${A}/ledger-settings`, { cookie: LA.cookie, body: { solo_override: !soloNow.solo_override, expected_version: soloNow.row_version - 1, reason: 'basi' } });
  const soloSame = await call('POST', `${A}/ledger-settings`, { cookie: LA.cookie, body: { solo_override: soloNow.solo_override, expected_version: soloNow.row_version, reason: 'sama' } });
  const soloFlip = await call('POST', `${A}/ledger-settings`, { cookie: LA.cookie, body: { solo_override: !soloNow.solo_override, expected_version: soloNow.row_version, reason: 'Usaha dijalankan satu orang' } });
  check('solo override needs a reason, a fresh version and a real change', soloNoReason.status === 400 && soloStale.status === 409 && soloSame.status === 409 && soloFlip.status === 200 && soloFlip.json?.item?.solo_override === !soloNow.solo_override, JSON.stringify([soloNoReason.status, soloStale.status, soloSame.status, soloFlip.json]));
  const soloHistory = await call('GET', `${A}/ledger-settings/history`, { cookie: staff.auditor.cookie });
  check('settings history records on and off with reasons', soloHistory.status === 200 && soloHistory.json.items[0].reason === 'Usaha dijalankan satu orang' && soloHistory.json.items.some((row) => row.action === 'seed'), JSON.stringify(soloHistory.json?.items?.map((r) => [r.action, r.reason])));
  const bSettings = await call('GET', `${B}/ledger-settings`, { cookie: LB.cookie });
  check('settings are per company', bSettings.json?.item?.solo_override === false && bSettings.json.item.row_version === 1, JSON.stringify(bSettings.json));

  // Role removed after login: the write batch itself refuses
  await sql(`UPDATE membership_roles SET status = 'inactive' WHERE company_id = '${LA.company}' AND membership_id = '${staff.manager.member}'`);
  const removed = await call('POST', `${A}/contacts`, { cookie: staff.manager.cookie, body: { name: 'Tanpa peran', kind: 'other' } });
  check('a removed role cannot write', removed.status === 403, String(removed.status));
  await sql(`UPDATE membership_roles SET status = 'active' WHERE company_id = '${LA.company}' AND membership_id = '${staff.manager.member}'`);

  // Multiline addresses, paged lists beyond one page, and server-side contact search
  const multiline = await call('POST', `${A}/contacts`, { cookie: staff.preparer.cookie, body: { name: 'Alamat Banyak Baris', kind: 'other', address: 'Jl. Mawar 1\r\nJakarta' } });
  const multilineEdit = await call('POST', `${A}/contacts/${multiline.json?.item?.id}`, { cookie: staff.preparer.cookie, body: { name: 'Alamat Banyak Baris', kind: 'other', address: 'Baris satu\nBaris dua\nBaris tiga', expected_version: 1 } });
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
  const backfillFile = path.join(persist, 'backfill.sql');
  await writeFile(backfillFile, backfill);
  for (let pass = 0; pass < 2; pass += 1) {
    const rerun = await wrangler(['d1', 'execute', 'aequitas-prod', '--local', '--persist-to', persist, '--cwd', apiDir, '--file', backfillFile]);
    if (rerun.code !== 0) throw new Error(`backfill rerun failed: ${rerun.err || rerun.out}`);
  }
  const afterSeed = data(await sql(`SELECT (SELECT count(*) FROM accounts WHERE company_id = '${LA.company}') AS a, (SELECT count(*) FROM account_versions WHERE company_id = '${LA.company}') AS v, (SELECT name_id FROM accounts WHERE company_id = '${LA.company}' AND id = '${parent?.id}') AS n`));
  const starters = data(await sql(`SELECT count(*) AS n FROM accounts WHERE company_id = '${LB.company}' AND id IN ('cash','bank','accounts-receivable','accounts-payable','paid-in-capital','retained-earnings','revenue','operating-expense','bank-fees')`));
  check('repeat seeding is idempotent and keeps user records', JSON.stringify(beforeSeed) === JSON.stringify(afterSeed) && starters[0]?.n === 9, JSON.stringify([beforeSeed, afterSeed, starters]));
  const stillNine = await call('GET', `${B}/accounts?limit=100`, { cookie: LB.cookie });
  check('company B chart unchanged after reseed', stillNine.json?.items?.length === 11, String(stillNine.json?.items?.length));
  }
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
