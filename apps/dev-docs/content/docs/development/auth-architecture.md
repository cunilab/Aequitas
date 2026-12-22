---
title: Access architecture
description: Approved access control, sessions, and the private docs split.
---

# Architecture proposal: access control and the docs split

Status: approved architecture, recorded 2026-12-09. The decisions below are the design. The decision-register rows named at the end of this page were updated the same day.

The register IDs are the ones in `decision-register.md`. MFA is D-32. One device session is D-33. D-31 is retention and privacy, and it is still an open launch decision. This design does not renumber them.

## Summary

Aequitas does not have logins yet. The Rust API answers `/health` and `/api/health` and returns 404 for everything else (`apps/api/src/lib.rs:13-18`). Its Wrangler file has no D1 database (`apps/api/wrangler.jsonc:1-11`). The `accounts` modules in `crates/core`, `crates/store`, and `apps/api` are the chart of accounts, not people. The Next.js app signs nobody in. It switches a demo role in the browser (`apps/web/src/components/demo-context.tsx:56-68`).

The product rules are already written. Only the platform owner creates a company or a login (D-25). Each company has one business owner, the role `owner` (Pemilik bisnis), who is the only person who can ask for more logins, allow support, transfer ownership, or download a full export. D-26 now reads "Business owner is a distinct role." It is not a manager with a flag. The customer role that used to be Admin is `manager`, shown as Manajer. A paid company starts Active. Past due is a 7-day warning with normal work. Suspended and Ended block writes and posting and close most account changes (D-27). Support is a short, read-only, owner-approved view with masked tax IDs and bank numbers (D-28). Records are archived or reversed, not deleted (D-29). Operator actions that affect a customer are copied into that customer's audit trail (D-30). One login has one device session. A new sign-in replaces it. An owner sees and revokes only their own company's slice of that session (D-33). Each active login, including an Auditor, uses one seat (D-34).

Build that as our own auth in Rust, on the existing Worker, with plain SQL in D1 (D-05). No Better Auth. D-22 recommended Better Auth on 2026-12-04, before these rules existed. Better Auth is a TypeScript library. The rules we would still have to write ourselves are the operator-only invite, the single session, the separate operator, and the support context. This is the real design, not a placeholder to replace later. The only piece that changes on Workers Paid is the password algorithm, and that change is a rehash on the next successful login, not a second login system.

Stay on Workers Free until there are paying customers. Everything in this proposal has to work on Free. The move to Workers Paid is a later, separate step. It is not a prerequisite for building auth.

**Passwords, on Free.** PBKDF2-HMAC-SHA256 at 100,000 iterations, through WebCrypto (`crypto.subtle`), then an HMAC-SHA256 pepper. The pepper key is 32 bytes. It lives in Cloudflare Secrets Store, not in D1 and not in a per-Worker secret. Compare the tag in constant time. Store `algorithm` and `params_version` on each credential so a later hash can still check the old one. A password is 12 to 128 characters, any letters, with no required symbol mix.

100,000 iterations is below OWASP's PBKDF2-HMAC-SHA256 floor of 600,000. Say that in the register and in the PR. This release has no second sign-in step. Nothing else protects a guessed or stolen password except these:

- The pepper. It only stops offline guessing from a copy of the database. It does not make an online guess slower.
- The D1 failure counter, and a rate limit if the zone plan includes one.
- The 12-character minimum.
- One device session, replaced on the next sign-in, with a sign-in notice.
- The audit trail.

That is a known risk. D-32 today requires a second step for the operator, the owner, and every Admin. The customer role in that sentence is now `manager` (Manajer), and the register has to be changed to "MFA deferred" before implementation. There is still no second step for anyone. Production Workers refuse a higher iteration count. The exact error, measured on this account on 2026-12-08, is `Pbkdf2 failed: iteration counts above 100000 are not supported (requested 600000).` Do not go below 100,000. A lower count is a weaker hash, and 100,000 is already the strongest PBKDF2 this platform will run.

**After the move to Paid.** On the user's next successful login, check the stored PBKDF2 tag, then store a new credential as argon2id with `m=19456` (19 MiB), `t=2`, `p=1`, and retire the old row. Do not run argon2id on Free. A tight burst of that hash on this account returned error 1102.

**Sign-in.** Password only. No authenticator app, no email code, and no recovery codes. A correct password issues the session cookie. There is no second step for any role. A second factor can be added later without a new login system: the credential row already stores `algorithm` and `params_version`, and the session status can gain `pending_second_factor` at that point. This release does not add that status or a factor table.

**Recovery.** A forgotten password uses an email link through Resend. If that is not enough, an operator sends a setup link after an identity check outside the app. The setup link does not change who owns the company. There are no recovery codes.

**Sessions.** 2 hours idle, 12 hours absolute, 10 minutes of step-up.

**Invitations.** The link is valid for 4 hours, single use. A replacement link invalidates the previous one.

**Email.** Resend, now, through its HTTPS API from the Worker. The API key lives in Cloudflare Secrets Store. Resend is a subprocessor. Record that on D-31. Cloudflare Email Sending can be reconsidered after the move to Paid. It is not available for real recipients on Free.

**Access.** RBAC with named permissions in code, plus attribute checks: company, the `owner` role, creator, period lock, subscription, and support grant. There is no owner flag. Customer roles are `owner`, `manager`, `preparer`, `reviewer`, `closer`, and `auditor`. The UI label for `manager` is Manajer. The only platform role is `platform_owner`. No custom roles yet, and no customer-support role. Call sites check permission names, not role names. A reviewer does not draft. A manager has every bookkeeping permission and still cannot post a draft they created unless the D-18 override is on, in which case the post is marked. The same maker-checker applies to the owner, who already has the manager's permissions. Stacking `preparer` or `reviewer` on the owner is not allowed.

**Encryption.** Application AES-256-GCM envelope for bank account numbers only. There is no authenticator secret to encrypt. Hash-only storage for passwords and tokens. Everything else is plaintext plus masking. The field list lives on a page in `apps/dev-docs` and is updated in the same PR as any schema change.

**Database.** One shared D1. Read replicas off. The product is Indonesia-only, and there is no second region in this design. No extra post-quantum code.

**Docs.** `apps/dev-docs` is private behind Cloudflare Access. The Access group is named `aequitas team` and contains only the owner for now. This proposal does not write the owner's email address. `deployment/` moves into dev-docs. `release.yml` does not deploy dev-docs.

## What this proposal refuses to add

No self-signup, no customer-created company, no SSO, no authenticator app, no email sign-in code, no recovery codes, no passkeys in the first release, no device registry, no hash chain, no second session store in KV, no ORM, no Better Auth, no custom role editor, no impersonation, and no operator button that recovers ownership when the owner is gone. D-26 says that recovery is unsupported. KV stays banned for sessions, matching the warning already written in `architecture.md:126`. Durable Objects are not part of login. D1's single writer is enough for the seat check and the session swap. No ML-KEM or ML-DSA crate. No argon2id call on the Free Worker.

## Part A. Access

### What the code does today

| Piece | What is there | What it means |
| --- | --- | --- |
| API routes | `apps/api/src/lib.rs:13-18` | Health check only. |
| API config | `apps/api/wrangler.jsonc:1-11` | No D1 binding, no secrets, no CPU limit. |
| Domain crates | `crates/core/src/accounts/README.md`, `crates/store/src/accounts/README.md` | Chart of accounts. Empty modules. |
| Store migrations | `crates/store/migrations/` | Empty directory. |
| Web gate | `apps/web/worker.mjs:6-13` | `/api` goes to the Rust Worker. `/docs` goes to the docs Worker. Everything else is the Next.js app. |
| Demo roles | `apps/web/src/lib/demo-data.ts:5` | `preparer`, `reviewer`, `closer`, `admin`, `auditor`. The web PR renames the `admin` RoleId to `manager` and the Indonesian label to Manajer. |
| Demo permission | `apps/web/src/components/demo-context.tsx:48-54` | A browser allow-list. The gap note says this is demo-only (`prototype-gaps.md:14`). |

PR 1, recorded with this page on 2026-12-09, adds the D1 binding named `DB` and keeps `crates/store/migrations` in git. It does not add a schema file, a secrets binding, or `limits.cpu_ms`.

D-04 says the old architecture document is a proposal until a register row adopts it (`decision-register.md:13`). This proposal uses it only where it matches a later decision or a current Cloudflare limit. D-05 has already picked D1 and plain SQL through the workers-rs binding, with no ORM (`decision-register.md:14`).

The access rules to implement are `accounts-access-history.md` and `platform-administration.md`. The phase order is `phase-matrix.md:84-99`: provisioning, the request queue, subscription states, versioning, no-delete, full export, MFA, the single session, and seats are phase 1. Support access to the books is phase 2. MFA is listed there and in D-32. This proposal defers it. The register edit is required so phase 1 does not build a second factor.

### 1. Identity

**Operator.** A person is one row, with `kind` of `operator` or `customer`. The same email cannot be both. An operator has no company membership. A customer has no `/admin` route. The only platform role is `platform_owner`, on `operator_roles`, and it holds every operator permission. That person is the user. There is no customer-support role. A later CS role would be another named permission set in the same table, and this release does not add it. The platform owner creates every company and every first login (D-25, `accounts-access-history.md:10`). Public registration stays absent: `/register` is already specified to 404.

**First login.** Creating a paid company also creates the pending owner membership and one invitation. The email contains a single-use link to the page `/invitation`. The page sends the token to the API in the request body, not as a long-lived server log line. A new person sets a password on that page. That password is the only sign-in step. A person who already has a login must sign in as that identity and then accept the membership. Matching the email string is not enough (`accounts-access-history.md:12`). Issuing a replacement link marks the previous token unusable. Delivery and acceptance are separate statuses (`platform-administration.md:12`).

**Later logins.** The owner submits **Minta akun baru** at `/settings/users` with a work email, roles, and a purpose. One pending request per company and normalized email. Only an operator opens `/admin/requests`. The operator fulfills it by issuing that company's invitation, or declines it with a reason (`platform-administration.md:14-18`).

**Passwords.** The person chooses the password. The operator never sees it and never types it (`platform-administration.md:58`). Minimum 12 characters, maximum 128, any letters including Indonesian, no required mix of symbols. Store only the hash. Replacing a password inserts a new credential row and retires the old one. Credential rows are not deleted, and they are not copied into record snapshots (`accounts-access-history.md:68`).

**How the hash is built.**

1. PBKDF2-HMAC-SHA256, 100,000 iterations, 16-byte salt from `crypto.getRandomValues`, 32-byte output, through `crypto.subtle`. Do not implement PBKDF2 in Wasm.
2. HMAC-SHA256 of that output under the pepper. The pepper is a 32-byte key, stored as 64 hex characters in the Secrets Store secret `AEQUITAS_PASSWORD_PEPPER`.
3. Constant-time compare of the tag.
4. The credential row stores `algorithm` (`pbkdf2-sha256` now, `argon2id` after the Paid rehash) and `params_version` (iterations, pepper version, and later the argon2 memory and time settings).

The salt can sit in the same row. It is not secret. The pepper version is part of `params_version`, so a rotation can keep the previous pepper until each row has been checked and rewritten. Do not rotate the pepper without that version. A rotation with no version makes every login fail.

**What 100,000 is, plainly.** OWASP's current floor for PBKDF2-HMAC-SHA256 is 600,000 iterations, and the sheet treats PBKDF2 as the choice when FIPS-140 requires it, not as the first choice ([Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)). 100,000 is one sixth of that floor. It is the highest count production Workers will accept. There is no authenticator code in this release to stand in for the missing iterations. The pepper, the failure counter, the 12-character minimum, the single session, and the audit trail are the whole control set. They are not a claim that the password hash meets the sheet.

**Paid rehash, later.** After the API Worker is on Workers Paid, a successful login that still has `algorithm = pbkdf2-sha256` writes a new active credential: argon2id, `m=19456`, `t=2`, `p=1`, salt from `crypto.getRandomValues`, 32-byte tag, constant-time compare, new `params_version`. The old row becomes `retired`. Do not add this call while the Worker is on Free.

