---
title: Accounts, support access and record history
description: Provisioning, company entitlements, customer-granted support, versioned records and retained exports.
---

The [Decision Register](/dev-docs/development/decision-register) records D-25 through D-34. The [platform administration guide](/dev-docs/development/platform-administration) covers the operator workflow. Where this page puts the business owner on an Admin membership, names an Admin role, or requires MFA, the [access architecture](/dev-docs/development/auth-architecture) (2026-12-09) wins: owner is its own role, admin is manager, and MFA is deferred.

## Accounts and tenancy

The Aequitas operator alone provisions companies and logins. Disable public sign-up in the UI, identity provider and API. The landing pages at `/` and `/en` offer sign-in via `/login`, explain that Aequitas creates subscriber accounts, and display the localized **Permintaan akses segera hadir** (Access requests coming soon) and **Harga segera hadir** (Pricing coming soon) messages. `/register` returns 404. `/onboarding` configures accounting for an already provisioned company. The customer cannot create a company from `/companies`.

Use one verified identity per person, one membership per company and person, and exactly one designated owner on an active Admin membership. Create a paid company's pending owner assignment with the company. Issue a single-use, expiring link to `/invitation` (**Aktifkan akun**, Activate account). A new user sets their own credentials. An existing user authenticates as the assigned identity and accepts the company membership. An email match alone grants no access. A replacement link invalidates the previous one.

| Principal | Authority |
| --- | --- |
| Platform operator | Separate identity for provisioning, service metadata, billing state and platform audit. Reads books only in a support context on the current operator login. |
| **Pemilik bisnis** (Business owner) | Admin membership with exclusive authority to request additional logins, grant support, initiate transfer and obtain full exports. Can change compatible roles, deactivate or reactivate company memberships and revoke company sessions. |
| Other Admin | Manages the chart, settings and ordinary memberships within permission, with privileged changes reported to the owner. Cannot modify the owner, designate an owner, provision logins or elevate their own roles. |
| **Penyusun**, **Peninjau**, **Penutup Buku** (Preparer, Reviewer, Closer) | Preparer drafts. Reviewer posts eligible drafts. Closer locks or reopens months and posts eligible system VAT settlements. Ordinary posting still needs Reviewer. Use compatible roles on the active membership (D-12). Compare drafter and poster by person. D-18 starts off and marks each self-approved post under an audited Admin override. Ownership grants no posting exception. |
| **Auditor** | Standalone read-only role with ordinary report exports. Full company archives are reserved to the owner. |

On `/settings/users`, the owner uses **Minta akun baru** (Request new account) with work email, requested roles and purpose. Allow one pending request per company and normalized email. Only the operator can access the **Permintaan akun** (Account requests) queue at `/admin/requests`. The operator verifies the request, fulfills it by issuing the company-specific link or declines with a reason. Show **Menunggu**, **Dipenuhi**, **Ditolak** and **Ditarik** (Pending, Fulfilled, Declined and Withdrawn). Track delivery and acceptance separately from fulfillment. Keep other companies' account information private.

Deactivation preserves the member ID and attribution and immediately revokes that company's context and the authority to finish its pending work. Other company contexts on the same device session remain. Reactivation requires explicit roles, a free seat and fresh authentication. Deactivation also cancels a pending ownership transfer to that member. The API and screen rules are in the [access architecture](/dev-docs/development/auth-architecture). Record the reason for role and membership changes. An access change revokes only the affected company context.

Only the current owner can start **Alihkan kepemilikan** (Transfer ownership) on `/companies/[id]`, with step-up MFA and a reason. An active successor must accept with MFA. In one guarded write, assign the successor as Admin and owner, revoke support grants, and deactivate the outgoing membership by default. Protect the sole owner from demotion or deactivation outside transfer. Operator-led recovery when the owner is unavailable is unsupported. Handle disputes manually outside the app.

### Seats

Count active named logins as seats per company, including active Auditors, until pricing is settled. Deactivated memberships free a seat. Show seat usage at `/companies/[id]` and `/settings/users`, for example **Kursi: 4 dari 5 terpakai** (Seats: 4 of 5 in use). **Minta akun baru** explains that an additional seat may change the bill and shows **Harga segera hadir**. At `/admin/customers/[id]`, show seat usage and allow the operator to change the limit with a reason. Audit the change. Check capacity atomically when an invitation is accepted and when a membership is reactivated. With no free seat, a pending invitation cannot be accepted. The page shows **Kursi penuh** (Seats full) until a seat is freed or the limit is raised.

