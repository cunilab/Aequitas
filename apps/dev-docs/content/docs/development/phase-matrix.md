---
title: Phase Matrix
description: What each spec says about when each feature ships. Conflicts are marked; decisions go in the Decision Register.
---

Each row is a feature; each column quotes what that document says about its phase or scope. A Yes in Conflict means the documents disagree; see the Decision Register. The phase-1 MFA row and the five-role list that includes Admin are superseded where they disagree with the [access architecture](/dev-docs/development/auth-architecture) (2026-12-09): MFA is deferred, and the customer roles are owner, manager, preparer, reviewer, closer, and auditor.

| Feature | PRD | BRD | Architecture | UI spec | Conflict |
|---|---|---|---|---|---|
| Whole-rupiah double entry | "Phase 1" prd.md:742 | "full double-entry cycle" brd.md:103 | "append-only ACID double-entry ledger" architecture.md:12 | not mentioned | No |
| Indonesian chart of accounts | "Phase 1" prd.md:742 | "Hierarchical Indonesian account codes and names" brd.md:61 | "hierarchical CoA group expansion" architecture.md:41 | "Chart of Accounts" ui-spec.md:53 | No |
| parties | "Phase 1" prd.md:742 | "Chart of Accounts, Parties, and Cut-Off Opening Balances" brd.md:169 | "freezes party_legal_name_snapshot" architecture.md:187 | "showing counterparty name" ui-spec.md:49 | No |
| journal | "Phase 1" prd.md:742 | "Months 1–3: Sales/Bills/Cash/Journals" brd.md:180 | "journal_entries status posted forever" architecture.md:209 | "Jurnal & Transaksi" ui-spec.md:44 | No |
| ledger | "Phase 1" prd.md:742 | "Standalone Core Ledger" brd.md:180 | "append-only ACID double-entry ledger" architecture.md:12 | "any entry or ledger row" ui-spec.md:49 | No |
| trial balance | "Phase 1" prd.md:742 | "exact Trial Balance tie-out" brd.md:129 | "Ledger, Trial Balance, & Aging Grids" architecture.md:41 | "Seeded Trial Balance" ui-spec.md:82 | No |
| EMKM three statements (with comparative column, Saldo laba / Laba tahun berjalan split, and structured notes) | 1; financial position and income statement are live with comparative and split (D-57 to D-59), notes not yet | "Months 1–3: SAK EP and EMKM packs" brd.md:180 | "SAK and tax rules" architecture.md:18 | "SAK EMKM (3)" ui-spec.md:46 | No |
| multi-role memberships across the five roles | "Phase 1" prd.md:742 | "multi-role maker-checker controls" brd.md:127 | "Auth, RBAC" architecture.md:18 | "Preparer, Reviewer, Closer, Admin, Auditor" ui-spec.md:28 | No |
| append-only audit | "Phase 1" prd.md:742 | "tamper-evident audit trail" brd.md:92 | "no update or delete helpers" architecture.md:103 | "Filterable append-only audit feed" ui-spec.md:48 | No |
| cut-off opening balances (Saldo Awal) | 1, built as one `opening` journal with its screen and CSV import (D-11, D-41, D-53) | "Chart of Accounts, Parties, and Cut-Off Opening Balances" brd.md:169 | not mentioned | not mentioned | No |
| monthly period lock/reopen | "Phase 1" prd.md:742 | "period-lock cycle" brd.md:176 | "prior periods are reopened" architecture.md:181 | "Closer period lock/reopen button" ui-spec.md:47 | No |
| permanent no-delete on posted records | "Phase 1" prd.md:742 | "forbid editing or deleting any posted transaction" brd.md:130 | "BEFORE UPDATE/DELETE triggers raise abort" architecture.md:209 | not mentioned | No |
| customer invoice | "Phase 1" prd.md:742 | "Numbering prefixes (Invoices, Bills, Vouchers, Journals)" brd.md:63 | "Invoices" architecture.md:209 | "PKP Sales Invoice (PMK 131)" ui-spec.md:44 | No |
| linked customer payment | "Phase 1" prd.md:742 | "Months 1–3: Sales/Bills/Cash/Journals" brd.md:180 | "blocks reversing invoices with active payments" architecture.md:230 | not mentioned | No |
| linked reversals | "Phase 1" prd.md:742 | "corrections require linked reversals" brd.md:130 | "linked swapped entry sets reversal_of_entry_id" architecture.md:230 | "Non-mutating reversals" ui-spec.md:92 | No |
| manual journal | "Phase 1" prd.md:742 | "Months 1–3: Sales/Bills/Cash/Journals" brd.md:180 | "control_subledger rejects manual journals" architecture.md:229 | "Manual Journal" ui-spec.md:44 | No |
| non-posting bank worksheet | "Phase 1" prd.md:742 | "Months 1–3: Bank CSV Recon" brd.md:180 | "Bank CSVs" architecture.md:209 | "non-posting Bank Reconciliation Worksheet" ui-spec.md:47 | No |
| No tax invoice | "No tax invoice" prd.md:742 | "Months 7–9: Coretax e-Faktur XML" brd.md:182 | "Coretax XML Drafts" architecture.md:209 | "PKP Sales Invoice (PMK 131)" ui-spec.md:44 | Check |
| no VAT accounts | "no VAT accounts" prd.md:742 | "Months 7–9: Configurable VAT/PPh rules" brd.md:182 | "Document-Level VAT Consistency (PMK 131/2024)" architecture.md:161 | "live 11/12 DPP and 12% PPN" ui-spec.md:44 | Check |
| accounting form | "no accounting form ships until D4" prd.md:736 | not mentioned | "React Hook Form + Zod v4" architecture.md:40 | not mentioned | Check |
| Turborepo | "pnpm until D6 evaluates Turborepo" prd.md:736 | not mentioned | "orchestrated by pnpm Workspaces and Turborepo" architecture.md:16 | not mentioned | Check |
| SPPKP effective date and first collection masa | Phase 2, D-17 | Company & Statutory Profile | Effective-dated PKP registration | Month field in prototype | Check |
| pmk131-ordinary integer VAT rule | "Phase 2" prd.md:744 | "PMK 131/2024 11/12 base and 12% rate" brd.md:60 | "Document-Level VAT Consistency (PMK 131/2024)" architecture.md:161 | "live 11/12 DPP and 12% PPN" ui-spec.md:44 | Check |
| vendor bills | "Phase 2" prd.md:744 | "Months 1–3: Sales/Bills/Cash/Journals" brd.md:180 | "Vendor Bills" architecture.md:209 | not mentioned | Yes |
| tax-document register with Coretax numbers typed or pasted | "Phase 2" prd.md:744 | "Months 7–9: Coretax e-Faktur and e-Bupot XML" brd.md:182 | "Coretax XML Drafts" architecture.md:209 | "Coretax status selector" ui-spec.md:44 | Check |
| ppn_masukan_held and reviewed credit-approval transfers | "Phase 2" prd.md:744 | "Months 7–9: Input-VAT holding" brd.md:182 | "PPN Masukan Belum Dikreditkan → PPN Masukan" architecture.md:232 | not mentioned | Check |
| Closer-posted VAT settlement | Phase 2, D-24 / P-03 | Reconciled SPT and evidenced filing | P-03 proposal and posting controls | Fixture journal | Check |
| payroll and vendor journals accepting e-Bupot amounts or loaded rule IDs | "Phase 2" prd.md:744 | "Months 7–9: e-Bupot XML" brd.md:182 | not mentioned | "Payroll: Dr Beban gaji" ui-spec.md:74 | Check |
| non-PKP enforcement | "Phase 2" prd.md:744 | "Ordo Core (Non-PKP)" brd.md:103 | not mentioned | not mentioned | No |
| SAK EP five-statement pack over the same ledger after bab 6 and bab 7 are read far enough to name lines | "Phase 3" prd.md:746 | "Months 1–3: SAK EP and EMKM packs" brd.md:180 | "SAK and tax rules" architecture.md:18 | "toggle between SAK EMKM (3) and SAK EP (5)" ui-spec.md:46 | Yes |
| dated final-tax eligibility records only after PP 20/2026 articles are loaded per legal form | "Phase 3" prd.md:746 | not mentioned | not mentioned | not mentioned | No |
| Coretax API and PJAP | "Out of scope for all three phases" prd.md:750 | "zero live external API integrations" brd.md:10 | not mentioned | "manual upload to DJP Coretax" ui-spec.md:102 | No |
| luxury-goods VAT | "Out of scope for all three phases" prd.md:750 | not mentioned | not mentioned | not mentioned | No |
| PMK 11/2025 objects | "Out of scope for all three phases" prd.md:750 | not mentioned | not mentioned | not mentioned | No |
| PPh 21 TER tables | "Out of scope for all three phases" prd.md:750 | "PPh 21 Summary Schedule and XML export" brd.md:80 | not mentioned | "Utang PPh 21" ui-spec.md:74 | Check |
| corporate income tax | "Out of scope for all three phases" prd.md:750 | "year-end corporate tax reconciliations" brd.md:61 | not mentioned | not mentioned | Yes |
| the input-VAT exclusion list | "Out of scope for all three phases" prd.md:750 | "Input-VAT creditability rules" brd.md:60 | not mentioned | not mentioned | Check |
| NITKU format validation | "Out of scope for all three phases" prd.md:750 | "22-digit head-office and branch NITKU" brd.md:59 | "party_nitku_snapshot" architecture.md:187 | "22-digit NITKU" ui-spec.md:49 | Check |
| a 0.5% switch on a normal PT | "Out of scope for all three phases" prd.md:750 | not mentioned | not mentioned | not mentioned | No |
| inventory costing and cost of goods sold | "Out of scope for all three phases" prd.md:750 | "non-inventory sectors" brd.md:30 | not mentioned | not mentioned | No |
| fixed assets and depreciation | "Out of scope for all three phases" prd.md:750 | "recurring journal templates (depreciation, rent amortization)" brd.md:63 | "depreciating asset cost C over N monthly periods" architecture.md:159 | not mentioned | Yes |
| deferred revenue schedules | "Out of scope for all three phases" prd.md:750 | "rent amortization" brd.md:63 | "12-month prepaid amortizations" architecture.md:151 | not mentioned | Yes |
| bank-feed import and suspense accounts | "Out of scope for all three phases" prd.md:750 | "zero runtime dependencies on Open Banking feeds" brd.md:125 | not mentioned | not mentioned | No |
| multi-currency books | "Out of scope for all three phases" prd.md:750 | "whole IDR unless permitted" brd.md:142 | "snapshots + FX metadata" architecture.md:209 | "exact whole Rupiah" ui-spec.md:16 | Yes |
| syariah standards | "Out of scope for all three phases" prd.md:750 | not mentioned | not mentioned | not mentioned | No |
| cryptographic hash chains | "Out of scope for all three phases" prd.md:750 | "audit chains for ≥10 years" brd.md:143 | "hash-chained audit logs" architecture.md:12 | "prev → sha256 hashes" ui-spec.md:48 | Yes |
| irreversible period locks | "Out of scope for all three phases" prd.md:750 | "period-lock cycle" brd.md:176 | "prior periods are reopened" architecture.md:181 | "period lock/reopen" ui-spec.md:47 | No |
| monthly closing journals | "Out of scope for all three phases" prd.md:750 | not mentioned | "Virtual fiscal-year split computes Saldo Laba" architecture.md:231 | not mentioned | No |
| a cash-flow statement inside the EMKM pack | "Out of scope for all three phases" prd.md:750 | "SAK EMKM (3-statement) packs" brd.md:142 | not mentioned | "Income Statement and Statement of Financial Position" ui-spec.md:46 | No |
| English or USD books without a recorded Coretax permission row | "Out of scope for all three phases" prd.md:750 | "Indonesian, English, or Bilingual mode" brd.md:92 | "id Statutory Books + en Executive View" architecture.md:59 | "English locale (en)" ui-spec.md:16 | Check |