### Live measurement on this account

Measured 2026-12-08 on the Workers Free account that owns the Aequitas Workers. The throwaway Worker was `aequitas-auth-bench-tmp`, `workers_dev` on, no route, no custom domain, one secret (`PEPPER`, 32 bytes). It has been deleted. `wrangler deployments list` and the script settings API both return error 10007, "This Worker does not exist on your account." The workers.dev host then returned error 1042.

CPU source: `wrangler tail --format json` (wrangler 4.153.0). Each event has `cpuTime` and `outcome`. Workers Logs was not the source. `performance.now()` inside the Worker returned `0.000` on every successful response, so the JSON body's wall clock is not the meter.

Each figure is 20 calls, about one second apart. "Success" here means HTTP 200 and tail `outcome` `ok`. Nothing in this spaced sample was `exceededCpu`, and no body contained 1102.

| Route | HTTP | Tail outcome | CPU min | CPU median | CPU max | What it means |
| --- | --- | --- | --- | --- | --- | --- |
| `/pbkdf2-100k` | 20/20 were 200 | 20/20 `ok` | 19 ms | 22 ms | 51 ms | The KDF alone. Every sample was over 10 ms. |
| `/login-sim` | 20/20 were 200 | 20/20 `ok` | 18 ms | 22 ms | 46 ms | PBKDF2 at 100k, plus the pepper HMAC, a constant-time compare, one SHA-256 of a 32-byte token, and one TOTP HMAC-SHA1 check against the RFC 6238 vector. The extra steps did not move the median. The TOTP check was only in this bench. The product login does not do it. |
| `/argon2-19m` | 20/20 were 200 | 20/20 `ok` | 45 ms | 50.5 ms | 106 ms | argon2id `m=19456`, `t=2`, `p=1`, one hash. The spaced calls were not killed. |
| `/pbkdf2-600k` | 20/20 were 500 | 20/20 `ok` | 0 ms | 0 ms | 3 ms | Refused before the loop. Exact error: `Pbkdf2 failed: iteration counts above 100000 are not supported (requested 600000).` |

A deploy of this same Worker with `limits.cpu_ms` of 30000 was rejected: `CPU limits are not supported for the Free plan` (error 100328). That confirms the account is Free. The spaced run used the Free default.

An extra tight burst, not part of the 20, was run before the Worker was deleted. Fifteen back-to-back `/login-sim` calls all returned HTTP 200. Fifteen back-to-back `/argon2-19m` calls returned HTTP 200 seven times and then HTTP 503 with the body `error code: 1102` for the remaining eight. Those 1102 responses were not in the tail file. The tail process had stopped flushing. The HTTP body is the evidence for that burst.

The limits page, `dateModified` 2026-11-25, still says Free CPU is 10 ms, and that an isolate may allow an infrequent overrun and will terminate execution once the Worker hits the limit consistently ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)). The same page says heavier auth work is typically 10–20 ms. This login sample sits on that line and past it: median 22 ms, max 46 ms.

**Does `/login-sim` fit reliably on Free?** It does not fit inside the published 10 ms. Headroom against that cap is negative. The median is 12 ms over, and the max is 36 ms over. Every one of the 20 was over the cap, and all 20 still returned 200, as did 15 back-to-back calls. That is the grace the limits page describes. It is not a promise. Argon2 at about 50 ms was enough for a tight burst to draw 1102. A real login also does a little more CPU than this crypto (JSON, the session row bindings). D1 wait does not count as CPU. The crypto is already the whole overrun.

Do not lower the iteration count to chase 10 ms. Anything under 100,000 is a weaker password hash than the one this proposal already has to disclose as below OWASP. Production will not run 600,000, so there is no PBKDF2 setting that is both allowed and inside 10 ms with margin.

The honest options are:

1. Ship this hash on Free. 100,000 iterations and the pepper, with no second factor. Accept that every password check is over the published CPU cap. This sample did not see 1102 on that route. Watch for 1102 after launch. This is the option that matches "stay on Free until there are paying customers."
2. When there are paying customers, move the API Worker to Paid as its own step, set `limits.cpu_ms` to 30000, and rehash to argon2id at the next successful login. Do not do that step now.
3. There is no Free option that gets a stronger hash under 10 ms. A second Free Worker, a browser-side hash used as the only hash, or a split of one hash across requests does not raise the cap. Those were already rejected in `auth-research.md`.

### 2. Sessions

D-33 and `accounts-access-history.md:127-133` are the whole session model.

One active device session per identity, operator and customer, including Auditors. Company memberships and support grants hang off that session as contexts. Signing in creates a new session and marks the previous one `replaced`, with every context on it. The old browser's next request gets **Akun Anda masuk di perangkat lain**. There is no device list and no limit on how often someone may switch devices.

Losing one company, or an owner pressing **Cabut sesi**, revokes that company context only. Other companies on the same session stay. A revoked context stays revoked for that session: switching company never restores it (`403 access_revoked`), and only a new sign-in brings the company back. `/profile` shows the signed-in person their own session and recent sign-ins. An owner, on `/settings/users`, sees the device, approximate place, and start time only for contexts in their company. They never see another company's activity. A customer sign-in notice goes to the user and to the owner of the company being entered, when that context is opened. An operator sign-in notice goes to the operator alert contact, never to a customer. Replacing the operator's device session ends any support context bound to it.

**Token.** Opaque 256-bit random value. Cookie name `__Host-session`. Flags: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no `Domain`. The `__Host-` prefix makes the browser reject a cookie that sets a domain or drops `Secure`. The public site is one host, `aequitas.andresholivin.tech`, and `/api` is the same host through `worker.mjs`, so the cookie is sent to the API. Store `SHA-256(token)` only. A database copy cannot be replayed as a cookie. A 256-bit value does not need an extra pepper.

Do not use a JWT. Revocation has to win on the next request (D-33). A signed token would need the same database lookup to check that it was replaced, which removes the reason to use a JWT.

**Timeouts.** Idle 2 hours since the last request. Absolute 12 hours from sign-in. Step-up 10 minutes, and the step-up covers one action. Every route that reads the session applies both limits, operator routes and invitation accept included. Switching company and accepting a transfer also require an `active` session. The open-session lists show only sessions inside both limits. Update `last_seen_at` at most once a minute so ordinary reads do not write every time. When either clock expires, mark the session `expired` and require a new password sign-in. A new sign-in still replaces any session that was still active.

**Rotation.** The token changes when a new device session is created. It does not rotate on every request. Changing roles or deactivating a membership revokes the affected company context (D-33). It does not, by itself, mint a new token for other companies on that session.

**CSRF.** `SameSite=Lax` withholds the cookie on cross-site POSTs from modern browsers. Mutations also require an `Origin` equal to that environment's `PUBLIC_ORIGIN`, so production refuses the staging origin although both share a registrable domain. A local run, whose `PUBLIC_ORIGIN` is a `localhost` or `127.0.0.1` address, takes the local origins on ports 3000 and 8787. A mutation with no `Origin`, or a Worker with no `PUBLIC_ORIGIN`, is rejected. State-changing routes are POST only. That is the CSRF control. A second CSRF token is extra machinery for a site that does not embed its forms on other origins.

### 3. Authorization

**Permissions, not role names, at the call site.** Customer roles are `owner`, `manager`, `preparer`, `reviewer`, `closer`, and `auditor`. D-12's role list is updated to that set. `admin` is not a customer role. The UI label for `manager` is Manajer. The only platform role is `platform_owner` on an identity with `kind = operator`. Effective rights are the union of compatible roles on the active membership of the active company only (D-12, `decision-register.md:21`). An auditor cannot be combined with any other role, and is read-only. The `owner` role already includes every `manager` permission, so the membership does not also carry `manager`, `preparer`, `reviewer`, or `closer`. Stacking those on the owner is not allowed. It adds nothing, and `owner` stays incompatible with `auditor`. There is no custom-role editor and no customer-support role. There is no owner flag.

Each check in `crates/core` asks for a permission name (`draft.create`, `draft.discard_own`, `journal.post`, `period.lock`, `period.reopen`, `vat.settle`, `books.read`, `report.export`, `chart.manage`, `company.settings`, `membership.manage`, `login.request`, `support.grant`, `ownership.transfer`, `export.full`, `session.revoke_company`). The role-to-permission table lives in one place in code. A later custom role would be another bundle of those same names. A handler that asks "is this person a manager?" is the wrong shape.

A reviewer does not draft. A person who is not a manager and must both draft and post holds `preparer` and `reviewer`, and still cannot post their own draft unless the D-18 override is on, in which case the post is marked. A manager already has both permissions, and the same creator check applies. The demo allow-list lets a reviewer draft (`demo-context.tsx:48-50`). The gap note does not agree with itself (`prototype-gaps.md:16`). The spec wins (`accounts-access-history.md:19`). The demo's `admin` RoleId is renamed in the web PR.

| Action | Permission | Who holds it | Extra gate |
| --- | --- | --- | --- |
| Create or edit a draft | `draft.create` | Preparer, manager, owner | Subscription allows writes. Lock does not block drafts (D-13). |
| Discard their own unposted draft | `draft.discard_own` | The creator, if they hold preparer, manager, or owner | Same write gate. |
| Post a draft | `journal.post` | Reviewer, manager, or owner, and not the creator | Open period. D-18 self-approval is off unless a manager or the owner has turned it on, and then the post is marked. Maker-checker applies to manager and owner. |
| Lock a month | `period.lock` | Closer, manager, owner | Open-period rules stay in the ledger work. |
| Reopen a month | `period.reopen` | Closer, manager, owner | Same. |
| Post the system VAT settlement | `vat.settle` | Closer, manager, owner | VAT rules stay in the ledger work. |
| Read the books | `books.read` | Auditor, and anyone who already holds a bookkeeping permission | Auditor is read-only. |
| Export an ordinary report | `report.export` | Auditor, manager, owner, and anyone who already holds a bookkeeping permission | The full company archive is `export.full`, owner only. |
| Chart of accounts | `chart.manage` | Manager, owner | |
| Company settings | `company.settings` | Manager, owner | |
| Ordinary membership edits | `membership.manage` | Manager, owner | Cannot assign, remove, or edit the `owner` role. Cannot edit the owner's membership. Cannot grant roles to themselves. |
| Request a login, grant or revoke support, start a transfer, full export, revoke a company session | `login.request`, `support.grant`, `ownership.transfer`, `export.full`, `session.revoke_company` | The one `owner` | These stay owner-only, on top of every manager permission. Step-up for support consent, transfer, and full export. |
| Operator provisioning, billing state, platform audit | every operator permission | `platform_owner` | Password sign-in already done. Books only inside a live support context, granted by the company owner. That grant is phase 2. |

`manager` holds `draft.create`, `draft.discard_own`, `journal.post`, `period.lock`, `period.reopen`, `vat.settle`, `books.read`, `report.export`, `chart.manage`, `company.settings`, and `membership.manage`. The owner role is every one of those plus `login.request`, `support.grant`, `ownership.transfer`, `export.full`, and `session.revoke_company`. Holding `owner` is not a way around maker-checker (`accounts-access-history.md:19`).

**Attribute checks on the same request.** Company comes from the session. Ownership is the `owner` role, not a column on the membership. The creator check is on the draft. The period lock, the subscription state, and a live support grant are loaded with the row and checked again inside the write batch. These are not an ABAC engine. They are the predicates the permission check already needs.

**Company scope.** Every request, job, and download takes `company_id` from the server-side context, never from a client id as authority. The client may ask to switch company. The API checks that this session has a live membership there, then sets the active context and drops cached company data (`accounts-access-history.md:32`). P-02 still applies: composite `(company_id, id)` keys, the same not-found answer for a missing row and a row in another company, and object storage keys that start with the server's company id (`blocker-proposals.md:119-122`). A person who belongs to A and B, acting in A, still cannot read B's ids (`blocker-proposals.md:162`).