Derive company scope from verified membership on each request, job and download. Apply D-02 composite tenant keys, tenant-prefixed private storage and authorization on referenced objects. Switching company replaces membership context and clears cached company data.

## Subscription lifecycle

Apply entitlement per company. A signed-in person can still open another eligible company. Create companies **Aktif** after payment, with no trial. Every state preserves ordinary role checks, and posting also requires an open period and normal validation.

| State | Entry and reads | Writes and exports |
| --- | --- | --- |
| **Aktif** (Active) | Active members with role-scoped access. | Normal work and role-scoped exports. The owner can obtain a full export. |
| **Lewat jatuh tempo** (Past due) | Same access with a warning banner showing the grace deadline. | Normal work and exports during the 7-day grace period. |
| **Ditangguhkan** (Suspended) | Only the owner and active Auditors enter. Authorized book reads and audit reads stay available. | Block accounting writes and posting, including queued jobs. The owner can obtain a full export. Security revocation and privacy handling stay available. Membership changes, ownership transfer and support consent or requests are disabled. |
| **Berakhir** (Ended) | After the effective cancellation date, only the owner can enter. | The owner's export portal and audit reads only, through the applicable retention period. Books are closed to interactive access and posting. Membership changes, ownership transfer and support consent or requests are disabled. |

The operator records missed payment and settlement. Settlement during grace returns the company to Active. Grace expiry suspends it. The operator may suspend with cause and reactivate after verification. Cancellation records an effective date and takes effect then. Re-contracting a retained company requires explicit operator action, preserving its ID, history and former contract interval. Capture the customer's cancellation request as evidence. A named service principal executes scheduled transitions with the expected current state and an idempotency key.

Store old and new state, actor, reason, effective and recorded times, evidence reference and request ID. Mirror the event in the customer audit trail and notify the owner before deadlines and on transition. Recheck entitlement when committing a write and delivering an export. On suspension or exit, invalidate pending support requests and active grants. Support requests, approval, entry and each read require **Aktif** or **Lewat jatuh tempo**. After verified reactivation, support requires fresh consent. Retention and legal holds run independently of subscription and final payment. Make no assurance about archive custody, hosting location or subprocessors while that launch decision is open.

## Customer-granted support access

The operator requests **Minta akses dukungan** (Request support access) from `/admin/customers/[id]` with one module, a reason, an issue reference and a duration. Notify the owner in `/notifications` and by email linking to the signed-in company page. The **Akses dukungan** (Support access) panel on `/companies/[id]` shows the requester, records and operations covered, and proposed expiry. The owner can approve, narrow and approve, or decline. An unanswered request expires after 48 hours. The owner can also use **Beri akses dukungan** (Grant support access) to choose the named operator and scope proactively. Confirm a grant with step-up MFA.

Bind consent to the company, named operator, allowed resources and expiry. The operator enters a support context bound to the current operator login, not a second device session. Grant read-only access to one area (journals, sales, purchases, bank or tax). An optional record selector can narrow that grant to specific records. Request, approval, entry and each read require **Aktif** or **Lewat jatuh tempo**. Suspension or exit invalidates pending requests and active grants. Verified reactivation does not restore a grant; support needs fresh consent. Default to 1 hour and cap at 24 hours. Mask tax IDs and bank numbers. Exclude downloads, exports, attachments, user administration, billing and all writes. For an attachment issue, a separately agreed redacted sample can be supplied with its own retention period.

Check authoritative grant state on every request, including lists, counts, history and linked records. Prohibit impersonation, inherited membership, permanent grants, extensions without fresh consent and emergency bypass. Show **Akses dukungan aktif** (Support access active), the operator and expiry on the owner's company page and in the operator's support context. **Cabut akses** (Revoke access) ends that support context and denies later reads immediately. Expiry applies even if a notification fails.