## Features in other docs but not in the PRD phase plan

- Inventory / Retail Scope Creep — brd.md:170
- Monthly Locked Company Periods (north star) — brd.md:176
- Settings Engine — brd.md:180
- 30-day self-serve trial — brd.md:181
- Ordo Core billing — brd.md:181
- PP 33/2026 DPA compliance pack — brd.md:181
- full open-format data export — brd.md:181
- free Auditor portal — brd.md:181
- reference matcher — brd.md:182
- Lampiran 1 — brd.md:183
- Lampiran 11A — brd.md:183
- Partner Practice multi-client portal — brd.md:183
- Frontend design system, shadcn/ui stack — architecture.md:32
- Three-layer bilingual architecture — architecture.md:59
- ORM evaluation and split-plane persistence — architecture.md:71
- Zero-cost Cloudflare starter stack — architecture.md:111
- Mathematical precision and division residue — architecture.md:133
- Chronological, calendar, and timezone engineering — architecture.md:163
- Bitemporal ledger clocks — architecture.md:183
- period_account_checkpoints — architecture.md:217

## Subscription, access and history

Recommended phases for the [accounts, support access and history decisions](/dev-docs/development/accounts-access-history).

| Feature | Phase | Reason |
| --- | --- | --- |
| Company and login provisioning | 1 | Foundational to verified tenant access. Avoid creating accounts or books through a temporary registration path that later needs migration. |
| Operator-only login request queue | 1 | Paid companies need a way to add members without giving customers provisioning privileges. |
| Subscription states | 1 | Entitlement checks must guard writes, queued jobs and exports from the first paid tenant. |
| Support access | 2 | Phase 1 support can work without reading customer books. Enable sessions after consent, masking, expiry, revocation and the receipt-before-read guard are ready. |
| Record versioning and history | 1 | Capture first versions and attribution from the first save. Later migration cannot reconstruct missed history. |
| No-delete lifecycle | 1 | Preserve stable identifiers and the evidence needed by versions, audit and reversals from the first release. |
| Full export and exit portal | 1 | Paid subscribers need a recoverable exit before suspension or cancellation can restrict their books. |
| MFA and privileged step-up | 1 | Provisioning, ownership and exports depend on verified privileged identities and revocable sessions from the start. |
| One active session and owner session controls | 1 | Establish session replacement, visibility and revocation from the first issued login. |
| Subscription seats | 1 | Show active named login usage and the contracted limit as soon as companies can request new logins. |

