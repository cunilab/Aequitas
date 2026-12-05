---
title: Platform administration
description: Internal operator workflows for subscriber accounts, subscriptions and support.
---

Use a named operator account with MFA. Each operator login has one active session. Signing in on another device ends the previous session, and `/profile` shows the current session and recent sign-ins. At `/admin`, **Pelanggan** (Customers) lists companies and subscription state. The customer detail at `/admin/customers/[id]` shows service metadata and login metadata. The [accounts, support access and record history spec](/docs/development/accounts-access-history) defines the permissions and audit rules.

## Create a customer and activate the owner

1. Verify payment, company details and the business owner's work email. Select **Buat pelanggan** (Create customer) at `/admin/customers/new` and enter the company and owner email. Save the company as **Aktif** (Active) with its pending owner assignment and activation link.
2. Issue the single-use, expiring link to the verified address. The recipient opens **Aktifkan akun** (Activate account) at `/invitation`, verifies the company and either sets their own credentials or signs in with their existing identity and accepts the membership. Owner and Admin access requires MFA. The company can then complete accounting setup at `/onboarding`.
3. For a lost or expired link, verify the destination before reissuing. The previous link becomes invalid. Keep delivery and acceptance status distinct.

## Handle additional login requests

1. Open **Permintaan akun** (Account requests) at `/admin/requests`. Review the owner's request, company, work email, compatible roles and purpose. **Menunggu** (Pending) requests are actionable. Respect **Ditarik** (Withdrawn) requests. Check the company’s active named logins and seat limit on customer detail. Count active Auditors for now. Change the limit only with a recorded reason and explain any billing impact without promising pricing.
2. Confirm the requested access with the owner if needed. For a verified request, use **Buat akun** (Create account) in the customer detail to issue the activation link and record **Dipenuhi** (Fulfilled). For an existing verified identity, issue access to the company through its own membership acceptance. Report only the status of this company's request.
3. If declining, record **Ditolak** (Declined) with a reason. Check the shared action reference in **Audit platform** (Platform audit) at `/admin/audit`. Use its customer, operator, event and date filters.

## Manage subscription transitions

1. On customer detail, record missed payment to move **Aktif** to **Lewat jatuh tempo** (Past due). Check the visible grace deadline. Normal work continues for 7 days. Record verified settlement to return to **Aktif**, or let the scheduled transition move the company to **Ditangguhkan** (Suspended) at expiry.
2. To suspend with cause, enter the reason and effective time. Suspension leaves read-only access for the owner and Auditors, ordinary Auditor report exports and owner full export. All accounting writes and posting stop, including queued work. Verify entitlement before reactivation.
3. Record cancellation evidence and the effective date. When it takes effect, **Berakhir** (Ended) provides an owner-only export portal with the customer audit trail and full export throughout the applicable retention period. Suspension and exit end support grants. Record explicit authorization for any later re-contracting of a retained company.
4. Check the old and new states, actor, reason, effective and recorded times, and notice to the owner. Verify customer-affecting actions are reflected in **Jejak Audit** (Audit Trail). Keep payment evidence and internal billing details restricted.

## Request and use support access

1. On customer detail, choose **Minta akses dukungan** (Request support access). Enter one area (journals, sales, purchases, bank or tax), a specific reason, the issue reference and the duration. Ask for the smallest scope that can resolve the issue. The default is 1 hour and the maximum is 24 hours.
2. Wait for the owner to grant or narrow access. Unanswered requests expire after 48 hours. The owner may also grant access proactively. Enter the separate support session only after the grant is active. Verify the name, scope and expiry in **Akses dukungan aktif** (Support access active).
3. Read only within the grant. Each view must create a customer audit receipt before display. Access ends at expiry or when the owner revokes it. A further session requires fresh consent.

## Operator limits

- Keep credentials, recovery codes and MFA secrets with the account holder. Never accept their invitation or impersonate them.
- Never approve your own support request, bypass consent or enter the books through an emergency override. Support cannot edit records, post, download, export, access attachments, administer users or change billing.
- Never assign yourself ownership or perform an owner transfer without the current owner's approval. Recovery without the owner is unsupported in the app. Handle disputes outside it.
- Never use platform billing to write to customer books. Do not alter, erase or backdate accounting records, versions or audit events.
- Keep private case and billing evidence in platform audit. Do not promise an archive location, hosting location or subprocessors before the launch decision is made and verified.
