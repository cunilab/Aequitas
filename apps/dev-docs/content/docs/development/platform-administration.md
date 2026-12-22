---
title: Platform administration
description: Internal operator workflows for accounts, subscriptions, support and tax rule releases.
---

Where this page requires MFA, or treats Admin as the customer role, the [access architecture](/dev-docs/development/auth-architecture) (2026-12-09) wins: owner is its own role, admin is manager, and MFA is deferred. Step-up is the account password. The customer list, company detail and platform audit read the API. Company detail shows seats, subscription state, sessions (each with its member) and the owner's link: a setup link, or while there is no owner the owner invitation, which the operator can send again. Sending a link and revoking a session ask for confirmation. The platform audit leaves failed sign-ins out unless asked and pages through everything. Changing the subscription or the seat limit is not available in the app yet.

Use a named operator account with MFA. Each operator login has one authenticated device session. Support is a context of that login. Signing in on another device replaces the previous session and its contexts. An operator sign-in alert goes to the operator/security contact. `/profile` shows the current session and recent sign-ins. At `/admin`, **Pelanggan** (Customers) lists companies and subscription state. The customer detail at `/admin/customers/[id]` shows service metadata and login metadata. The [accounts, support access and record history spec](/dev-docs/development/accounts-access-history) defines the permissions and audit rules.

## Create a customer and activate the owner

1. Verify payment, company details and the business owner's work email. Select **Buat pelanggan** (Create customer) at `/admin/customers/new` and enter the company and owner email. Save the company as **Aktif** (Active) with its pending owner assignment and activation link.
2. Issue the single-use, expiring link to the verified address. The recipient opens **Aktifkan akun** (Activate account) at `/invitation`, verifies the company and either sets their own credentials or signs in with their existing identity and accepts the membership. Owner and Admin access requires MFA. The company can then complete accounting setup at `/onboarding`.
3. For a lost or expired link, verify the destination before reissuing: on customer detail choose **Kirim ulang undangan pemilik** (Send the owner invitation again) and confirm. The previous link becomes invalid and the action is audited. Keep delivery and acceptance status distinct. If creating the customer reports that the email was not sent, the company is already saved: do not create it again, send the invitation from its page.

## Handle additional login requests

1. Open **Permintaan akun** (Account requests) at `/admin/requests`. Review the owner's request, company, work email, compatible roles and purpose. **Menunggu** (Pending) requests are actionable. Respect **Ditarik** (Withdrawn) requests. Check the company’s active named logins and seat limit on customer detail. Count active Auditors as seats until pricing is settled. Capacity is checked atomically when the invitation is accepted and when a membership is reactivated. If no seat is free, acceptance shows **Kursi penuh** until a seat is freed or the limit is raised. Change the limit only with a recorded reason and explain any billing impact without promising pricing.
2. Confirm the requested access with the owner if needed. In **Permintaan akun**, select **Penuhi** on the verified request, then confirm **Penuhi dan kirim tautan**. For an existing verified identity, issue access to the company through its own membership acceptance. Report only the status of this company's request. Reserve **Buat akun** (Create account) on customer detail for separate operator provisioning, not for fulfilling this queue.
3. If declining, record **Ditolak** (Declined) with a reason. Check the shared action reference in **Audit platform** (Platform audit) at `/admin/audit`. Use its customer, operator, event and date filters.

## Manage subscription transitions

1. On customer detail, record missed payment to move **Aktif** to **Lewat jatuh tempo** (Past due). Check the visible grace deadline. Normal work continues for 7 days. Record verified settlement to return to **Aktif**, or let the scheduled transition move the company to **Ditangguhkan** (Suspended) at expiry.
2. To suspend with cause, enter the reason and effective time. While suspended, allow authorized reads, the owner's full export, audit reads, security revocation and privacy handling. Block accounting writes, posting, membership changes, ownership transfer and support consent or requests, including queued work. Invalidate pending support requests and active grants. Verify entitlement before reactivation. Reactivation needs fresh support consent.
3. Record cancellation evidence and the effective date. When cancellation takes effect, **Berakhir** (Ended) provides only the owner's export portal and audit reads throughout the applicable retention period. The same membership, ownership and support restrictions apply. Record explicit authorization for any later re-contracting of a retained company.
4. Check the old and new states, actor, reason, effective and recorded times, and notice to the owner. Verify customer-affecting actions are reflected in **Jejak Audit** (Audit Trail). Keep payment evidence and internal billing details restricted.