**Where the check runs.** In `apps/api`, on every route, after the session is loaded. The page may hide a button. The page is not the authority. A write re-checks membership, entitlement, row version, and the workflow rule inside the same D1 batch as the write (`accounts-access-history.md:86`). A failed check returns 403 when the company is theirs and the permission is missing, and 404 when the object is not in that company.

**Seats.** Count memberships with `status = active` for that company, Auditors included (D-34). Deactivation frees a seat immediately and revokes that context. The accept-invitation batch and the reactivate batch insert only if the count is still under the limit. D1 has one writer, so the batch is the atomic check. If it fails, the invitation stays pending and the page shows **Kursi penuh**. The operator changes the limit with a reason. The request form says an extra seat may change the bill and shows **Harga segera hadir**. No price is invented here.

**Subscription.** Current state is enforced per company. Another company on the same session keeps its own state (`accounts-access-history.md:36-47`).

| State | Entry | Writes and posting | Account changes |
| --- | --- | --- | --- |
| Active | Members, by permission | Allowed, by permission | Allowed, by permission |
| Past due | Same, plus a banner with the grace deadline | Allowed for 7 days | Allowed |
| Suspended | Owner and active Auditors only | Blocked, including queued jobs | Blocked, except the owner's full export, audit reads, session revocation, and privacy handling |
| Ended | Owner only, after the effective time | Blocked. Export portal and audit reads only | Blocked, except that export and those audit reads |

Past due to Suspended is a scheduled change. The operator can suspend earlier with a reason, or record a cancellation date. Settlement during grace returns the company to Active. Coming back from Suspended or Ended does not restore support. Support needs a new grant, and only while the company is Active or Past due (D-27, D-28).

**Support (phase 2).** One named operator, one area (journals, sales, purchases, bank, or tax), optional record ids, default 1 hour, maximum 24 hours. Unanswered requests expire after 48 hours. Mask tax ids and bank numbers. No downloads, exports, attachments, membership changes, billing, or writes. No impersonation and no emergency bypass. Each view writes the customer audit receipt in the same batch before any row is returned. If that insert fails, show nothing (`accounts-access-history.md:49-57`). Phase 1 support is "talk to the customer", not "open the books" (`phase-matrix.md:93`).

**Member status.** Deactivation and reactivation are one guarded batch each. Statement 0 moves the membership's status and rechecks the actor's session, role, subscription (as role changes do), the row version and the old status; the other statements run only when it changed a row, including the `customer_audit` row (`membership_deactivate`, `membership_reactivate`). Deactivation revokes that company's session contexts, so access ends on the next request, and cancels a pending ownership transfer to the member with its own `ownership_transfer_cancel` row. Reactivation replaces the roles with the chosen set and writes a revoked context for every session the person has open, so each one must sign in again, including one opened while the membership was inactive. The seat check is the `memberships` trigger from migration `0005`, inside the write. A `pending` membership never took a seat and is activated only by its invitation.

**Transfer.** Only the current owner starts it, with step-up and a reason. The insert re-checks the owner role (`409 not_owner`), and acceptance is decided by the owner move itself: when the sender no longer holds the role, nothing is written (`409 not_pending`). An active successor accepts after re-entering their password. One batch moves the `owner` role from the outgoing membership to the successor's membership, revokes support grants, and deactivates the outgoing membership unless the request explicitly keeps it (`accounts-access-history.md:26`). If the outgoing membership stays (`keep_outgoing`, chosen on the start form and off by default), it loses `owner`. The owner role is held alone, so it then has no roles until the new owner gives some. Start also requires the successor to still be active. `GET /api/session` returns `transfer.keep_outgoing` to both parties. The company still has one `owner`. Nobody else can remove that role. There is no operator override.

### 4. Encryption, secrets, and the field list

**In transit.** The custom domain is served through Cloudflare, so browsers use TLS. Traffic from the Worker to D1 is TLS on Cloudflare's network (`https://developers.cloudflare.com/d1/reference/data-security/`, read 2026-12-08).

**At rest, by the platform.** The same D1 page says every D1 object, including metadata and inactive databases, is encrypted at rest with AES-256-GCM. Cloudflare holds those keys. Customers cannot bring their own. That is disk and object encryption. It does not hide a column from someone who can query the database.

**At rest, in the application.**

| Field | Storage | Why |
| --- | --- | --- |
| Password | PBKDF2-SHA256 at 100,000 iterations, then HMAC-SHA256 with `AEQUITAS_PASSWORD_PEPPER`. After Paid, argon2id at the next login. | Never reversible. The algorithm and `params_version` are stored on the row. |
| Session token, invitation token | SHA-256 | Look up the hash. Never reversible. |
| Bank account number | AES-256-GCM envelope | Support masks it (D-28). A database copy should not show it. The only field `DATA_KEK` wraps in this release. |
| Everything else, including NPWP, NITKU, names, addresses, invoices, and journals | Normal columns, masked where the screen says so | Tax documents and reports have to show them. Encrypting them makes every report a decryption problem. |

Envelope, only for bank account numbers: for each value, generate a random 256-bit data key, encrypt the value with AES-256-GCM, and wrap the data key with `DATA_KEK`. Store the ciphertext, the nonce, the wrapped data key, and `kek_version`. Rotation means a new secret version and a re-wrap of the data keys on the next read. Do not build a background re-encryptor. Do not put `DATA_KEK` or `AEQUITAS_PASSWORD_PEPPER` in D1, in git, or in the docs. There is no TOTP secret in this release, so `DATA_KEK` does not wrap one.

**Where the secrets live.** Every app secret lives in Cloudflare Secrets Store. That is `AEQUITAS_PASSWORD_PEPPER`, `DATA_KEK`, `AEQUITAS_RESEND_API_KEY`, and any secret added later. They are not `wrangler secret put` values, and the secret values are not in `wrangler.jsonc`, git, D1, or the docs. The bench's `PEPPER` was a one-off Worker secret on the deleted throwaway Worker. Production does not copy that pattern.

The store is already on this Free account. Checked 2026-12-08 with `wrangler secrets-store store list --remote`: one store, name `default_secrets_store`, id `276d4d35c03b4fec9303b1f46e67379c`, created 2026-05-01. The quota API returned usage 2 of quota 100. Those two secrets at that time were not Aequitas keys. The owner has since created `AEQUITAS_PASSWORD_PEPPER` and `AEQUITAS_RESEND_API_KEY` in that store, scope `workers`, active, and has verified `andresholivin.tech` at Resend. This page does not read the secret values.