Commit a customer audit receipt before releasing each view. Include grant ID, actor, time, module, action, displayed record IDs and versions (including list pages), result and request ID. Log only safe structured search criteria. Deny display if receipt creation fails. Disable support caching, prefetch and offline access. Link the request, decision, first use, views, revocation and expiry in `/audit`. Notify both parties on start and termination, with an end summary and receipt link.

Separate operator permissions from database, deployment, backup and key privileges. Restrict and independently log infrastructure access. Protection against an unrestricted hosting operator would require a separate trust decision, such as customer-controlled keys.

## Live company audit

`GET /api/companies/:company/audit` uses the active customer membership and book-read role in the same D1 read batch as the events. Read access uses the subscription policy for audit. The query joins actor names and resolves a readable `target_label` in the same SELECT, scoped by company: member name or email for a role change, journal number or draft for a journal, account code and name, contact name, or month and year for a period (`locale=en` selects English month names and "Draft"); an unknown action or unresolved target shows the first 8 characters of `target`. It returns only time, actor, action, target, target_label and reason with the row ID. The indexed `(company_id, at, id)` order is descending by time and ID. Send the previous response's `next` as `before` for older rows. The default page size is 50 and the maximum is 100.

The member role editor submits the proposed role set with a reason and the membership version recorded when the editor opened. It disables the current user’s row. A version mismatch returns 409 and reloads the member list. The versioned membership write, role changes, and one `membership_roles` customer audit event run together. The event stores the old and new roles and the reason.

## Record versions and audit

Ordinary product workflows preserve saved records and attribution.

| Record | Lifecycle |
| --- | --- |
| Accounts and contacts | Archive to remove from new-entry pickers. Keep stable IDs and dated revisions. Reactivate a still-valid master with a new revision. |
| Users, roles, settings and tax rules | Deactivate memberships, end-date grants and supersede settings or rules. Preserve actor IDs, and record effective dates separately from recording times. Posted snapshots retain original labels and rule versions (D-16). Keep credentials, tokens, recovery codes and MFA seeds out of snapshots. |
| Drafts and lines | Version on save. A Preparer can discard their own unposted draft by changing its status, with no ledger effect. Removing a saved line retires its ID and increments the parent version. Apply this lifecycle to P-01's draft-line deletion examples. Unsaved edits are outside history. |
| Posted journals and sources | Keep headers and lines immutable. Correct with an authorized linked reversal in an open period, then a new posting if needed. Preserve the voided source, permanent source uniqueness and the full correction chain under P-01. |
| Documents and attachments | Keep private immutable object versions and digests. Supersede or withdraw links with a reason and retain originals under their schedule. Scan in staging, verify the object before publishing its versioned reference, retry safely and expire unreferenced staging objects. |
| Bank statement lines | Preserve the original file, import ID, row and fingerprint. Reference the original for duplicates. Exclude errors with a reason, link corrected imports and append match or unmatch decisions. Preserve source amounts. |
| Tax documents | Edit working drafts. Keep issued or exported facts immutable under P-03. Append review, DJP, credit and reporting events. Link replacements and record cancellation evidence. Preserve filed versions, source assignments and receipts. |
| Monthly period locks | Append lock and reopen events with actor, evidence and reason. Derive state from the latest transition and preserve prior closes. D-13 allows drafts in locked months where company entitlement permits writes. D-15 report checkpoints remain rebuildable. |

### Version contract

Keep typed current tables plus one append-only snapshot per committed mutable revision. Use allowlisted snapshots to reconstruct an exact historical value without replaying every change. Keep typed posted journal and tax facts authoritative, and reference those from history. Views and exports add audit events only.

Store `company_id`, `entity_type`, `entity_id`, `version_no`, `valid_from` (UTC server recording time), ordered commit sequence, action, `actor_kind`, `actor_id`, membership ID or operator and grant IDs as applicable, `request_id`, nullable reason and evidence reference, `snapshot_schema_version`, and either `after_snapshot` or a typed immutable fact reference. Record the creator and first version at insert. The previous snapshot provides the prior value and the next revision determines the end of validity. Record business-effective dates separately where relevant.

Enforce unique company/entity type/entity ID/version and index by tenant/record/version and tenant/recording time/sequence. A generic target needs an enforced tenant-scoped typed parent through a registry or per-type guard (P-02). Use protected references for identifying fields.