## Configurable rule families

The prototype shows every family now. These labels describe the delivery of each capability. See [Configurable tax rules and dated settings](/dev-docs/development/configurable-rules) for the source inventory and acceptance checks.

| Rule family | Phase label | Capability |
| --- | --- | --- |
| Ordinary VAT and DPP | Fase 2 | Supported non-luxury treatment. Luxury VAT calculation is **Di luar Fase 1–3**. |
| DPP and VAT rounding | Fase 2 | Supported positive single-line calculation. D-08/P-03 gates apply. |
| Special DPP and specific-amount VAT | Di luar Fase 1–3 | Record evidence for manual handling. |
| PKP status and threshold review | Fase 2 | Record both PKP dates and review threshold evidence. |
| Input VAT credit window | Fase 2 | Check supported windows. Full creditability exclusions are **Di luar Fase 1–3**. |
| Faktur register | Fase 2 | Track Coretax evidence and status. |
| Faktur approval and deemed-unmade deadlines | Belum dijadwalkan | Reference and evidence on a separate screen from supported posting. |
| Late-faktur fine | Belum dijadwalkan | Record an assessed fine separately. |
| PPh 23 | Belum dijadwalkan | Rate automation is unscheduled. Evidenced withholding is **Fase 2**. |
| PPh 4(2) | Belum dijadwalkan | Rate automation is unscheduled. Evidenced withholding is **Fase 2**. |
| PPh 21 TER | Di luar Fase 1–3 | TER automation is excluded. Payroll with evidenced amounts is **Fase 2**. |
| Final UMKM | Fase 3 | Dated eligibility records. Calculation is **Belum dijadwalkan**, with the ordinary-PT 0.5% switch **Di luar Fase 1–3**. |
| KUP interest | Belum dijadwalkan | Maintain monthly reference and assessment evidence. |
| Filing penalties | Belum dijadwalkan | Record assessed penalties. |
| Deposit and filing calendar | Belum dijadwalkan | Reference dates and dated exceptions. |
| Holidays | Belum dijadwalkan | Version the reference calendar and year coverage. |
| DJP transaction codes | Belum dijadwalkan | Version reference rows and retain retired codes. |
| DJP tax object codes | Belum dijadwalkan | Version reference rows and retain retired codes. |
| DJP facility legends | Belum dijadwalkan | Version reference rows and retain retired codes. |
| DJP units | Belum dijadwalkan | Version reference rows and retain retired codes. |
| SAK EMKM reporting | Fase 1 | Eligible companies only, with effective framework history. |
| SAK EP reporting | Fase 3 · Menunggu validasi standar | D-09 standard and eligibility gate. |
| Books and retention policy | Fase 1 | Policy history and retention evidence under D-31. |
