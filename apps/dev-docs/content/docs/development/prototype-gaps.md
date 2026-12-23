---
title: Prototype vs approved rules
description: Where the UI prototype differs from the approved rules; the user guide documents the rules.
---

These notes list where the UI prototype differs from the approved rules; the user guide documents the rules.

## G1 (access, setup, admin)

- mock auth/email
- effective dates and audit reasons missing in general settings
- opening balances, itemized receivables and payables and CSV import: real in a signed-in company (Buku besar → Saldo awal). The onboarding wizard's Saldo awal step stays simulated.
- per-company notification bell contents
- role/override state is demo-only when there is no live session
- self-approval override asks a reason only when enabling (not when disabling)
- a live session uses the same permission list as `role_permissions`; the demo switcher does too
- in a signed-in company, journal posting is on the API and maker-checker is enforced there with `check_post`. The demo company still simulates it.
- demo fee fixture Rp 50.000 vs guide example Rp 150.000.

## G2 (daily bookkeeping)

- account editing: real in a signed-in company (Phase 1 ledger reference). The demo company still simulates it.
- contacts, period lock and reopen, solo-mode setting: real in a signed-in company. Demo data and the demo company stay simulated.
- contacts hold no NPWP, NIK, NITKU or bank fields until the encryption policy is decided (D-31 data-classification).
- in a signed-in company, a locked month refuses a post, and drafts stay allowed. The demo company simulates the lock.
- journals in a signed-in company: create, edit, discard, post, reverse and history are real. The demo journal pages keep sample entries. The demo payroll tab and the party and tax-document fields of a journal line are not on the live form; the live form keeps a line's contact and memo when it saves but has no contact picker. Posting needs an open month row, which the first draft in a month creates. Manual journals cannot use receivable or payable control accounts. The as-of view and restore of a journal version are not built.
- role and discard guards
- the demo blocks reversal drafting during a period lock. The rule, which the signed-in company follows, is that a lock blocks posting only.
- initial input VAT and combined VAT settlement/payment fixtures
- payroll evidence validation
- CSV parsing, matching, saves and exports simulated.

## G3 (sales, purchases, payments)

- sales save simulated
- PKP uses current badge, not tax-point history
- multiple-of-300 hint is preview, rule is P-03 half-up
- purchase save simulated and no draft appears in list
- empty/zero price not rejected
- preview journal uses inventory
- DJP approval alone must not authorize input-VAT credit
- sales void is a full reversal with a generic cancel prompt, not the Coretax procedure
- missing bukti potong number blocks the receipt (rule: record pending evidence, still allow payment)
- supplier withholding uses 2% of full pre-VAT subtotal even on partial allocation
- PPh 4(2) disabled (rule not loaded)
- locked period disables reversing a payment (rule: lock blocks posting only).

## G4 (tax, reports, close)

- tax status form does not enforce event order
- reported_masa and filing-evidence inputs absent
- XML simulated
- input VAT has only status filter and computed preview, no invoice masa/claim masa/reason/evidence capture, pending queue empty
- VAT month fixed to December, no exception-resolution form, settlement JE-2026-1206 Rp 396.000 excludes unposted FK-2026-0002 Rp 660.000
- deposit and PKP dialogs simulated, no filing-receipt form, final-tax and tax-rule rows read-only
- PDF/XLSX/CALK save simulated
- November comparative is Rp 0 (demo only: a signed-in company reads the live financial position and income statement, and writes its own notes, and its open documents say they are not available yet)
- period lock is session-only
- audit has no lock/reopen rows
- no automatic closing journal.

## Rule changes after the guide review (2026-12-05)

- The PKP setting and screenshots show a month field. The prototype lacks the exact SPPKP effective date and a separate first-masa-of-collection field (D-17).
- The prototype lacks pre-registration deemed-credit handling (D-17).
- VAT month-end lacks Coretax draft SPT reconciliation (D-24 / P-03).
- The prototype lacks open-item owner, deadline and required filing or correction action fields (D-24 / P-03).
- The prototype lacks approval-deadline escalation (D-24 / P-03).

## Configurable rules prototype contract (D-35–D-40)

- The [configurable rules spec](/dev-docs/development/configurable-rules) defines the operator library, all phase-labelled family screens, and when calculation is available. A prototype screen can show evidence and history before its calculator ships.
- The bilingual guide covers the company view, in-app notices, emergency versions and reconciliation. Screenshot placeholders mark the new screens pending capture.
- The contract adds effective dates and version history to company defaults and subscription terms.