Secrets Store is still open beta ([overview](https://developers.cloudflare.com/secrets-store/), `dateModified` 2026-08-14). The published limits, read the same day, are one store per account, 100 secrets, and a string of at most 65,536 bytes ([manage secrets](https://developers.cloudflare.com/secrets-store/manage-secrets/), `dateModified` 2026-12-08). The May 2025 changelog put that 100-secret quota on free and pay-as-you-go plans ([changelog](https://developers.cloudflare.com/changelog/post/2025-05-19-paygo-updates/)). This account's quota of 100 is the live Free-account number, not only the changelog.

All three named secrets fit:

| Secret | Stored value | Why it fits |
| --- | --- | --- |
| `AEQUITAS_PASSWORD_PEPPER` | 64 hex characters, the 32-byte HMAC key | A string, far under 65,536 bytes. Scope `workers`. |
| `DATA_KEK` | 64 hex characters, the 32-byte key-encryption key | Same. A separate secret from the pepper. |
| `AEQUITAS_RESEND_API_KEY` | The Resend key string | Already a string. Scope `workers`. |

A future secret fits the same way if it is a string of at most 65,536 bytes and its scope includes `workers`. One store for the account. New Aequitas names go in `default_secrets_store`. Do not create a second store. The docs say the beta allows only one.

**What cannot live there.**

- The Cloudflare API token that GitHub Actions uses to deploy. Reading or binding the store requires a token that is already outside the store. That token stays a GitHub Actions secret. It needs the **Account Secrets Store Edit** permission, or a deploy that binds these secrets fails ([access control](https://developers.cloudflare.com/secrets-store/access-control/)).
- A value that is not a string, or a string longer than 65,536 bytes. None of the three are.
- The operator alert email. It is not a secret. It stays a plain variable. It may be put in the store later only if someone decides the address itself is sensitive.

**How the Worker reads them.** `worker` 0.8.7, the crate `apps/api` already pins, has the binding. No JS shim. In `wrangler.jsonc`, one `secrets_store_secrets` entry per secret: `binding`, `store_id` `276d4d35c03b4fec9303b1f46e67379c`, and `secret_name` ([Workers integration](https://developers.cloudflare.com/secrets-store/integrations/workers/)). The binding names stay `PASSWORD_PEPPER` and `RESEND_API_KEY`. The store secret names are `AEQUITAS_PASSWORD_PEPPER` and `AEQUITAS_RESEND_API_KEY`. Both are in `default_secrets_store`, scope `workers`, active. Rust reads the binding, not the store name:

`env.secret_store("PASSWORD_PEPPER")?.get().await`

`RESEND_API_KEY` is read the same way. `MAIL_FROM` is `Aequitas <noreply@andresholivin.tech>`. The domain `andresholivin.tech` is verified at Resend. The public site stays `aequitas.andresholivin.tech`.

`get` returns `Result<Option<String>>`. `None` means the secret is missing. A missing pepper or `DATA_KEK` fails the request. It does not fall back to an empty key. Decode the hex after `get`. Do not log the string, do not put it on a response, and do not write it to D1. Call `get` inside the handler that needs the key. Do not cache it in a global for the life of the isolate, or a rotation waits on old isolates.

The February 2026 bug, `get()` returning `None` in production, is fixed in this crate. The source in `worker` 0.8.7 matches that fix: it calls `get()` on the binding instead of going through a Fetcher RPC. The cast still expects the binding's constructor name to be `Fetcher`. That is the same cast the bug report got past, so it is not a new gap. `get()` was not run on the account on 2026-12-08. The first PR that binds a secret checks one read on a preview Worker and then deletes nothing from the store.

A JS shim is the wrong extra path. The crate already returns the string. A shim that copies the secret onto `globalThis` or into a response is an unsafe leak of the same binding.

`wrangler dev` without a remote session cannot read the production store. Local development uses test values. Those local values are stored unencrypted under `.wrangler/state` if they are created without `--remote`. Do not commit that directory, and do not put the production pepper in it.

**Access and audit.** Two checks, both required: a role or API token that may bind secrets, and a scope list on the secret that includes `workers`. Roles are Super Administrator, Secrets Store Admin, Secrets Store Deployer, and Secrets Store Reporter. Audit events are Access, Create, Update with `value_modified` when the value changes, and Delete ([audit logs](https://developers.cloudflare.com/secrets-store/audit-logs/)). Cloudflare will not show a saved value again.

**Offline copy, before the value is saved.** The owner writes each secret into a password manager first, then creates it in the store. The entry has the store id, the secret name, the version, the date, and the value. It is not in git, D1, the docs, or a chat. Take the copy at creation time. There is no later read-back.

- Losing `AEQUITAS_PASSWORD_PEPPER` with no copy means every password check fails until those credentials are reset.
- Losing `DATA_KEK` with no copy makes bank account numbers unreadable. They cannot be rebuilt from D1.
- Losing `AEQUITAS_RESEND_API_KEY` stops mail. Resend can issue a new key. Back it up anyway so a lost laptop does not stop invitations.

On a rotation, add the new password-manager entry before the store write. Keep the old entry until the old store secret is deleted and a restore has used the new value.

**Rotation, per secret.** An in-place edit replaces the value in every Worker bound to that secret, immediately, and the store keeps no previous value ([how to edit](https://developers.cloudflare.com/secrets-store/manage-secrets/how-to/)). Do that only for a secret that no stored row depends on.

- `AEQUITAS_PASSWORD_PEPPER`. Do not overwrite it. Create `AEQUITAS_PASSWORD_PEPPER_V2` in the same store, bind it beside the old one, and record the version in `params_version`. New passwords use the new secret. A check uses the version on the credential row. Delete the old secret only after every active credential has been rewritten, on a password change or on the later argon2id rehash. Overwriting the only pepper makes every current login fail.
- `DATA_KEK`. Do not overwrite it. Create `DATA_KEK_V2`, bind it, and stamp `kek_version` on new wraps. On read, unwrap with the version the row names, then re-wrap with the current key and write that wrap back. Delete the old secret only when no row still names it. Overwriting the only key makes every bank number unreadable.
- `AEQUITAS_RESEND_API_KEY`. In-place edit is safe, because no ciphertext depends on it. Create the new key at Resend, save it in the password manager, update the store secret, send one test message, then revoke the old key at Resend. A bad edit stops mail only. Invitations are already committed and can be resent.
- A future secret. If old rows need the old value, add a versioned name and follow the pepper rule. If it is only an upstream API credential, follow the Resend rule.

**Decide before the first real customer.** History tables are append-only. A plaintext NPWP or bank number written into a snapshot cannot be encrypted later without rewriting history, and the product forbids that rewrite. These are still open. Recommendations are in "Decisions still open."

1. The snapshot allowlist. Which fields are copied into history. Bank numbers stay out. Decide whether NIK is stored at all, and whether it is copied in the clear. A later second-factor secret, if one is added, stays out too.
2. Whether platform encryption meets Permenkominfo 20/2016 Pasal 15 ayat (2) for the columns this proposal leaves as plaintext. The sentence is "Data Pribadi yang disimpan dalam Sistem Elektronik harus dalam bentuk data terenkripsi." Bank numbers are application-encrypted. The open question is the rest.
3. The cross-border basis under UU PDP Pasal 56, and a reading of PP 33/2026 from the State Gazette before 16 January 2027. PP 33/2026 is unverified here. Firm alerts say it was promulgated on 16 July 2026 and takes effect on 16 January 2027. No gazette text was read.
4. Whether the customer's 10-year duty under UU KUP is met by this hosting. Books have to be producible in Indonesia. D1 Time Travel on Free is 7 days. It is not that archive. This is D-31. Do not tell a customer the books are stored in Indonesia.
5. UU PDP Pasal 46: a personal-data protection failure must be notified in writing within 3 × 24 hours to the data subject and to the lembaga. The incident steps below use that clock for the affected person. Who the lembaga is, and whether that body is operating, was not verified.
6. Private-scope PSE registration under PP 71 Pasal 6, and whether Permenkominfo 5/2020 puts this product in the mandatory set.
7. Who is the controller. The customer controls the books. Aequitas controls login data, and processes the books on the customer's instructions. Write that down before the first processing record (PDP Pasal 31).
8. The support and log mask list, so the first support view and the first error log do not store a clear NPWP, NIK, or bank number.
9. A data-protection impact assessment if counsel says any processing is specific personal data or otherwise high risk (PDP Pasal 34).
10. No card numbers, unless the product later chooses PCI scope on purpose.

The dev-docs page in Part B is the list the code is checked against. Counsel's answers can add a field to that page. They should not be improvised in a migration.

### 5. Audit and history

Two append-only tables, written in the same batch, sharing one `action_id` when the action affects a customer (D-30, `accounts-access-history.md:90-94`).

- `platform_audit` holds operator and security events, including failed sign-ins, billing evidence, and the private part of a support case.
- `customer_audit` is what **Jejak Audit** shows: provisioning, membership, ownership, subscription, support receipts, exports, and session revocation for that company. The text stored there is safe to show the customer.

Each access change writes its audit row in the same batch as the change, and only when the change happened:

| Action | `platform_audit` | `customer_audit` |
| --- | --- | --- |
| `session_revoke` | Operator only | Yes |
| `invitation_accept`, `ownership_transfer_start`, `ownership_transfer_accept`, `ownership_transfer_cancel` | No | Yes |
| `owner_invitation` (the owner invitation is issued again) | Yes | Yes |
| `login_request_fulfill` (after the mail is sent), `login_request_decline` | Yes | Yes |
| `setup_link` (when the link is issued) | Yes | One row for each company where the person is an active member |
| `password_set` (recovery or setup link used) | Yes | No |

The company audit never sends an operator's name or address: an `operator` row has no `actor_name`, and the screen shows **Aequitas team**.

Audit rows hold no token, link or password.

Failed passwords and unknown emails stay in `platform_audit` only. They are not a customer-visible event, so a stranger cannot use the audit screen to learn who has an account.

`BEFORE UPDATE` and `BEFORE DELETE` triggers on both tables run `RAISE(ABORT, 'immutable history')`, as `accounts-access-history.md:88` already requires for history tables. Membership and invitation changes do not delete rows. They set a status and write the audit event with the old and new values. That is the version history for access. The generic snapshot table in `accounts-access-history.md:78-80` is for business records and can land with the first ledger save. Access does not need a second copy of the same fact.

Views of ordinary pages do not write audit rows. Support views do, before the data is returned.

### 6. Data model

SQLite `STRICT` tables in `crates/store/migrations/0001_access.sql`. Primary keys are UUID text generated in the Worker. Mutable rows have `row_version`. Status changes are updates of the current row plus an insert into the audit table. Nothing in this migration is `DELETE`d by application code.

The chart-of-accounts module keeps the name `accounts`. People live in `identities`. New Rust modules are `access` in `crates/core`, `crates/store`, and `apps/api`, so the two meanings do not share a folder.

| Table | Key columns | Indexes and guards |
| --- | --- | --- |
| `identities` | `id`, `kind` (`operator` or `customer`), `email_normalized`, `name`, `status` (`active`, `disabled`), `row_version`, `locale` (`id` or `en`, default `id`) | Unique `email_normalized`. `locale` is a plain preference from `0002_identity_locale.sql`, not encrypted. |
| `credentials` | `identity_id`, `password_hash`, `algorithm`, `params_version`, `status` (`active`, `retired`), `created_at` | One active row per identity (partial unique index). `params_version` includes the pepper version. A later second factor does not replace this row. |
| `sessions` | `identity_id`, `token_hash`, `status` (`active`, `replaced`, `revoked`, `expired`), `created_at`, `last_seen_at`, `absolute_expires_at`, `step_up_at`, `replaced_by` | Unique `token_hash`. Partial unique index on `identity_id` where `status = 'active'`. |
| `session_contexts` | `session_id`, `company_id`, `membership_id`, `revoked_at` | Unique `(session_id, company_id)`. |
| `sign_in_events` | `identity_id`, `session_id`, `at`, `user_agent`, `approximate_place` | `(identity_id, at)`. Shown on `/profile`. Not a second session. |
| `companies` | `id`, `status` subscription (`active`, `past_due`, `suspended`, `ended`), `seat_limit`, `row_version` | This is the access slice of the company row. Ledger columns wait for the ledger migration. |
| `subscription_events` | `company_id`, `from_status`, `to_status`, `actor_id`, `reason`, `effective_at`, `recorded_at`, `evidence_ref` | Append-only. `(company_id, effective_at)`. |
| `memberships` | `company_id`, `identity_id`, `status` (`pending`, `active`, `inactive`), `row_version` | Unique `(company_id, identity_id)`. Unique `(company_id, id)` for P-02. No `is_owner` column. |
| `membership_roles` | `company_id`, `membership_id`, `role` (`owner`, `manager`, `preparer`, `reviewer`, `closer`, `auditor`) | Unique `(membership_id, role)`. Partial unique index on `company_id` where `role = 'owner'`. SQLite cannot see `memberships.status` inside that index, so a trigger rejects `owner` unless the membership is `active`, and rejects deactivating a membership that still has `owner`. Together that is one active owner. Trigger: `auditor` cannot share a membership with another role. Trigger: `owner` cannot share a membership with `manager`, `preparer`, `reviewer`, or `closer`. |
| `operator_roles` | `identity_id`, `role` (`platform_owner`) | Unique `identity_id`. The identity's `kind` is `operator`. The only role in this release. |
| `login_requests` | `company_id`, `email_normalized`, `roles_json`, `purpose`, `status` (`pending`, `fulfilled`, `declined`, `withdrawn`), `reason` | One `pending` row per `(company_id, email_normalized)`. |
| `invitations` | `company_id`, `email_normalized`, `identity_id` nullable, `token_hash`, `roles_json`, `status` (`pending`, `accepted`, `expired`, `superseded`), `expires_at`, `login_request_id` nullable | Unique `token_hash`. `expires_at` is 4 hours from issue. |
| `login_failures` | `email_normalized`, `window_started_at`, `failures` | Rate limit state. Not customer-visible. |
| `platform_audit`, `customer_audit` | `action_id`, `at`, `actor_kind`, `actor_id`, `company_id` nullable, `action`, `target`, `before_json`, `after_json`, `reason`, `request_id` | `(company_id, at)` on the customer table. Immutability triggers. |

There is no `mfa_factors` table and no `recovery_codes` table. Login does not create either. When a second factor is added later, a new migration can add `mfa_factors`, and `sessions.status` can gain `pending_second_factor`, without changing the cookie or the credential columns. This release does not add that status. A lost password uses the email link or the operator setup link.

Phase 2 adds `support_requests` and `support_grants` (`company_id`, named `operator_id`, `area`, optional record ids, `expires_at`, `status`) and a support context column on `session_contexts`. They are not in `0001`.

**Migration plan.** Add one D1 database and a binding named `DB` on `aequitas-api`. Point `migrations_dir` at `crates/store/migrations`. Apply with Wrangler's D1 migrations. `0001_access.sql` is the first file. Later ledger migrations append. Do not edit `0001` after it has been applied. The database id is created in Cloudflare and then committed in `wrangler.jsonc`. It is not invented here. Do not set `limits.cpu_ms` while the account is Free. This account rejected 30000 with error 100328.

Seed the platform owner with a one-off command that inserts an identity with `kind = operator`, inserts `platform_owner`, and prints an enrollment link. Do not commit a password.

### 7. API surface

All routes are on the Rust Worker, under `/api`, on the same host. Middleware order inside `fetch`:

1. Assign `request_id`.
2. Reject a mutation whose `Origin` is not allow-listed.
3. Load the session by the cookie's token hash. A `replaced` session returns the "other device" error and keeps the cookie, so a reload still shows the reason. An expired or revoked session is a normal signed-out response.
4. If the route needs a company, load that context and the membership. Ignore any client-supplied company id that disagrees.
5. Reject the route unless `kind`, the permission, and the subscription all allow it.
6. Handler. Writes call one `db.batch()` that repeats the membership, seat, entitlement, and `row_version` checks, then writes the business row and the audit row. On Free the batch has to stay inside 50 queries per invocation.

Proposed routes for phase 1:

| Route | Who | Effect |
| --- | --- | --- |
| `POST /api/login` | Public, rate-limited | Password check (the measured KDF). A match issues the session cookie and replaces the previous session. No second step. |
| `POST /api/logout` | Session | Marks this session revoked. |
| `POST /api/recovery/password` | Public, rate-limited | Same response whether or not the email exists. |
| `POST /api/recovery/password/confirm` | Token in the body | Sets a new credential and revokes sessions. Runs the same KDF. |
| `POST /api/invitations/preview` | Token in the body | Company name and email only. |
| `POST /api/invitations/accept` | Token in the body | Creates the identity or requires the existing session. Seat check in the batch. New identities set the password here. |
| `GET /api/session` | Session | Own session, own companies, own roles. `transfer` is the active company's pending ownership transfer, sent only to its owner and its named successor, in the same D1 call. |
| `POST /api/session/company` | Session | Switches active company context. |
| `GET /api/profile/sign-ins` | Session | Own recent sign-ins. |
| `POST /api/profile/name` | Session | Sets own full name (`identities.name`): trimmed, 1 to 100 characters, no control characters, else `422 invalid_name`. The update and the `name_changed` audit row are one batch, and the update rechecks the live session and its identity in SQL (the audit row is written only when a row changed), so a session replaced or signed out after it was read renames nothing and records nothing (`401 other_device` or `signed_out`). An invited member's name starts as their email, so every screen shows the email until a name is set. Only the caller's identity can change. |
| `POST /api/step-up` | Session | Re-checks the password. One PBKDF2. Sets `step_up_at`. Wrong passwords count toward the sign-in limit of 10 per email per hour, here and when a successor accepts a transfer; at the limit both answer `429 too_many_attempts`. |
| `POST /api/admin/identities/:id/setup-link` | `platform_owner`, after the out-of-band check | Sends a password setup link. Does not move the `owner` role. Audited. |
| `POST /api/companies/:id/login-requests` | Owner | Creates **Minta akun baru**. |
| `POST /api/companies/:id/members/:id` | `membership.manage` | Role change (`roles`, or `assign` or `remove` one), deactivate (`status: inactive`) or reactivate (`status: active` with `roles`). Reason required; `expected_version` is optional. Nobody can change the owner's membership or their own. `409 conflict` for a stale version or a status that no longer matches, `409 seats_full` for a reactivation with no free seat, `403` for a `pending` membership. See Member status below. |
| `POST /api/companies/:id/sessions/:id/revoke` | Owner | Revokes that company context. |
| `POST /api/companies/:id/transfer` | Owner, step-up | Starts transfer. Successor accepts on a second route after re-entering their password. |
| `POST /api/companies/:id/transfer/accept` | The named successor, with their password | Moves the `owner` role. `409 not_pending` when the transfer was decided meanwhile. |
| `POST /api/companies/:id/transfer/cancel` | Owner | Sets the pending transfer to `cancelled` and records it in one batch. The update rechecks the pending status and the owner role, so against a simultaneous accept only one applies (`409 not_pending`). |
| `POST /api/admin/companies/:id/owner-invitation` | `platform_owner` | Issues the owner invitation again, to the person it went to, while the company has no active owner and a free seat (`409 owner_exists`, `409 seats_full`). The older ones are superseded and both audit rows are written in the same batch. `502 send_failed` when only the mail failed. |
| `GET /api/admin/companies` | `platform_owner` | Customers with seats and owner, in one query. |
| `GET /api/admin/audit` | `platform_owner` | `{items, next}` newest first by `(at, id)`, `limit` and `before` as on the company audit. Failed sign-ins are left out unless `failed=1`. Each row has a `target_label`. |
| `POST /api/admin/companies` | Operator | Creates the company, owner membership, and invitation after payment. Answers `200` with `invitation_sent: false` when the company was saved and only the mail failed. |
| `POST /api/admin/requests/:id` | Operator | Fulfill or decline. |
| `POST /api/admin/companies/:id/subscription` | Operator | State change with reason and effective time. |
| `POST /api/admin/companies/:id/seats` | Operator | Seat limit with reason. |

There is no `POST /api/register`. Phase 2 adds the support-request, grant, revoke, and read routes. Those reads refuse to run unless the receipt insert succeeds.

**No second factor in this release.** There is no `/api/login/totp` and no `/api/profile/mfa`. D-32 has to say "MFA deferred". The credential row and the session status are shaped so a later factor does not need a new login system. At that point, a password match for an identity that has a factor creates a session in `pending_second_factor` and does not set the cookie until the factor succeeds. This release never writes that status.

**Step-up.** Support consent, ownership transfer, and full export still require a fresh check (`accounts-access-history.md:125`). The person re-enters their password on `POST /api/step-up`. That request is the one PBKDF2. It sets `step_up_at`. The sensitive route in the next 10 minutes does not hash again. One step-up covers one action. A second password check in the same request is not allowed.

**Recovery.**

- Forgotten password: the person asks at `/login`. If that email is a real login, Resend sends one replacement link to the address already on the identity. A newer recovery link cancels it only after the newer mail was sent, and setting a password cancels every other recovery link of the person. Each address, known or not, is limited to 3 requests an hour (counted in `login_failures` under `RECOVERY:<email>`, a key no sign-in can produce because sign-in lowercases the address); a request over the limit sends nothing and leaves the last link valid. The answer is always the same, and the lookup and the mail run after it (`ctx.wait_until`), so unknown emails get the same response and the same delay. Confirming the link sets a new credential and revokes sessions. That confirm request is the one PBKDF2.
- The email link is not enough, or the person cannot open it: an operator sends a setup link to the verified address after checking the person outside the app. That does not change who owns the company. D-26 forbids operator ownership recovery. It does not say a locked-out person can never sign in again.
- The operator does not accept the invitation and does not choose the password (`platform-administration.md:58`).
- There are no recovery codes.

**Operator accounts.** `kind = operator` is a different principal, with role `platform_owner`, its own password, its own single session, and its own alert email. Support is a context on that session, granted by the company owner, not a second login and not a customer membership (`platform-administration.md:6`, `accounts-access-history.md:16`). Opening the books that way is phase 2. There is no CS role.

**Invitations.** Four hours, single use, and a replacement supersedes the previous token. The email is sent with Resend's HTTPS API from `Aequitas <noreply@andresholivin.tech>`. The API key is the Secrets Store secret `AEQUITAS_RESEND_API_KEY`. The Worker binding is `RESEND_API_KEY`. The domain `andresholivin.tech` is verified at Resend. A failed send leaves the invitation row in place so the operator can resend, which issues a new token and kills the old one. The message body is not stored. Resend is a D-31 subprocessor. Name it in the launch note to counsel. Cloudflare Email Sending stays off the Free design. Reconsider it after Paid.

### 8. Where the code lives

| Layer | Holds | Does not hold |
| --- | --- | --- |
| `crates/core` `access` | Pure checks: permission from the role table, Auditor exclusivity, which roles `owner` may share, owner-only actions, seat predicate, subscription write block, invitation status transitions | SQL, HTTP, password hashes, cookies |
| `crates/store` `access` | The SQL and the batch shape | HTTP types, Worker types, per the existing store README rule |
| `apps/api` `access` | Cookies, hashing, the pepper, encryption, route handlers, Resend, calling the batch | JSX, demo data, a second factor |
| `apps/web` | Indonesian forms that call `/api` | Any decision about who is allowed |

D-05 puts SQL on the Rust Worker. Putting login in Next.js would make the ledger API trust a session it does not check. One implementation, in `apps/api`, avoids that.

Hashing and AES-GCM stay in `apps/api` because they need the Worker crypto implementation. `crates/core` sees "password matched: yes/no" and the already loaded rows. That is not a plugin interface. It is two functions.

### 9. Libraries

| Option | What it gives | Why it loses or wins |
| --- | --- | --- |
| Better Auth with a D1 adapter | TypeScript sessions, a D1 user table, a way to turn off sign-up | It does not run inside `workers-rs`. The API would become a second Worker or a Next.js route. The hard rules would still be custom. D-22 (`decision-register.md:31`) recommended it before D-25–D-34. |
| Lucia / Oslo-style TypeScript sessions | Thin session helpers | Lucia is unmaintained as a framework. Same runtime problem as Better Auth. |
| Custom Rust on the Worker. WebCrypto for PBKDF2, HMAC, SHA-256, and AES-GCM | Fits D-05 and the module layout | This is the decision. No TOTP code in the first release. |
| Passkeys now (`webauthn-rs`) | Phishing-resistant MFA | Real work: ceremony, origin checks, recovery. MFA is deferred. Do not build passkeys now. |
| `argon2` in the Free Worker | The OWASP first choice | Measured. Do not call it on Free. Add the crate in the Paid step, not before. |

Revise D-22 to "custom access module on the Rust Worker." Do not add Better Auth.

### 10. Threats

| Threat | What we do |
| --- | --- |
| Credential stuffing | Same error and similar timing for unknown email and bad password. The password check is the slow part, and it already dominates CPU. There is no second factor after a correct password. D1 failure counter, still proposed at 10 failures per email per hour, then refuse until the window passes. A zone WAF rate limiting rule on `POST /api/login`, `POST /api/step-up`, and `POST /api/recovery/password` is still proposed at 5 requests per minute per IP, block for 10 minutes, if the zone plan includes it. Cloudflare's own docs say WAF rate limiting can fail open when the ruleset infrastructure is overloaded (`https://developers.cloudflare.com/waf/rate-limiting-rules/troubleshooting/`, read 2026-12-08), so the D1 counter is the control that still runs inside the Worker. A guessed password is a full sign-in. |
| Stolen password | The pepper does not help once the password is known. The single session and the sign-in notice are what the account holder and the company owner see. The audit trail records the sign-in. That is not a second factor. |
| Stolen database | Pepper and `DATA_KEK` are not in the database. Password tags and token hashes are not reversible. Bank numbers are wrapped. A lost pepper or a lost `DATA_KEK`, with no offline copy, is the matching availability failure. |
| Session theft | `HttpOnly` host cookie, TLS, token hash at rest, idle and absolute timeouts, replacement on a new sign-in, revocation on the next request. |
| Cross-company access | Server-derived company, composite keys, identical not-found for foreign ids, tests in section 11. |
| A member raising themselves | A manager cannot assign, remove, or edit the `owner` role, cannot edit the owner's membership, and cannot grant roles to their own membership. One active `owner` per company is the partial unique index plus the active-membership trigger. |
| Operator abuse | Separate identity, no impersonation, no ownership recovery, support only with a live grant, receipt before read, platform audit for operator sign-in, provisioning, and the password setup link. Database and deploy rights stay outside this app (`accounts-access-history.md:59`). |
| Invitation leaks | Store the hash, 4 hours, single use, replacement invalidates the previous token, acceptance binds the identity id. |
| Replay of a support view | Grant checked on every read, including lists. Expiry and revocation win immediately. |
| CPU kill on login | The measured check is over 10 ms and was not killed in this sample. A 1102 on `POST /api/login` is an outage of sign-in, not a data loss. Alert on it. Do not "fix" it by dropping iterations. |

### 11. Testing

Security checks are automated. A manual click-through is not the test.

In `crates/core`, table-driven tests, no Worker:

- Auditor plus any other role is rejected. Preparer plus reviewer is allowed. `owner` plus `manager`, `preparer`, `reviewer`, `closer`, or `auditor` is rejected.
- The creator cannot post unless D-18 is on, and then the result is marked self-posted. A manager or an owner who created the draft cannot post it unless that override is on.
- A call site asks for a permission name. A reviewer does not receive `draft.create`. `manager` receives `draft.create`, `journal.post`, `period.lock`, `chart.manage`, and `membership.manage`, and does not receive `login.request`. `owner` receives those and `login.request`.
- A manager cannot assign or remove `owner`, cannot edit the owner's membership, and cannot grant a role to themselves.
- A second `owner` role in the same company is rejected. An inactive membership cannot hold `owner`.
- `platform_owner` holds the operator permissions. No other operator role exists.
- Suspended blocks a write and allows owner export. Ended allows only owner export and audit read. Past due allows a write on day 7 and blocks it after.
- Seat predicate: count of active memberships, Auditor included, inactive excluded.
- A support grant at 24 hours plus one second is rejected. A grant with two areas is rejected.

In `apps/api`, against local D1 or the Worker's miniflare D1:

- Second login replaces the first. The first cookie's next call is the other-device error.
- Owner of company A cannot read company B's session context. Response is 404 for a B object id.
- Two acceptances of the last seat: one succeeds, one returns the full-seat error, and the membership count equals the limit.
- `UPDATE` and `DELETE` on `customer_audit` abort.
- A token in `sessions` does not equal the raw cookie value.
- Operator cookie on a customer book route is rejected when no support grant exists.
- `/api/register` is 404.
- Password tests assert 100,000 iterations, the pepper HMAC, and `params_version`. They do not assert 600,000. There is no TOTP test.
- An invitation older than 4 hours is rejected. A second link makes the first token fail.
- A correct password on `POST /api/login` sets the session cookie. `/api/login/totp` and `/api/profile/mfa` are not routes.
- Step-up older than 10 minutes is rejected. The step-up request is the only PBKDF2 on that call.

The demo role switch is not given a new test. It goes away when the real session exists.

### 12. Phase 1 pull requests

Each PR is shippable on its own and leaves the public site's health check green. None of them set `limits.cpu_ms`. None of them call argon2id. None of them are deployed by adding `aequitas-dev-docs` to `release.yml`.

| PR | Change | Verify |
| --- | --- | --- |
| 1 | D1 binding, empty migration directory wired up. No `cpu_ms`. | `wrangler d1 migrations list` runs. `GET /api/health` is still `ok`. A config that sets `cpu_ms` is not part of this PR. This account rejects it with error 100328. |
| 2 | `0001_access.sql` and the core permission checks, no HTTP yet. The encryption page in dev-docs is added in the docs PR, and this PR's schema matches that page. | Core tests in section 11 pass. A trigger test aborts an audit update. |
| 3 | Password set: WebCrypto PBKDF2 at 100,000, pepper HMAC, `algorithm` and `params_version`. `AEQUITAS_PASSWORD_PEPPER` is the Secrets Store secret. The Worker binding is `PASSWORD_PEPPER`. The value is not committed. | Release build asserts 100,000 and the pepper version. A test vector matches. The table holds the tag, not the password. One preview read of the binding returns the key and does not log it. |
| 4 | Platform-owner seed command, invitation preview and accept, Resend send, 4-hour single-use link, password login that sets the session cookie, forgot-password link, operator setup link. | A second login kills the first. A replacement link kills the previous token. `/api/register` is 404. `/api/login/totp` is not a route. The setup link does not move the `owner` role. `AEQUITAS_RESEND_API_KEY` is the Secrets Store secret. The Worker binding is `RESEND_API_KEY`. |
| 5 | Company switch, permission checks, subscription checks, seat check. | Cross-company 404. A reviewer cannot draft. A manager cannot post their own draft unless D-18 is on. Suspended write is rejected. Concurrent last-seat accepts once. |
| 6 | Owner session list and company-context revoke. Sign-in notice records. Idle 2 hours, absolute 12 hours, password step-up of 10 minutes. | Owner of A does not see B's context. Revoke removes A's context and leaves another company on that session. A stale step-up is rejected. |
| 7 | Login-request queue and platform-owner fulfill or decline. | A manager receives 403. Fulfill sends one invitation and supersedes a reissue. |
| 8 | Transfer with password step-up. | A manager cannot start it. The batch moves the `owner` role and leaves exactly one active owner. |
| 9 | Web pages call these routes. Rename the demo `admin` RoleId in `apps/web` to `manager`, with the Indonesian label Manajer. Update the user-guide pages that name the old Admin role, in both languages, including sign-in, users, and account help. | The demo role switch is no longer how a real company is authorized. The role id `admin` is gone from the web app. Guide steps say Manajer and match the routes. The sign-in page asks for a password only. |

The dev-docs split is its own PR, described in Part B. It does not ride `release.yml`.

After the move to Paid, a separate PR adds the argon2id rehash on next login, sets `limits.cpu_ms` to 30000, and records a new production CPU measurement. That PR does not exist until the account is Paid. Cloudflare Email Sending can be considered in that same later step. It is not part of phase 1.

Phase 2, after those are in: support request, grant, mask, receipt-before-read, and the support session context. Full export and the exit portal are phase 1 in the matrix (`phase-matrix.md:96`) but they depend on the ledger existing. Their auth rule is already fixed: owner, step-up, audited, link expires. The file format belongs to the ledger proposal, not this one.

## Part B. Two docs apps

### What exists

One Fumadocs app, `@aequitas/docs`, in `apps/docs`. Content is `content/docs/` with three areas: `user-guide/` (English and Indonesian pairs), `development/` (English specs), and `deployment/` (English and Indonesian). The Next route and `assetPrefix: '/docs'` (`apps/docs/next.config.ts:8`) serve them under `/docs`. Indonesian uses `/docs/id/...` (`apps/docs/src/lib/i18n.ts:4-8` and `i18n.ts:32-34`).

Production builds drop `development/**` (`apps/docs/source.config.ts:7-8`). `deployment/` is not excluded, and the smoke test fetches it. The public index description is the monorepo overview (`apps/docs/content/docs/index.mdx:1-7`), which the smoke test also requires (`smoke-workers.sh:38-39`).

The web Worker forwards `/docs` to the docs Worker and does not contain the docs files (`apps/web/worker.mjs:10-12`, `apps/web/wrangler.jsonc:10-13`). Release builds and deploys three Workers (`release.yml:52-71`).

D-23 (`decision-register.md`): code, URLs, and developer specs are English. The signed-in app and the operator area default to Indonesian and can be switched to English per person. Public docs are bilingual.

User-guide pages do not link to `/docs/development`. Development pages do not link to `/docs/user-guide`. They can move apart without a link rewrite inside either set.

### Apps, URLs, and privacy

| | User guide | Technical docs |
| --- | --- | --- |
| Folder | `apps/docs`, unchanged package `@aequitas/docs` | `apps/dev-docs`, package `@aequitas/dev-docs` |
| Worker | `aequitas-docs`, already bound as `DOCS` | `aequitas-dev-docs`, no binding from `aequitas-web` |
| Content | `content/docs/index`, `user-guide/`, `meta.json` | `content/docs/development/`, `content/docs/deployment/`, and the encryption page below |
| Language | English and Indonesian, current i18n | English only. Do not copy `i18n.ts` or `workers.id.mdx` |
| Public URL | `https://aequitas.andresholivin.tech/docs` and `/docs/id`, unchanged | None |
| Private URL | | `https://aequitas.andresholivin.tech/dev-docs/...` |

The private app's pages and assets use the `/dev-docs` prefix. Markdown links are `/dev-docs/development/...`. The public guide stays at `/docs`. The two prefixes do not collide.

The technical docs are private. They contain the threat model, the auth design, unpublished tax positions, and operator procedures. Hiding them with `NODE_ENV` is how production works today for `development/`, and it is easy to undo with one config line. A path on the public host, even behind app login, is the wrong gate: customer logins must not read specs, and a routing mistake in `worker.mjs` would publish them.

Cloudflare Access guards the private docs. The group is named `aequitas team`. For now that group contains only the owner. This proposal says "the owner's email" and does not write the address. One-time pin or the identity provider the Access account already uses. Set `workers_dev: false` and `preview_urls: false` so the `workers.dev` hostname is not a second front door. Do not add the worker to `aequitas-web`'s `services`.

Access is account configuration, not application code. The group `aequitas team` and the self-hosted app `Aequitas technical docs` move onto `https://aequitas.andresholivin.tech/dev-docs` outside this pull request. `apps/dev-docs/wrangler.jsonc` uses zone routes for that path. `workers_dev` and `preview_urls` stay false. This pull request does not deploy the Worker.

`deployment/` moves into the private app. Drop `workers.id.mdx`. The public URL 404s. The smoke test stops requiring it. That page is an engineering runbook. It is public today only because the production exclude covers `development/**` and not `deployment/`.

### Encryption page

This page is part of `apps/dev-docs`, at `content/docs/development/data-classification.mdx` (the exact slug can match the folder's existing style). The text below is the page. It replaces the draft in `auth-research.md` where that draft still said the password hash is argon2id.

**Rule.** A PR that adds, removes, renames, or changes the meaning of a stored column updates this page in the same PR. A column that is not on the page is a bug. The check is review, not a generator. History snapshots follow the same list: if the page says a field is not copied, the migration does not copy it.

---

### Data classification and encryption

Aequitas stores accounting data in Cloudflare D1. D1 encrypts the database at rest with AES-256-GCM. Cloudflare holds those keys. That protects a lost disk. It does not hide a column from a person who can query the database, and it does not decide who is allowed to see a field. Application encryption is a second lock, used only where this page says so.

The API decides. A page may hide a value. The page is not the control.

**Classes**

- **Business record.** Company name, company address, company NPWP, NITKU, invoices, and journals. Stored as normal columns. Reports and tax exports read them directly.
- **Personal data.** A natural person's name, email, phone, address, individual NPWP, and NIK if a form ever collects it. Stored as normal columns so an invoice and a login lookup work. Masked in support, in logs, and in any export that is not the owner's full export or the document that must print the value.
- **Payment identifier.** A bank account number. Encrypted in the application with AES-256-GCM before it is written. The screen shows the last four digits from a separate column. Support never sees the full value.
- **Secret.** A password, a session token, or an invitation token. Only a hash is stored. The password is PBKDF2-HMAC-SHA256 at 100,000 iterations through WebCrypto, then HMAC-SHA256 with `AEQUITAS_PASSWORD_PEPPER` from Cloudflare Secrets Store. The row stores `algorithm` and `params_version`. 100,000 is below OWASP's 600,000. There is no second sign-in step. The pepper only stops offline guessing from a database copy. The failure counter, the 12-character minimum, the single session with its sign-in notice, and the audit trail are the other controls. They are not a claim that the hash meets that sheet. After the API Worker moves to Workers Paid, the next successful login rehashes that password to argon2id (`m=19456`, `t=2`, `p=1`) and retires the old row. Session and invitation tokens are SHA-256 only.
- **Not in this release.** No authenticator secret and no recovery code. `DATA_KEK` does not wrap either. If a second factor is added later, its secret is encrypted before it is stored, and this page is updated in that PR.

**Keys**

The data key for each encrypted value is random. `DATA_KEK` wraps that data key. `AEQUITAS_PASSWORD_PEPPER` is a separate 32-byte key and is not the data key. Both live in Cloudflare Secrets Store, in the account's one store, and the values are not in git. The owner copies each value into a password manager before it is saved, with the store id, the secret name, the version, and the date. Cloudflare will not show the value again.

Do not overwrite `DATA_KEK` or `AEQUITAS_PASSWORD_PEPPER` in place. Add a new versioned secret, and keep the old one bound until every row has moved. `DATA_KEK` re-wraps bank-number data keys on the next read. The pepper version is the one stored on the credential. `AEQUITAS_RESEND_API_KEY` may be replaced in place after a new Resend key is confirmed. Losing `DATA_KEK` makes bank numbers unreadable. Losing `AEQUITAS_PASSWORD_PEPPER` makes every current password check fail. There is no second copy in the database.

**What must stay out of history and logs**

History snapshots copy business records and personal data that the product already shows. They do not copy a password hash, a token, or a full bank account number. Logs do not contain NPWP, NIK, a bank number, a token, or a pepper. A support view masks tax identifiers and bank numbers, and it writes the audit receipt before it returns a row.

**What this page does not claim**

It does not claim that the books are stored in Indonesia. It does not claim that platform encryption by itself meets Permenkominfo 20/2016 Pasal 15 ayat (2). It does not claim a legal conclusion on cross-border transfer. It does not claim that PP 33/2026 has been read. Those points stay with counsel.

---

### What moves, what stays

Moves to `apps/dev-docs`:

- `content/docs/development/` (all 14 files, including `architecture.md`, the register, and the platform guide)
- `content/docs/deployment/workers.mdx`
- the encryption page above
- a short English home page that replaces the monorepo paragraph now on the public index

Stays in `apps/docs`:

- `content/docs/user-guide/` and both `meta.json` files
- `public/guide/` (the webp screenshots)
- `scripts/guide-shots*.json` and `scripts/capture-guide-shots.mjs`
- `src/lib/i18n.ts` and the locale layout behavior
- the public home page's "Open Documentation" link, which the smoke test looks for on the docs worker root (`apps/docs/src/app/(home)/page.tsx:8-9`)

`src/components/mermaid.tsx` is used by the guide flowcharts and can be used by specs. Copy that one file into `apps/dev-docs`. Do not create a shared package for a single component. If the copies drift, that is acceptable until a third app needs it.

Delete the production `development/**` exclude from `apps/docs/source.config.ts` once the folder is gone. The user app then publishes everything it contains, which is the guide.

Dev-docs `next.config.ts` keeps `assetPrefix: '/docs'` so its own assets resolve on its host. Set `images.unoptimized: true` if it serves local images. A separate host avoids the class of bugs where `/_next/image` was answered by the web Worker instead of the docs Worker.

Add `apps/dev-docs` to `pnpm-workspace.yaml`. Pin the same Next, Fumadocs, and Wrangler versions as `apps/docs/package.json`. Local dev stays port 3001 for the guide. Use port 3002 for the technical app.

### Build, release, and smoke

`release.yml` keeps building and deploying `aequitas-api`, `aequitas-docs`, and `aequitas-web`. It does not deploy `aequitas-dev-docs`. A product release then cannot publish the specs by adding a fourth deploy line without the Access gate. Deploy the technical worker from a separate workflow that is started by hand, and only after Access is confirmed on the hostname and the `aequitas team` group contains the owner's email.

`scripts/smoke-workers.sh`:

- Keep the public `/docs` and `/docs/id` checks, the guide asset check, and the docs-worker home page check for "Open Documentation".
- Change the public index assertion when the index description stops saying "Monorepo architecture and Cloudflare Workers runtime overview."
- Remove the assertion that `/docs/deployment/workers` contains "Aequitas runs on three Cloudflare Workers."
- Add `expect_missing` for `/docs/development` and `/docs/development/decision-register` on the public host.
- Do not fetch the private hostname from this script. An unauthenticated smoke check would either fail closed or tempt someone to open the host. An Access service token can be a later, separate check.

### The "every web change updates the docs" rule

| Change | Which app |
| --- | --- |
| Something a customer sees or does in `apps/web` | `apps/docs` user guide, both the English page and the `.id.mdx` page, in the same PR |
| A decision, API route, schema, or operator procedure | `apps/dev-docs`, English only, in the same PR. A schema change also updates the encryption page. |
| Both | Both apps in the same PR |

The rule does not become "update every doc app on every PR". A ledger bugfix that does not change a screen, a column, or a decision updates neither.

### Migration steps

1. Add `apps/dev-docs` by copying the docs app's config (`package.json` versions, `next.config.ts`, `wrangler.jsonc`, the `src/app/docs` route, `mermaid.tsx`). Leave out i18n, guide scripts, and `public/guide`.
2. Move `development/` and `deployment/workers.mdx` into the new app's `content/docs/`. Do not move `workers.id.mdx`. Add the encryption page from this part.
3. Remove those paths from `apps/docs`. Remove the `NODE_ENV` exclude. Point the public index at the user guide and drop the monorepo paragraph, or move that paragraph onto the technical home page.
4. Confirm internal `/docs/development/...` links still resolve on port 3002, and `/docs/user-guide/...` still resolve on port 3001 and on the public host.
5. Update `smoke-workers.sh` as above. Run it against a local or preview public worker before the production release.
6. Create the Access application, the group `aequitas team`, and put the owner's email in that group and no one else. Create the hostname. Set `workers_dev: false`. Deploy `aequitas-dev-docs` with the manual workflow. Confirm an email that is not in the group cannot read `/docs/development/decision-register`, and the owner's email can.
7. Leave the public `/docs/development` 404 in place. Do not add a redirect from the public site to the private host. A redirect would tell the world the private hostname.

`release.yml` is not edited to deploy this worker. Bookmarks to `localhost:3001/docs/development/...` move to port 3002. Production customer links under `/docs/user-guide` and `/docs/id/user-guide` stay.

## Part C. Financial architecture

The ledger code does not exist yet. `crates/core` and `crates/store` declare the modules and stop there (`crates/core/src/lib.rs:1-9`, `crates/store/src/lib.rs:1-9`). Each module file is a one-line description. `crates/core/Cargo.toml` has no dependencies. `crates/store/migrations/` is empty. The HTTP API still answers only the health check.

The rules that do exist are in the register and in P-01. D-04 says `architecture.md` is a proposal until a register row adopts it (`decision-register.md:13`). This section follows P-01, D-08, D-13, D-14, D-15, D-19, D-29, D-35 through D-40, and `configurable-rules.md`. Where `architecture.md` still shows foreign-currency columns or a hash chain, those are not adopted: D-07 defers hash chains (`decision-register.md:16`) and D-14 removes the FX columns (`decision-register.md:23`).

### Ledger model

A journal is double-entry. A draft can be edited. A posted entry cannot. Correcting it means a new posted entry that names the original as `reversal_of_entry_id`. Both rows stay in the sums. A reversal cannot itself be reversed, and an original has one posted reversal (`blocker-proposals.md:14`). That is the never-delete rule for the books (D-29). D-30 is the separate rule that an operator action affecting a customer is copied into that customer's audit trail. It does not, by itself, define the journal.

P-01 also fixes the shape of a post (`blocker-proposals.md:15`): at least two lines, each line has one positive side and a zero on the other side, the two sides match, and the totals fit in a 64-bit integer. Floats, fractional rupiah, inactive or group accounts, and a manual journal straight into accounts receivable or payable are rejected. The original document keeps a permanent `(company_id, source_type, source_id)` even after reversal.

Auth wraps this. The Worker loads the actor from the session. The posting batch rechecks the permission, the creator, the subscription, and the period before it promotes the draft. A support context cannot post. A suspended or ended company cannot post (D-27). The browser never sends `company_id` as the authority.

### Amounts

Posted amounts are whole Indonesian rupiah, stored as a signed 64-bit integer. One rupiah is the minor unit. D-08 sets the tax rounding that is already decided: half-up to the nearest rupiah, for a single-line document, and multi-line, discount, and negative exports stay blocked until official fixtures match (`decision-register.md:17`). P-01 says the check uses a 128-bit intermediate and a checked conversion back to 64-bit. During a tax calculation the rate stays a ratio of two integers. The quantization to whole rupiah happens once, at the step D-08 names. Currency is IDR only (D-14). Adding a second currency later is a new decision, not a nullable column left in the first migration.

### Periods, idempotency, and one D1

A period is one row per company, year, and month (D-19). Locking it blocks posting only. Drafts in a locked month stay allowed (D-13). The lock is an append-only event. Reopening writes another event. Drafts carry `row_version`. A save that lost the race returns 409. Posted headers and lines are immutable. Report checkpoints are a cache rebuilt from posted lines. If the cache disagrees with the sum, the sum wins (D-15).

Every post has an idempotency key scoped to the company, plus a hash of the canonical payload. An exact retry returns the committed result. The same key with a different payload returns 409. Authorization is checked again before the replay is returned.

D1 runs one `batch()` as one transaction. A zero-row `UPDATE` is not an error, so a compare-and-swap that matched nothing must be followed by a check that aborts the batch. The batch has to finish inside D1's 30-second query limit. On Free it also has to stay inside 50 queries per invocation, not the Paid 1,000. One posted journal is one batch: idempotency lookup, period check, draft version check, sequence allocation, status promotion, and the audit insert. That shape fits in 50 if it is not unrolled into a query per line. Count the statements in the posting PR. Do not discover the cap in production.

One shared database. Company scope is `company_id` on every row and in every query. Posting has to see the membership, the period, the rule release, and the journal in one batch. A database per company splits that batch. Read replicas stay off. A stale replica on a seat check or a post is a double-sell or a double-post, and this product is Indonesia-only, so there is no second region to serve. Turn replicas on only after a measured read queue, and only for a report route that can tolerate it. That is not this release.

Configurable rules and reproducibility are unchanged from the previous proposal: pin the rule version on the posted row, do not rewrite a filed period, and do not add a hash chain (D-07, D-35, D-36).

## Part D. Security, consolidated

The checklist is OWASP ASVS 5.0.0 (May 2025), Level 2, used as a design list. This proposal does not claim a certification. V17 WebRTC does not apply. V9 Self-contained Tokens and V10 OAuth and OIDC do not apply while there is no JWT and no social login.

| Chapter | What this design does |
| --- | --- |
| V1 Encoding and Sanitization | SQL uses bound parameters. HTML in the docs apps is MDX, not raw customer HTML. Journal memos are stored as text and encoded on output. |
| V2 Validation and Business Logic | Core rejects unbalanced, fractional, non-IDR, and wrong-permission posts. The batch repeats the check. |
| V3 Web Frontend Security | Cookie flags from Part A. CSP is tightened after the known theme inline script is accounted for. |
| V4 API and Web Service | JSON API under `/api`. Mutations are POST. Auth errors do not reveal another company's rows. |
| V5 File Handling | No file upload in the auth release. |
| V6 Authentication | Operator-issued accounts, PBKDF2 at 100,000 plus a pepper, password only, forgot-password link, operator setup link, no recovery codes. D-32 is deferred. This is a known gap against a second-factor control. |
| V7 Session Management | Opaque hashed token, one active session, 2 hours idle, 12 hours absolute, revocation on the next request. |
| V8 Authorization | Named permissions, the `owner` role, creator, period, subscription, support grant. Enforced in the API and again in the batch. No owner flag. |
| V11 Cryptography | AES-256-GCM for bank numbers only. SHA-256 for tokens. HMAC-SHA256 pepper. No homemade cipher. Argon2id waits for Paid. |
| V12 Secure Communication | TLS at the edge. D1 in transit is TLS. |
| V13 Configuration | App secrets in Cloudflare Secrets Store, not git. The deploy token stays in GitHub and is not one of those secrets. The private docs app is a different worker, and `release.yml` does not deploy it. |
| V14 Data Protection | The field list is the dev-docs page. D-31 stays with counsel for retention and transfer. |
| V15 Secure Coding and Architecture | Trust boundary is the Worker. |
| V16 Security Logging and Error Handling | Platform audit and customer audit. Errors return a stable code, not a SQL string. |

Headers, supply chain, and logging are unchanged in intent. Request logs carry `request_id`, route, status, and duration. They do not carry passwords, cookies, invitation tokens, bank numbers, the pepper, or full NPWP. `DATA_KEK`, `AEQUITAS_PASSWORD_PEPPER`, and `AEQUITAS_RESEND_API_KEY` are Secrets Store secrets. They are not copied into GitHub. The GitHub Actions token only needs Secrets Store Edit so a deploy can bind them, and the log must not print the values.

`release.yml` already installs with `pnpm install --frozen-lockfile` and pins `worker-build` 0.8.7. Add `pnpm audit` and `cargo deny` when the first auth dependency lands. The pepper path needs no new crate. WebCrypto is the platform.

### Backups

D1 Time Travel on Free keeps 7 days, and 30 days on Paid (`https://developers.cloudflare.com/d1/platform/limits/`). While this account is Free, the operational undo is 7 days. It is not the ten-year archive. `accounts-access-history.md:117` already requires a separate encrypted backup of D1, of private files, and of the keys those files need. That backup has to include `DATA_KEK` and `AEQUITAS_PASSWORD_PEPPER`, which are not inside the D1 snapshot. A restore that has the rows and not the keys cannot read bank numbers or check passwords. Run an isolated restore once the first real company exists. A Time Travel restore of production is a manual operator action, audited, and limited by Cloudflare to 10 restores per 10 minutes per database.

### Incident response

1. Detect from `platform_audit`, from Cloudflare error 1102, from error 1027 (the Free daily request cap), and from D1's overloaded error.
2. Contain by revoking the affected sessions, suspending the company if the books are at risk, and adding `DATA_KEK_V2` in Secrets Store so new wraps use the new key. Do not overwrite the old key. Old wraps are re-wrapped on read. Add `AEQUITAS_PASSWORD_PEPPER_V2` the same way. Do not overwrite the pepper, or every login fails. Replace `AEQUITAS_RESEND_API_KEY` in place only after a new Resend key works, then revoke the old key at Resend. Rotate the Cloudflare API token in GitHub if the CI secret leaked. That token is not in Secrets Store.
3. Recover from Time Travel when the damage is inside the 7-day Free window, or from the independent backup when it is not. Compare the ledger totals before opening the company again. Restore the keys from the password manager before declaring the data readable.
4. Tell the affected person in writing within 3 × 24 hours of becoming aware of a personal-data protection failure (UU PDP Pasal 46). Also notify the lembaga within that same clock once counsel has named it. This proposal does not invent the regulator's address. The research that read Pasal 46 did not verify that the lembaga is operating.

The incident mailbox is the operator alert address until a second address is chosen.

### Indonesian personal-data law

`accounts-access-history.md:113` already records what was read in UU 27/2022: access and correction, a legal-obligation basis, ending processing, and cross-border transfer. It also says the customer is likely the controller of the books and Aequitas is likely the processor, and that this reading needs counsel. D-31 is still open (`decision-register.md:40`).

This proposal does add the Pasal 46 clock of 3 × 24 hours, because that article was read and the user asked for it in the procedure. It does not add a lawful basis for each field, a hosting-location claim, or a reading of PP 33/2026. Those stay open. The engineering that is safe to build now is: collect only the fields the screens use, keep credentials out of exports, mask tax ids and bank numbers in support, encrypt bank numbers, and give the owner the export D-27 requires.

## Part E. Post-quantum readiness

No extra post-quantum code. Cloudflare's visitor-to-edge TLS 1.3 offers the hybrid key agreement X25519MLKEM768 when the browser does (`https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-cloudflare-products/`, read for the previous draft on 2026-12-08). This proposal did not run a handshake against `aequitas.andresholivin.tech`. Signatures on that hop are not post-quantum yet. The Worker-to-D1 hop is Cloudflare's internal network, and a second cipher in the Worker would still cross it.

AES-256-GCM and SHA-256 stay. A stored row names its algorithm: `algorithm` and `params_version` on passwords, `kek_version` on wrapped data keys. Passkeys stay deferred. Do not add an ML-KEM or ML-DSA crate. Revisit the internal D1 hop when Cloudflare marks that row done, and revisit passkeys when a browser WebAuthn ML-DSA algorithm is something we can test.

## Part F. Free-plan limits

Numbers below were re-read against the Workers limits page, `dateModified` 2026-11-25, on 2026-12-08 ([limits](https://developers.cloudflare.com/workers/platform/limits/)). D1 figures are the ones already cited in the previous draft from the D1 limits and pricing pages the same day. Prices, where they appear, are the previous draft's reading of the pricing page, not a new quote.

### Workers

| Limit | Free, which is this account | Paid, later |
| --- | --- | --- |
| CPU per HTTP request | 10 ms, with the documented grace for an infrequent overrun | 5 min maximum, 30 s unless `limits.cpu_ms` is set. This account rejected `cpu_ms` with error 100328. |
| Requests | 100,000 per day for the account, reset at midnight UTC. Over the cap is error 1027. | The limits page lists no hard daily cap. Included amounts are on the pricing page. |
| Memory per isolate | 128 MB | 128 MB |
| Worker size | 64 MiB uncompressed | Same |
| Subrequests | 50 external per request, 1,000 to Cloudflare services | 10,000 by default |
| Environment variables | 64 per Worker, secrets and text combined, 5 KB each | 128, 5 KB |
| Startup time | 1 s | 1 s |

The 100,000 requests per day are shared by every Worker on the account. `aequitas-web`, `aequitas-docs`, and `aequitas-api` spend the same budget. The old arithmetic of about 440,000 API requests a month is about 20,000 API requests on a working day, which fits. It does not include page views or the public docs. A busy public day can spend the cap by itself. When it is spent, a route that fails closed returns 1027, and a route that fails open bypasses the Worker. The API must fail closed. A bypassed login Worker is not a login. The current route's fail mode was not read on 2026-12-08.

The throwaway bundle was 246.74 KiB uncompressed, startup 2 ms. That was a bench with argon2 linked, not `aequitas-api`. The API auth PR that does not link argon2 should be smaller. Record the API bundle size on PR 3 anyway. The 64 MiB cap is not the constraint. The 1 second startup cap was not close on the bench.

### CPU of the routes, not only login

| Work | Likely over 10 ms on Free? | Evidence |
| --- | --- | --- |
| `POST /api/login`, `POST /api/step-up`, password set, password confirm, invitation accept that sets a password | Yes. Every sample was over. | Median 22 ms, max 46 ms, 20/20 HTTP 200 in the spaced run. The grace held for this sample, including 15 back-to-back login calls. Step-up is the same KDF, and it is the only one on that request. |
| argon2id at `m=19456`, `t=2`, `p=1` | Yes, and a tight burst is killed. | Median 50.5 ms, max 106 ms. Spaced calls returned 200. Back-to-back calls returned 1102 after seven successes. Do not ship this call on Free. |
| PBKDF2 at 600,000 | The platform refuses it. CPU was 0–3 ms because the check failed first. | Exact error quoted in Part A. |
| Health, session load, company switch, a normal post | Unlikely, if the work is a short D1 batch. Waiting on D1 is not CPU. | Not measured. The posting PR should tail one post on the Free Worker before it is called done. |
| A report or export that sums many lines in Wasm, or builds a large file in the isolate | Yes, once the row count grows. | Not measured. Do the sum in SQL. Do not walk every journal line in the Worker on each page view. |
| Sending mail | The Resend `fetch` does not count as CPU. Building the JSON is small. | Not measured. One external subrequest, inside the Free cap of 50. |

Flag for the build: the password routes are the ones that already exceed 10 ms on every call. They worked in this sample. They are the routes to watch for 1102. Do not add a second CPU-heavy step to the same request. One password KDF per request.

### D1 on Free

| Limit | Free |
| --- | --- |
| Database size | 500 MB |
| Databases per account | 10 |
| Rows read | 5 million per day |
| Rows written | 100,000 per day |
| Queries per invocation | 50 |
| Query duration, including a batch | 30 s |
| Row, string, or blob | 2 MB |
| Time Travel | 7 days |

One database, replicas off, as Part C says. The old 100-company sketch (200 journals a company a month, a handful of rows written each) is on the order of a few hundred thousand row writes a month. An even month stays under 100,000 writes a day. A single day where many companies post at once can hit that cap. That is arithmetic from the old assumption, not a measurement. Paginate reports. Keep the posting batch under 50 statements. 5 million row reads a day is the other daily cliff, and an unindexed list will spend it.

Time Travel's 7 days is not UU KUP's 10 years. The backup in Part D is the archive path. Do not describe Free Time Travel as the statutory copy.

### What Paid changes, later

Paid is not this design. When it happens, it is a separate step: `limits.cpu_ms` of 30000, argon2id rehash on next login, a longer Time Travel window, and a fresh look at Cloudflare Email Sending. The permission model, the pepper, password-only sign-in, the session clocks, and the one shared database do not wait for that step and do not get rewritten by it. A second factor, if it is turned on before the first real customer, is its own small addition. It is not this Paid step.

## Decisions still open

Settled choices are not listed here. They are the body of this proposal. What follows still needs a person, and each item has a recommendation.

1. **Re-enable a second factor before the first real customer.**
   - Recommendation: do it before the first real customer. Password-only at 100,000 iterations is below OWASP's 600,000, and a guessed password is a full sign-in. Prefer an authenticator app (TOTP). The alternative is an email code through Resend, which is already the mail path and is weaker because the inbox is the same channel as the password-reset link. Do not build either in this release. When one is chosen, add `mfa_factors` in a new migration and the session status `pending_second_factor`. The cookie and the credential columns stay as they are.

2. **Does D1's disk encryption satisfy Permenkominfo 20/2016 Pasal 15 ayat (2) for the columns left in plaintext?**
   - Recommendation: do not expand application encryption past bank account numbers until counsel writes an opinion. Invoices and the owner's export have to stay readable. The opinion is required before the first real customer, because history is append-only.

3. **Cross-border transfer, and PP 33/2026.**
   - Recommendation: do not claim the books are in Indonesia. Counsel reads UU PDP Pasal 56 against this hosting, and reads PP 33/2026 from the State Gazette before 16 January 2027. Firm alerts are not the regulation. This proposal did not read the gazette.

4. **UU KUP and 10-year retention. This is the rest of D-31.**
   - Recommendation: the owner's export is the customer's copy. Before the first real company, also keep an encrypted backup of D1 and of `DATA_KEK` and `AEQUITAS_PASSWORD_PEPPER`, in a place the owner can produce the books from in Indonesia. Free Time Travel at 7 days is not that backup.

5. **Who receives the Pasal 46 notice besides the affected person?**
   - Recommendation: notify the affected person within 3 × 24 hours. Counsel names the lembaga before the first customer. Do not invent the address. The clock itself is not optional.

6. **Who is the controller (UU PDP Pasal 31)?**
   - Recommendation: the customer controls the books. Aequitas controls login data and processes the books on the customer's instructions. Write that in the launch note before the first processing record.

7. **Private-scope PSE registration.**
   - Recommendation: counsel decides, before public launch, whether PP 71 Pasal 6 and Permenkominfo 5/2020 require it. Not a blocker for writing the auth code.

8. **A data-protection impact assessment (UU PDP Pasal 34).**
   - Recommendation: ask counsel before the first real customer if any processing is specific personal data or otherwise high risk. Do not skip the question because the field list is short.

9. **History snapshot allowlist, and NIK.**
   - Recommendation: do not collect NIK in v1 unless a form must print it. History copies business records and the personal data the product already shows. It never copies a password hash, a token, or a full bank account number. Put the allowlist on the encryption page before the first snapshot migration.

10. **Login failure numbers.**
   - Recommendation: keep the D1 counter at 10 failures per email per hour. Add a zone WAF rule at 5 requests per minute per IP only if this zone's plan includes it and the rule fails closed. The D1 counter is the control either way. Confirm the numbers in the PR that adds the counter. They were not measured.

## Assumptions

- The register text wins over the demo when they disagree, except D-32. This proposal defers MFA. That is a register edit to "MFA deferred", and it is a known risk, not a silent override.
- The first operator is seeded by hand. There is no self-serve operator signup.
- One operator alert mailbox is enough until a second operator exists. The address is not a secret and is not put in Secrets Store.
- Email delivery is not inside the D1 batch. The invitation row commits first. A failed send leaves a link the operator can resend.
- The web UI defaults to Indonesian and can be switched to English per person. The books and official tax terms stay Indonesian. Routes, table names, and JSON fields stay English (D-23).
- The 100-company sketch is arithmetic, not an invoice.
- No TLS handshake was run against `aequitas.andresholivin.tech`.
- ASVS 5.0.0 is a chapter checklist. This document does not claim Level 2.
- Cloudflare Access was not turned on as of 2026-12-08. The group name is decided. The application is not created.
- Secrets Store was not given new Aequitas secrets as of 2026-12-08. The account already had `default_secrets_store`. The quota call and the store list were read-only. `get()` was not called from a Worker. The binding shape is from `worker` 0.8.7 and from the docs read on 2026-12-08.
- The CPU numbers are from `wrangler tail` on one throwaway Worker, 20 spaced calls per route, plus one tight burst. They are not a month of production logins.

## What remains

The register rows named below were updated on 2026-12-09. Implementation starts at PR 1, which adds the D1 binding and does not apply a schema migration. This document does not authorize a production deploy. The throwaway benchmark Worker is already gone.

## Register edits applied on 2026-12-09

- **D-22.** Replace the Better Auth recommendation with the custom Rust access module.
- **D-12.** The customer role list is `owner`, `manager`, `preparer`, `reviewer`, `closer`, and `auditor`. `admin` is renamed to `manager`. Call sites still check permission names.
- **D-26.** Change the row to "Business owner is a distinct role." The role is `owner`, not a manager with a flag. Exactly one active `owner` per company. The platform role is `platform_owner` only.
- **D-32.** Change the row to "MFA deferred". The current row requires a second step for the operator, the owner, and every Admin. That Admin role is now `manager`, and this release has no second step for anyone, including the manager. Record that as a known risk: a guessed password is a full sign-in. The open decision is to add an authenticator app, or an email code through Resend, before the first real customer.
- **D-31.** Resend is a subprocessor. The retention, the 10-year question, and the cross-border basis stay open.