### Commit protocol

Rust validates domain rules and submits one D1 batch to the same database. Recheck membership, entitlement, current version and workflow guards inside the batch. Update current rows only at the expected `row_version`, increment it, and insert corresponding versions and audit events. For line changes, guard the parent and associate all line revisions with the same command. Use P-01's failing CHECK guard to abort a zero-row compare-and-swap. Return HTTP 409 with the current version so the user can compare. Use a unique tenant/command idempotency key and payload digest for safe retries. Reject reuse with different input. An audit insertion failure rolls back the batch. [D1 batch semantics](https://developers.cloudflare.com/d1/worker-api/d1-database/)

Protect history and audit tables with separate `BEFORE UPDATE` and `BEFORE DELETE` triggers that execute `RAISE(ABORT, 'immutable history')`. Block ordinary physical deletion of business rows and forbid `REPLACE` or upserts that replace identities. Keep existing posted and fact triggers. [SQLite trigger semantics](https://www.sqlite.org/lang_createtrigger.html)

### Audit for two audiences

Keep platform audit in a distinct access-controlled table. For customer-affecting provisioning, access, ownership and subscription commands, write a customer-safe event in the same transaction with the same action ID. **Jejak Audit** (Audit Trail) at `/audit` shows the actor, impact and customer-safe evidence, with filters for access, membership, subscription, history and exports. Keep private service and billing evidence in platform audit. Platform-only activity stays there. If stores later split, use a transactional outbox with idempotent delivery, and still commit each customer-side support receipt before releasing book data.

Require a short reason for archiving, withdrawing, voiding or discarding saved work, exclusion or unmatching, reversal, reopening, restoring, role or membership changes, ownership transfer, D-18 changes and use, privileged access, subscription overrides, retention holds and privacy dispositions. Capture system reasons for scheduled expiry and billing deadlines. Record structured metadata for ordinary saves and views. Keep sensitive case details in restricted evidence.

### History in the product

History, as-of and eligible restore behavior are owner-decided (D-29). The snapshot storage above is an engineering recommendation.

Every detail view, including settings and membership rows, has **Riwayat** (History). Show creation, actor, local time and zone, action, reason and field-level old and new values. Apply current authorization and masking to history. An address change from v2 to v3 leaves earlier posted invoice evidence intact.

**Lihat per tanggal** (View as of date) takes a date and time in WIB and selects the last commit at that instant, using commit sequence for ties. Show recording time separately from transaction date. Before creation, show that the record did not yet exist. For migrated records, mark the baseline and earliest known history.

**Pulihkan sebagai versi baru** (Restore as a new version) previews a diff for an editable master or eligible draft. Require a reason and source version and check current roles, references and row version before appending the next version. An eligible draft restore has no ledger effect. A period lock blocks posting (D-13) and does not block that restore. Use dedicated workflows for membership grants, period reopening and posted corrections. Erased personal data stays erased.

Version saved changes only. Reuse immutable attachment objects and version large records by header and changed line within one commit. Track bytes, versions, support views and index growth per tenant. At 1 KB per revision, a million revisions take roughly 1 GB before indexes and backups. Plan tenant partitioning or verifiable cold storage before limits, with discoverable and exportable history. D-07 defers hash chains. Database triggers and backups protect ordinary writes. Independent tamper evidence would require ordered canonical events and signed checkpoints anchored outside operator write control. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

## Retention, privacy, backups and exit

D-31 is an engineering recommendation pending Indonesian legal review. **Confirmed** refers to the statutory text. **Likely** identifies a proposed application.

- **Confirmed.** UU KUP Art. 28(11) requires taxpayers to keep books, underlying records and related documents, including electronic processing results, for ten years in Indonesia at the statutory taxpayer location. UU 8/1997 Art. 11(1) counts ten years from the end of the relevant financial year for specified company financial records. Cancellation does not restart the clock. [DJP, UU KUP Art. 28](https://www.pajak.go.id/sites/default/files/2021-11/SDSN%20UU%20KUP%20stdtd%20UU%20HPP.pdf#page=47) · [DJP, UU 8/1997](https://www.pajak.go.id/id/peraturan/6GlVepndoV-8-tahun-1997)
- **Confirmed.** UU PDP Arts. 6 and 8 cover correction and requests to end processing, erase or destroy data. Art. 20 covers legal obligation as a basis for processing. Arts. 42–45 govern ending processing, deletion, destruction and notice. Arts. 51 and 56 address processor instructions and cross-border transfers. Evaluate the lawful basis for each data class. [Official text of UU 27/2022](https://peraturan.go.id/files/Salinan%2BUU%2BNomor%2B27%2BTahun%2B2022.pdf#page=1)
- **Likely.** Treat the customer as controller of the books and Aequitas as processor under instructions, with separate operator purposes for billing and account security. For a financial year ending 31 December 2026, schedule qualifying evidence through 31 December 2036, subject to longer documented holds. Keep indispensable identifiers and originals under restricted access, and version corrections prospectively. Verify requesters, classify fields by purpose, remove unnecessary profile and support data, and record and notify the outcome, including the basis and review date for retained fields. Use shorter schedules for operational data where appropriate.
- **Likely.** Keep identifiers and sensitive historical values in protected payloads encrypted with independently disposable retention-unit keys stored apart from backups. Use opaque references in audit, indexes and logs. At expiry and hold release, inventory copies, destroy eligible keys, objects and mappings, and retain nonidentifying structural history and a disposition receipt where lawful. Check free text, attachments, exports, old backups and indirect identification. Pseudonymous IDs can still identify people. Destroy remaining identifying data without a lawful basis through the controlled process and replay disposition records before reopening a restored system. Obtain legal confirmation of the destruction method and schedules.

Use independent encrypted backups of D1, private files and keys needed for retained material, aligned to a common recovery checkpoint. Run an isolated restore and compare ledger totals, version counts, attachment digests and privacy dispositions. Use D1 Time Travel for short-term operational recovery. [Cloudflare Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

At each authorized subscription state, offer the owner **Ekspor lengkap** (Full export) for the selected company at a single commit boundary. Include readable reports and CSV, versioned machine-readable records and audit receipts, original attachments, reference IDs, schema description and a checksum manifest. Exclude credentials and private platform records. Require step-up MFA, audit generation and download, expire delivery links and notify the owner. Record an exit delivery receipt. The customer's copies need their own retention and disposal controls.

**Open launch decision.** Retention, custody and destruction need counsel before launch. Confirm the Indonesian archive, hosting location and subprocessors, including delivery to the taxpayer and the locations and subprocessors for database, objects, backups, email and support. D1 placement hints provide no location guarantee. Make no assurances until counsel confirms them. [Cloudflare D1 data location](https://developers.cloudflare.com/d1/configuration/data-location/)

## Privileged security and billing

Require **Autentikasi dua langkah** (Two-step authentication) at `/profile` for the operator, owner and all Admins. Require step-up for support consent, transfer and full export. When access to a company changes, revoke only that company's context. A new device sign-in replaces every context on the previous device session. Prohibit customer impersonation.

### Single active session

One authenticated device session exists per login, for the operator and every customer login, including Auditors. Company memberships and support access are subordinate contexts of that session. Before sign-in at `/login`, show **Masuk di sini akan mengeluarkan sesi di perangkat lain** (Signing in here will end the session on another device). Signing in on a new device replaces the previous device session and all of its contexts. On its next request, the old device is signed out with **Akun Anda masuk di perangkat lain** (Your account is signed in on another device). Device registration and limits on device changes are unnecessary.

Losing access to one company revokes only that company's context. Other company contexts on the same device session stay. The owner sees and revokes only their own company's contexts, and never activity at another company. **Cabut sesi** (Revoke session) on `/settings/users` ends that company's context. At `/profile`, show only the user's own single session and recent sign-ins. Audit revocations.

A customer sign-in notice, **Masuk dari perangkat baru** (Sign-in from a new device), goes to the user and to the owner of the company being entered. It includes the device or browser, approximate location and time. An operator sign-in alert goes to the operator/security contact, not to a customer owner. Support-access notices go to the affected owner. Support stays bound to the current operator login. Replacing that device session ends the support context. Losing a customer company does not end the operator's device session.

### Billing

Keep subscription invoices, payment references and credit adjustments in a separate billing ledger. Any customer-book entry follows the customer's ordinary posting workflow.