## Amend subscription terms

Open **Ketentuan langganan** (Subscription terms) on `/admin/customers/[id]`. Verify the agreement with the designated owner. Record the evidence and reason, enter the amended seats, price, currency, billing cycle, discount or grace terms as applicable, then set **Mulai berlaku** for the agreed amendment or renewal date. Check **Riwayat versi** and the customer-safe audit entry. Historical invoices keep the terms applied at billing. Validate capacity at membership acceptance or reactivation and resolve any seat reduction with the owner before it takes effect.

## Publish a rule version

1. Open **Pustaka aturan pajak** at `/admin/tax-rules`, select a family at `/admin/tax-rules/[id]`, then choose **Buat versi**. Enter the scope, **Mulai berlaku**, source instrument and article, and the typed values. Check the phase, capability and **Riwayat versi**.
2. Run **Uji contoh** with independently sourced expected results and a date boundary. Use **Bandingkan dampak** to check affected companies, drafts and periods, aggregate changes and unknowns. Hold the affected automation if the checks fail or the legal treatment is unresolved.
3. Use **Ajukan tinjauan** if a qualified independent reviewer is available. Review covers the exact version and synthetic examples. For solo publication, allow 24 hours of cooling from the last revision. Check the cooling state and confirm **Terbitkan** with the account password. Any edit restarts cooling and invalidates prior review. The tax-rule screens still use sample data.
4. Verify **Riwayat versi**, the audit action and in-app **Aturan pajak berubah** delivery. The [configurable rules spec](/dev-docs/development/configurable-rules) defines the publish checks and how an official version supersedes matching local coverage.

### Expedite for an earlier statutory deadline

When the statutory deadline falls before cooling ends, record the deadline and reason, narrow the scope, run the same mandatory fixtures and impact preview, and confirm publication with step-up MFA. Set a next-working-day recheck. If interpretation or fixtures remain unresolved, hold the affected automation and tell companies through the app how to handle the deadline manually.

### Import DJP references

Open **Impor referensi DJP** at `/admin/tax-rules/imports`. Attach the official file, form, revision and retrieval date. Check its checksum, scope and the added, changed and retired rows. Validate leading zeros, cross-table references and a known-good export. Retain the original file and previous rows. Publish the effective-dated import through the rule release workflow.

### Maintain the holiday calendar

Open **Kalender pajak** at `/admin/tax-rules/calendar`. Record the official decree and any amendment, covered years and effective date. Check weekends, national holidays and joint leave separately. Preview affected deadlines and test a December obligation due in January. Apply next-working-day handling only for obligations that allow it, then publish the version through the rule release workflow.

## Request and use support access

1. On customer detail, choose **Minta akses dukungan** (Request support access). Enter one area (journals, sales, purchases, bank or tax), a specific reason, the issue reference and the duration. Ask for the smallest scope that can resolve the issue. The default is 1 hour and the maximum is 24 hours.
2. Wait for the owner to grant or narrow access. The owner can narrow to specific records with the optional record selector. Unanswered requests expire after 48 hours. The owner may also grant access proactively. Enter the support context on the current operator login only after the grant is active, and only while the company is **Aktif** or **Lewat jatuh tempo**. Verify the name, scope and expiry in **Akses dukungan aktif** (Support access active).
3. Read only within the grant. Each view must create a customer audit receipt before display. The receipt is the summary in the customer's **Jejak Audit** table. Access ends at expiry, when the owner revokes it, or when suspension or cancellation takes effect. Support-access notices go to the affected owner. A further session requires fresh consent.

## Operator limits

- Keep credentials, recovery codes and MFA secrets with the account holder. Never accept their invitation or impersonate them.
- Never approve your own support request, bypass consent or enter the books through an emergency override. Support cannot edit records, post, download, export, access attachments, administer users or change billing.
- Never assign yourself ownership or perform an owner transfer without the current owner's approval. Recovery without the owner is unsupported in the app. Handle disputes outside it.
- Never use platform billing to write to customer books. Do not alter, erase or backdate accounting records, versions or audit events.
- Keep private case and billing evidence in platform audit. Do not promise an archive location, hosting location or subprocessors before the launch decision is made and verified.
