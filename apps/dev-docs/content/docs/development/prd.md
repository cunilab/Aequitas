---
title: Product Requirements (PRD)
description: Source document, imported as-is.
---
> **Decisions 2026-12-04:** Blocker proposals P-01 (posting), P-02 (tenant isolation) and P-03 (tax-document lifecycle, pending tax-specialist confirmation) are approved, and the store is Cloudflare D1. The Decision Register also records D-17 (PKP registration), D-23 (language and routes), and D-24 (VAT settlement). Where this document conflicts with [Blocker Proposals](/dev-docs/development/blocker-proposals) or the [Decision Register](/dev-docs/development/decision-register), those pages win. This document has not yet been rewritten to match.

CUNILAB ECOSYSTEM · PRODUCT DECISION SPECIFICATION 

# Aequitas Product Requirements 

Status: Founder review  |  Date checked: 3 December 2026 

Scope & Notice: This file is the decision document. It is not legal advice, not a tax return, and not a claim that any accounting feature is built or deployed. 

Reader: A software engineer who has not kept books. Indonesian terms are glossed on first use. Amounts are whole rupiah. Grouping commas are for reading and are not a decimal mark. Indonesian orthography writes the same amounts with a dot (Rp12.188.000). 

Provenance: The repo README.md as read on this date, plus two internal working papers (Indonesia product design, and the accounting-cycle note). Law statements below were checked against the cited official pages on 3 December 2026. Where a page was not opened, the rule is not treated as confirmed. 

## 1. Executive product goal 

Aequitas is the shared ledger for an Indonesian company whose employees divide the work of the books. One person drafts, another posts, another locks the period, and an auditor can read what happened. The product carries a business event from a draft journal to financial statements, and it keeps the tax facts that those books depend on, dated to the rule that was in force. 

The first release proves double-entry in whole rupiah, in Indonesian, under SAK EMKM (the micro, small, and medium-entity standard). Value-added tax for an ordinary taxable entrepreneur comes second, and only for the one rule that was read. Aequitas stores the numbers the Directorate General of Taxes (DJP) system, Coretax, issues. It does not issue tax-invoice serials or withholding slips. 

Working name: Aequitas, Latin for fairness and balance, in the Cunilab ecosystem. Proposed mark: balanced scales. Proposed palette (not a build requirement): Obsidian #111B19 , Emerald #28483E , Antique Gold #C6AA73 , Parchment #E9D9B7 . Module names below are provisional. 

## 2. Confirmed, proposed, and open 

Confirmed means a founder instruction already given, or a rule read from an official page cited in section 16. Proposed means the MVP shape recommended here; it is ready to build after the founder accepts the decision rows in section 15, and it is not built. Open means a question that blocks the phase named on that row. 

|Item|Class|
|---|---|
|Multi-employee Indonesian company ledger; accrual|Confirmed product goal|
|statements are the goal||
|Separate<br>apps/web(accounting) and<br>apps/docs|Confirmed by the founder on 3 December 2026,|
|(Fumadocs); Cloudflare Workers is the deployment target|and matched by the workspace as read|



Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 1 of 24 

|Item|Class|
|---|---|
|Rust domain in<br>crates/core , persistence in<br>crates/store , HTTP in<br>apps/api(<br>workers-rs )|Confirmed repo convention|
|Seven areas mirrored in<br>core ,<br>store ,<br>api , and<br>web :<br>accounts ,<br>journal ,<br>ledger ,<br>closing ,<br>reporting ,<br>tax ,<br>audit|Confirmed repo convention|
|Provisional module names: Ordo, Tabula, Codex, Libra,<br>Veritas, Sigillum, Vestigium. Tax has no brand name|Confirmed as provisional|
|React form library undecided (React Hook Form or TanStack<br>Form)|Open, before the first accounting form|
|Turborepo|Open. The README records it as pending. The<br>workspace uses<br>pnpm|
|Database, file storage, auth provider, router crates beyond<br>worker ,<br>shadcncomponent install, boundary lint|Open. Proposals only. No schema until the<br>database is approved|
|Whole-rupiah money, multi-role memberships across the five<br>roles, monthly periods, accrual only, no 0.5% final-tax switch<br>for a normal PT|Proposed. Decision rows in section 15|
|PMK 131/2024 ordinary VAT formula, from 1 January 2025, for<br>a confirmed PKP (exact on multiples of Rp300; Coretax<br>figures validated within 1 rupiah otherwise)|Confirmed law for that narrow formula; proposed<br>integer boundary in section 9.3 and D7. Not a<br>default company setting|
|PKP status of the first company|Open. Blocks phase 2|



Nothing in the tree implements this cycle. As read on 3 December 2026: apps/api answers /health and returns 404 otherwise; crates/core and crates/store declare modules and have no database dependency; apps/web renders the name and the tagline; apps/docs is a separate Fumadocs app. Those are scaffold facts, not features. 

## 3. Words an engineer needs 

A journal entry is one business event written as two or more lines. Each line is a debit or a credit to an account. The words are sides of the entry. They do not mean good, bad, money in, or money out. 

Five kinds of account are enough: 

|Kind|Normal increase|Statement|
|---|---|---|
|Asset|Debit|Financial position|
|Expense|Debit|Income|
|Liability|Credit|Financial position|
|Equity|Credit|Financial position|
|Income|Credit|Income|



Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 2 of 24 

Income increases equity. Expense decreases equity. That is why this equation stays true after every posted entry: 

### Assets = Liabilities + Equity 

Equity here includes prior fiscal years' retained earnings (Saldo laba) and the current fiscal year's profit (Laba tahun berjalan), both computed dynamically from posted income and expense lines. The software does not need a monthly or year-end closing journal to keep the equation true. 

Accrual records income when it is earned and an expense when it is incurred. Collecting cash is not income. Paying cash is not, by itself, an expense. DJP's bookkeeping material allows either accrual or cash as the method the taxpayer uses. This product's statements are accrual. Cash-basis books are out of the MVP. 

An order or a quote is not yet a journal entry. The invoice is, when the goods have been delivered or the work has been done. A payment is a second entry: it moves cash and the receivable. It does not credit income again. 

PKP (Pengusaha Kena Pajak) is a person or company confirmed by DJP as a VAT collector. NonPKP is everyone else. DPP (dasar pengenaan pajak) is the VAT base; it is not the revenue figure. Masa is a tax period, a calendar month for VAT. NPWP is the taxpayer number. NITKU is a place identifier, not a second taxpayer. e-Faktur is the VAT invoice. e-Bupot is the withholding slip. Both are issued in Coretax. 

## 4. Personas, roles, and workflow 

These roles are a control for a shared ledger. They are not a statutory chart of offices. 

|Role|May|May not|
|---|---|---|
|Preparer|Manage parties; draft manual journals, invoices,<br>vendor bills, payments, reversals, and input-VAT<br>credit transfers; discard own unposted drafts;<br>record Coretax numbers and statuses; match bank<br>worksheet lines|Post to the ledger, lock or reopen a<br>period, change accounts or effective-<br>dated settings|
|Reviewer|Post a draft journal, invoice, vendor bill, payment,<br>reversal, or input-VAT credit transfer that another<br>person drafted|Post a draft they created (unless<br>solo_operatoris enabled), lock or<br>reopen a period, change accounts or<br>settings|
|Closer|Lock and reopen a monthly period; generate the<br>system-proposed VAT settlement draft from posted<br>VAT lines and post it|Post user-drafted entries (unless also<br>holding<br>Reviewerand not the drafter),<br>change accounts or effective-dated<br>settings|



Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 3 of 24 

|Role|May|May not|
|---|---|---|
|Admin|Create or deactivate accounts in Ordo; manage<br>memberships; change effective-dated company,<br>framework, bookkeeping-permission, PKP, solo-<br>operator, and tax-rule settings with a reason on the<br>audit row|Draft or post entries (unless also holding<br>Prepareror<br>Reviewer )|
|Auditor|Read books, source documents, tax documents,<br>bank worksheets, and the audit log|Write anything, or hold any other role on<br>the same membership|



One membership per person per company. A membership holds one or more roles, except Auditor , which cannot be combined with any write role. The server enforces both the role and separation of duties on the action ( posted_by differs from drafted_by ). Hiding a button is not the control. 

A two-person company does not need five employees. One employee holds Preparer ; the founder or finance lead holds Admin , Reviewer , and Closer . Every user-created entry is still drafted by one person and posted by another. 

A one-person finance team is decision D2. company.solo_operator defaults to false . Turning it on or off is an Admin action with a reason on the audit row. While it is true , a member holding both Preparer and Reviewer may post their own draft, and Vestigium writes self_posted = true on the post event. 

Day in the life of one sale: 

1. Something has happened that changes what the company owns, owes, or has earned. 

2. A preparer creates the invoice or drafts the journal in Tabula. A draft has no ledger effect. 

3. A different person holding Reviewer posts it. Posting runs the controls in section 5 in one atomic store operation. 

4. Codex and Libra show the posted lines. Veritas reads the same lines. 

5. At month end, if the company is a PKP in that month, the closer generates the system-proposed VAT settlement from posted VAT lines ( drafted_by is empty because the lines come from the ledger), posts it, and locks the month in Sigillum. 

6. Vestigium already has a row for the draft, the post, the settlement, and the lock. 

## 5. Journals and posting controls 

Ordo is the chart of accounts. Each account has a code, an Indonesian name, a kind, a parent, and whether it is a group. Only an active leaf of this company can be posted. Customers and vendors are parties on the line, not accounts of their own. 

Tabula stores the entry header and the lines separately. Reports read posted lines. They do not keep a second set of totals. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 4 of 24 

Proposed entry fields: date , status ( draft , posted , discarded ), memo , source_type , source_id , idempotency_key , reversal_of_entry_id , drafted_by , posted_by , posted_at , period . A line has account , optional party , optional tax_document , debit_idr , credit_idr , memo . Debit and credit are whole rupiah. One of them is zero. Neither is negative. The line is not zero. An entry has at least two lines. 

Posting, in the same atomic transaction that publishes the entry: 

1. Serialize concurrent attempts on (company_id, idempotency_key) , on (company_id, source_type, source_id) when source_id is present, and on the (company_id, year, month) period row. 

2. If idempotency_key already belongs to this entry in posted status, return the existing posted entry. If idempotency_key belongs to a different entry, or if the source document already has an unreversed posted entry, reject with a conflict error ( 409 ). 

3. Reject the post when any control below fails, and leave no posted row behind. 

4. Commit status = posted , posted_by , posted_at , any linked source-document status change, and the audit_event row together, or roll them all back. 

Controls: 

Debits equal credits, exactly, in whole rupiah. 

- The poster is not the drafter, unless company.solo_operator is true and the poster holds both Preparer and Reviewer . 

- Every line account is an active leaf of this company. 

- A receivable (Piutang usaha) or payable (Utang usaha) line names a party. 

- The entry date falls in an open period of this company. 

- draft and discarded entries are invisible to the ledger, the trial balance, party balances, and the 

- statements. Only unposted drafts may be marked discarded . 

- Posted headers and posted lines are never updated and never deleted. A posted entry stays status = posted forever so report queries never drop one side of a reversal. 

- A correction is a new reversing entry in an open period with reversal_of_entry_id pointing to the original posted entry and every line's debit and credit swapped. A posted entry can be reversed at most once, and a reversal entry cannot itself be reversed. 

- An invoice or vendor bill entry cannot be reversed while any linked payment entry remains unreversed. 

- One source document ( customer_invoice , vendor_bill , payment , tax_credit_approval , vat_settlement ) has at most one unreversed posted journal entry. Once its posted entry is 

- reversed, the document is marked voided under an audit row; it never double-posts. 

- A customer payment credits the receivable, not income. A vendor payment debits the payable, not an expense. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 5 of 24 

- Settled amount on a payment equals cash_amount_idr + withheld_tax_amount_idr (where withheld tax requires a linked bupot_received on a customer receipt or bupot_issued on a vendor payment). Settled amount cannot exceed the document's remaining balance ( total_idr minus linked unreversed posted payments). Overpayment is refused in the MVP. 

- An invoice screen states that posting it recognizes income, which is true only when the work is done or the goods are delivered. Billing before that is a liability (unearned revenue) and is a manual journal, not the invoice button. 

- Ordinary customer billing is an invoice document (and credit purchasing in phase 2 is a vendor bill). A bank fee and a reversal are manual or linked-reversal journals. A free manual journal cannot record a customer sale, a vendor bill, or an invoice payment, because the document holds the party and the open balance. 

A balanced entry can still be the wrong entry. A missing invoice, a wrong account, or the same wrong amount on both sides still balances. The trial balance checks the arithmetic. The document link and the tests check the meaning. 

Two employees, or one double-click, must not post the same invoice twice. Each attempt would balance, and the trial balance would still match. The unique unreversed-source constraint, idempotency_key , and serialization on post stop that. Summing status = posted lines is the balance. There is no balance = balance + amount column in the MVP. 

## 6. Period close 

Sigillum does two different jobs. They stay separate. 

Lock. A locked month rejects a new post dated in that month. The lock does not delete or reverse anything. Closing the month is moving the month's status to locked , by the closer, with an audit row. Reopening is allowed in the MVP, by the closer, and is audited. The first lock is not irreversible. Monthly locks are independent per calendar month: reopening an earlier month does not require unlocking later months, because no stored carry-forward balance exists. 

Earnings. The income statement sums income and expense lines in the requested date range. On the statement of financial position as of a date, computed equity is split into two lines using 

company.fiscal_year_start_month : net income − expense strictly before the start of the as_of fiscal year renders as Saldo laba (retained earnings), and net income − expense from the start of that fiscal year through as_of renders as Laba tahun berjalan (current-year earnings). That split keeps Assets = Liabilities + Equity true across fiscal year boundaries without a monthly or year-end closing journal. A stored earnings balance is not kept. A formal year-end transfer journal into a posted retained-earnings account can be added later outside the three phases below. 

VAT settlement is neither of those. It is an ordinary balanced journal that clears output VAT against creditable input VAT and cash. The app proposes the draft from posted VAT accounts; the closer posts it. It does not post itself. Phase 1 has no VAT accounts, so it has no settlement. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 6 of 24 

Bank reconciliation is a close procedure the app can remind the closer about. An open worksheet does not block the trial balance. 

Recommended period model, decision D3: one row per company per calendar month, because Indonesian VAT and withholding periods are months. The alternative, a single locked_through date, is smaller and fits a generic ledger, but fights the tax calendar once phase 2 starts. The recommendation is months from the first schema, so phase 2 does not migrate history. A closed period keeps the reporting framework it was closed under ( framework_at_close ). 

## 7. Bank reconciliation 

The bank worksheet answers a different question from the trial balance: why does this cash account disagree with the bank's statement? Three meanings of "reconciliation" stay apart: 

|Job|What it changes|
|---|---|
|Trial balance|Nothing. It checks that posted debits equal posted credits.|
|Bank worksheet|Nothing, until someone posts a missing book item (a fee, interest, a dishonored<br>receipt) as its own journal.|
|Payment link|Which invoice or bill a payment settled. The general ledger already has the cash and<br>receivable or payable lines.|



The MVP worksheet matches statement lines to cash-ledger lines. Unmatched lines are reconciling items. Matching does not insert a journal. A bank feed that posts through a suspense account is out of scope; suspense is worth adding when a feed, not an employee, is the source of cash. Section 12 shows the worksheet on the worked example, where the outstanding VAT payment explains the gap without adding a journal. 

## 8. Reporting frameworks and their limits 

The company picks one framework, with an effective date. Veritas renders only that pack over the company's posted ledger lines. 

### SAK EMKM 

Read on the IAI-hosted SAK EMKM, copyright 2016, page 20: 

- Paragraph 3.9: the minimum set is the statement of financial position, the income statement, and the notes. 

- Paragraph 3.8: one comparative period, unless the standard says otherwise. 

- Paragraph 3.10: a complete set therefore covers two periods for each required statement, plus the related notes. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 7 of 24 

That page does not add a cash-flow statement or a statement of changes in equity to the minimum. This pass did not read every later page for an amendment. EMKM output in Aequitas is the three statements, with a comparative column; it does not offer a cash-flow statement as if the standard required one. The hosted page that was opened does not restate an effective date, so the product treats EMKM as available for the periods the company selects. 

Deterministic EMKM rendering rules in the MVP: 

- Contra balances: An account whose net balance sits on the side opposite its normal kind renders as a negative figure inside its home statement section rather than switching sections or taking an absolute value. 

- Comparative range: On the income statement, the comparative column covers the immediately preceding range of equal month length (prior month for a single-month run; prior fiscal year for a 12-month run). On the statement of financial position, it uses the end date of that preceding range. 

- Notes (Catatan atas Laporan Keuangan): Rendered as a structured basis-of-preparation header (company legal identity, SAK EMKM framework, accrual basis, historical cost convention, whole-rupiah presentation) followed by user-authored plain-text note disclosures stored for that period. 

### SAK Entitas Privat (SAK EP) 

IAI announcement, 7 December 2023: SAK EP is for an entity without public accountability that issues general-purpose financial statements. A publicly accountable entity uses it only when its regulator allows that. It replaces SAK ETAP. It is effective for periods beginning on or after 1 January 2025, with early adoption allowed from 1 January 2022 if disclosed. 

The IAI chapter list for the edition effective 1 January 2025 includes the statement of financial position (bab 4), the statement of comprehensive income and the income statement (bab 5), the statement of changes in equity (bab 6), the cash-flow statement (bab 7), and the notes (bab 8). Chapter bodies were not opened. Phase 3 may add those five statements over the same ledger; it may not invent line classifications for bab 6 or bab 7 before those chapters are read, and it may not relabel the EP pack as full SAK Indonesia. 

### SAK Indonesia 

IAI's 24 January 2025 update describes SAK Indonesia as the standards convergent with IFRS Accounting Standards, plus local standards issued by IAI's standards board. The presentation standard was not opened. sak_indonesia may be stored on the company, and report generation fails explicitly with "presentation standard not loaded" . Syariah standards are out of scope. 

### Report queries 

Reports are live queries over status = posted lines: 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 8 of 24 

- Trial balance at a date: Posted lines with entry_date ≤ as_of , grouped by account. Total debits and total credits must match. Zero-balance accounts may be omitted. 

- Ledger: Posted lines for one account in date order, with a running balance. 

- Income statement: Income and expense accounts within the requested date range. 

- Financial position: Assets, liabilities, and posted equity accounts at as_of , plus computed Saldo laba and Laba tahun berjalan so the accounting equation holds across years. 

- Document outstanding: Invoice or vendor bill total_idr minus linked unreversed posted payments. 

If a stored total ever disagrees with the sum of lines, the stored total is wrong. The MVP does not store report totals. 

## 9. Indonesian taxes, effective-dated 

Rates live in tax_rule rows: a source URL, effective_from , effective_to , a kind, base and rate fractions, and a predicate. The application does not ship a rate that has no row. A row is not edited after it has been used; a later rule is a new row. 

### 9.1 Bookkeeping currency, language, retention 

DJP's bookkeeping material dated 26 November 2026, describing UU KUP Pasal 28: a corporate taxpayer keeps books in Indonesia, in rupiah, in Indonesian, in Latin letters and Arabic numerals, covering assets, liabilities, equity, income, expenses, and sales and purchase data, enough to prepare a balance sheet and an income statement. The method may be accrual or cash, consistently, and a foreign language or a currency other than rupiah requires permission. Changes of method, fiscal year, or permission go through Coretax. 

The same DJP slide and the elucidation of UU 28/2007 on KUP, Pasal 28 ayat (11), state that books, records, and supporting documents, including electronic records, are kept for 10 years in Indonesia. Because a fiscal year's books stand as a unit and cumulative retained earnings (Saldo laba) depend on prior posted lines, retention is never shorter than 10 calendar years after the end of the fiscal year in which the entry falls. In the MVP, the engineering control is simpler: there is no delete operation at all on a posted journal, a posted line, a non-draft tax document, a posted invoice or payment, or an audit event, regardless of age. Unposted draft entries and draft_local tax documents never entered the books and may move to discarded without deleting rows. Voiding a posted event is a reversing entry, which stays in the books permanently. 

company.currency stays IDR and company.language stays id unless a bookkeeping_permission row exists with a Coretax reference. Account names are stored in Indonesian. An English screen is a label layer, not a second set of books. 

Money columns are 64-bit signed integers ( i64 in Rust). There is no float and no binary approximation. This pass did not open the ISO 4217 minor-unit table, so it does not claim a sen exponent. The product rule is whole rupiah because the books are rupiah. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 9 of 24 

### 9.2 PKP is a dated fact 

DJP's corporate PKP page, published and updated 20 November 2026: an entrepreneur who supplies taxable goods or taxable services must be confirmed as a PKP, except a small entrepreneur whose limit the Minister sets (gross turnover threshold stated as above Rp4,800,000,000, with an exception read for gold-jewelry entrepreneurs). Confirmation is by application or ex officio, and a small entrepreneur may opt in. 

That threshold is context; the app does not auto-switch PKP status from turnover and does not encode the gold-jewelry exception until loaded as its own rule row. pkp_registration is entered explicitly with status ( non_pkp or pkp ) and effective_masa (first day of the tax month). A supply dated before effective_masa cannot carry output VAT. A non-PKP purchase is recorded at gross cost with no input-VAT asset. Charging VAT without confirmation, and failing to charge it after confirmation, are both wrong. Decision D1 asks which the first company is. 

### 9.3 The one VAT rule that is confirmed 

PMK 131/2024, JDIH record: stipulated and promulgated 31 December 2024, effective 1 January 2025, status in force until revoked (berlaku s.d. Dicabut means in force, not revoked). The record showed no amendment history on 3 December 2026, though a later instrument can exist without a history link on that page. 

The JDIH abstract and summary, as read: 

- Import and supply of taxable goods, and the related services and cross-border uses named in the summary, are charged at 12% of the tax base. 

- For taxable goods that are not luxury goods, for taxable services, and for the cross-border uses named in the summary, the base is a nilai lain equal to 11/12 of the import value, selling price, or compensation. VAT is 12% of that base. 

- Luxury taxable goods use the selling price or import value as the base. The luxury annex and January 2025 transition were not opened. Luxury cannot be invoiced in Aequitas. 

- A PKP that already uses a nilai lain or a specific amount under a separate regulation is outside Pasal 2 and Pasal 3 of PMK 131. DJP's regulation list titles PMK 11/2025 (4 February 2025) as that kind of separate instrument; its formulas were not read, and those supplies cannot be invoiced in Aequitas. 

- When the selling price divides evenly by 12, 12% × (11/12 × price) equals 11% × price. The buyer pays selling price plus VAT, not taxable base plus VAT. Revenue is the selling price; DPP is stored beside it. 

The only active VAT rule in the first tax release is pmk131-ordinary , with base ratio 11/12 and rate ratio 12/100 : 

exact rational dpp = harga_jual_idr × 11 / 12 exact rational ppn = dpp_idr × 12 / 100 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 10 of 24 

Both divisions produce exact whole rupiah only when harga_jual_idr is a multiple of 300 (the least common multiple of 12 and 100). Amounts such as 12,000,000 and 2,400,000 divide evenly; common commercial prices such as 10,000,000 leave a remainder ( 110,000,000 / 12 ). 

No DJP or Coretax rounding rule was read on this pass, so Aequitas does not invent a rounding direction: 

1. On a local draft ( draft_local ), if harga_jual_idr is a multiple of 300, the app fills exact dpp_idr and ppn_idr . Otherwise, VAT stays uncomputed until the Coretax document exists. 

2. To post a PKP VAT line ( issued_in_coretax or approved ), dpp_idr and ppn_idr are entered from the Coretax document and checked in integer arithmetic so each lies strictly within 1 rupiah of the rule's exact fraction: 

|dpp_idr × 12 − harga_jual_idr × 11| < 12 |ppn_idr × 100 − dpp_idr × 12| < 100 

When harga_jual_idr divides evenly by 300, only the exact integer figures pass (an off-by-1 error yields difference 12 or 100 and fails). When division leaves a remainder, either 1-rupiah rounding direction issued by Coretax passes, while an unissued guess or typo outside 1 rupiah is rejected. The user cannot tick "luxury" or "special base" by hand. A posted VAT line stores harga_jual_idr , dpp_idr , ppn_idr , and tax_rule_id . Revenue is always credited for harga_jual_idr . 

Worked check: harga_jual_idr 12,000,000 (multiple of 300) yields exact DPP 11,000,000, PPN 1,320,000, revenue credit 12,000,000, and customer receivable 13,320,000. For harga_jual_idr 10,000,000, local draft calculation declines to guess; once issued_in_coretax , Coretax figures such as DPP 9,166,667 and PPN 1,100,000 satisfy both bounds ( |110,000,004 − 110,000,000| = 4 < 12 and |110,000,000 − 110,000,004| = 4 < 100 ) and post with revenue credited for 10,000,000. 

### 9.4 Input VAT 

PMK 131's summary says input VAT on taxable purchases may be credited under the tax rules, without listing exclusions or the crediting window. Until that list is loaded: 

- If a PKP vendor bill or purchase posts while its faktur_masukan is issued_in_coretax (not yet approved ) or has creditable = false , input VAT debits ppn_masukan_held . 

- When a preparer later marks that faktur_masukan as approved under a rule with creditable = true , the app drafts a reclassification entry (debit ppn_masukan , credit ppn_masukan_held , source_type = tax_credit_approval , source_id = tax_document.id ) for a reviewer to post 

- in an open period. 

- If the faktur_masukan is already approved and creditable = true when the purchase itself posts (as in section 12), the purchase debits ppn_masukan directly. 

- Anything remaining in ppn_masukan_held stays out of the monthly VAT settlement draft. A nonPKP has neither account and books gross cost. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 11 of 24 

### 9.5 Withholding, payroll, and the 0.5% final tax 

Withholding is per document and never a company-wide tax mode: 

- Vendor Pasal 23 withholding: When paying a vendor for a Pasal 23 service or rent, debit the gross fee to expense and credit a withholding liability only when the line references a loaded Pasal 23 tax_rule . Statute text and service lists were not opened on this pass, so no Pasal 23 rate ships by default; the 2% in section 12 is an illustrative fixture only. 

- Customer withholding on company sales: Credit revenue for the full selling price, and on payment link bupot_received to debit prepaid income tax alongside cash received. Revenue is never reduced. 

- Payroll (PPh Pasal 21): Credit utang_pph21 for the exact amount on the e-Bupot. The MVP does not compute TER (effective monthly rate) brackets; PMK 168/2023 tables were not read. Corporate income tax: Not computed in any of the three phases. 

PP 20/2026 (stipulated, promulgated, and effective 22 April 2026, status berlaku, amending PP 55/2022) and DJP's FAQ dated 26 November 2026 describe extending the 0.5% final income tax for individuals and one-person companies (perseroan perorangan) within Rp4.8 billion gross turnover, without naming a multi-shareholder PT in the paragraph read. Accordingly, there is no 0.5% calculation for legal_form of pt , cv , or firma . A later verified eligibility record may enable a final-tax expense for a named subject, which is tax expense rather than a credit against ordinary income tax. 

### 9.6 What tax code must not assume 

Unread, so not coded: the PMK 131 luxury annex; PMK 11/2025 formulas and any amendment; Pasal 23 rates and service lists; the PPh 21 TER table; the input-VAT exclusion list and credit window; NITKU digit length; the full PP 20/2026 transition; the consolidated UU KUP PDF after 2007. Gold jewelry is not coded as a special case. 

## 10. Coretax boundaries 

Coretax is DJP's system. Aequitas is not a channel of it in the MVP. 

DJP Coretaxpedia (updated 17 September 2025) cites Pasal 44 of PER-11/PJ/2025 for an e-Faktur upload deadline of the 20th of the following month. An indexed DJP news item dated 14 November 2026 also describes PER-11 as assigning serials on upload, limiting paper invoices to force majeure, accepting NIK as NPWP, and requiring invoicing at delivery or payment receipt, whichever comes first (direct fetch of pajak.go.id/en/node/117035 returned an error page, so it is not treated as a stable link). PER-12/PJ/2026 (28 September 2026) amends PER-11; its articles were not opened, so upload deadlines, serial format, and NIK formatting are not acceptance tests. 

The product boundary does not depend on those unread articles: 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 12 of 24 

- tax_document.coretax_number is nullable. Status moves draft_local → issued_in_coretax 

- → approved , or to rejected or cancelled . 

- Aequitas never generates a tax-invoice serial or withholding-slip number. A user types or pastes the number Coretax returned. 

- A PKP customer invoice or PKP vendor bill may be drafted locally while its linked faktur_keluaran or faktur_masukan is draft_local , but the invoice or bill stays unposted to 

- the ledger until the tax document reaches issued_in_coretax (or approved ), producing one combined journal entry per supply or purchase as shown in section 12. 

- e-Bupot follows the same boundary: the books store the withholding amount and the Coretax reference. 

- No Coretax API client and no PJAP (application-provider) integration in any of the three phases. 

- Identity columns: npwp16 on the company and nitku as a place ID. Tax documents copy counterparty NPWP and NITKU as entered without rewriting a branch into a head office or enforcing an unread digit regex. 

- PMK 81/2024 (listed 14 October 2024 as the core tax administration regulation) was not read and is not implemented. 

## 11. Data, integrity, and security 

Proposed entities, for the founder to accept with the database decision. Names can change; the constraints cannot. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 13 of 24 

company(id, legal_name, legal_form, npwp16, nitku, language, currency, fiscal_year_start_month, framework, framework_effective_from, solo_operator) legal_form: pt | cv | firma | perseroan_perorangan | koperasi | orang_pribadi framework: emkm | ep | sak_indonesia language default id; currency default IDR; solo_operator default false pkp_registration(id, company_id, status, effective_masa, ended_on) status: non_pkp | pkp bookkeeping_permission(id, company_id, kind, coretax_ref, effective_from) tax_rule(id, source_url, effective_from, effective_to, kind, base_num, base_den, rate_num, rate_den, creditable_allowed, predicate) first row only: pmk131-ordinary, kind ppn, base 11/12, rate 12/100, predicate luxury = false and separate_nilai_lain = false, effective_from 2025-01-01, source the PMK 131 JDIH URL account(id, company_id, code, name_id, kind, parent_id, is_group, active) kind: asset | liability | equity | income | expense party(id, company_id, code, name, kind, npwp16, nitku, active) kind: customer | vendor | both tax_document(id, company_id, kind, party_id, document_date, masa_year, masa_month, coretax_number, coretax_status, tax_rule_id, harga_jual_idr, dpp_idr, tax_idr, creditable) kind: faktur_keluaran | faktur_masukan | bupot_issued | bupot_received coretax_status: draft_local | issued_in_coretax | approved | rejected | cancelled creditable default false invoice(id, company_id, kind, party_id, document_number, document_date, due_date, subtotal_idr, tax_document_id, total_idr, status) kind: customer_invoice (phase 1) | vendor_bill (phase 2) status: draft | posted | voided | discarded payment(id, company_id, direction, invoice_id, party_id, payment_date, cash_account_id, cash_amount_idr, withheld_tax_amount_idr, tax_document_id, status) direction: inbound | outbound status: draft | posted | voided | discarded journal_entry(id, company_id, entry_date, period_year, period_month, status, memo, source_type, source_id, idempotency_key, reversal_of_entry_id, drafted_by, posted_by, posted_at) status: draft | posted | discarded source_type: manual | customer_invoice | vendor_bill | payment | tax_credit_approval | vat_settlement | reversal journal_line(id, company_id, journal_entry_id, line_no, account_id, party_id, tax_document_id, debit_idr, credit_idr, memo) debit_idr and credit_idr are 64-bit integers ≥ 0; exactly one is > 0 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 14 of 24 

Every business row carries company_id , and all queries are scoped to it. Phase 1 can operate one company; the key is present from day one so adding a second company requires no migration. 

### Integrity: 

- The posting transaction in section 5 is the only way a line becomes visible to reports. 

- UNIQUE (company_id, idempotency_key) on journal_entry . 

- Partial unique constraint on journal_entry(company_id, source_type, source_id) where source_id is not null and the entry is posted and not referenced by a posted reversal. 

- Partial unique constraint on journal_entry(reversal_of_entry_id) where status = posted and reversal_of_entry_id is not null. 

- No UPDATE and no DELETE path on posted journal_entry rows (even when later reversed), posted journal_line rows, non-draft tax_document rows, or audit_event rows. 

- Effective-dated and audited settings: legal form, NPWP, framework, PKP registration, bookkeeping permission, solo_operator , and tax-rule activation. Each audit row stores the legal instrument or user reason. 

- NPWP and NITKU are never written to client-visible logs. Access control and encryption at rest are part of database approval, not an unverified vendor claim. 

### Security: 

- Authorization is enforced in apps/api ; the form library is never the authority. 

- Secrets and Cloudflare bindings remain in Worker Env and are never shipped to the browser. 

- The auth provider is undecided; whichever provider is approved, roles remain in membership and membership_role . 

- apps/web calls apps/api over HTTP and never links Rust crates. apps/docs reads no 

- accounting state. 

- Integer money only ( i64 in Rust, BIGINT / INTEGER in SQL). A float column is a defect. 

Database: Not selected. Cloudflare D1 and Postgres via Hyperdrive are the candidates, and they differ in transaction semantics. Postgres via Hyperdrive supports interactive multi-statement SQL transactions ( SELECT ... FOR UPDATE ), matching section 5 directly. Cloudflare D1 executes noninteractive SQLite batches over RPC without row locks; choosing D1 requires expressing section 5 as a single conditional SQL batch or serializing writes per company through a Durable Object. Neither is approved. crates/store stays free of Worker types and drivers until D5 is decided. No SQL migration is authorized by this PRD. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 15 of 24 

## 12. Worked example 

Fixture parameters: December 2026 (first month of operation; no prior fiscal year). PKP for the whole month. Framework SAK EMKM. Rule pmk131-ordinary . No luxury item, no PMK 11 object, no 0.5% final tax, and no corporate income tax. Service withholding uses an illustrative 2% ( 48,000 = 2% × 2,400,000 ), which is not a shipped rule row. PPh 21 is an entered e-Bupot amount of 200,000. Purchase tax invoices are already approved and creditable , debiting PPN masukan directly (the holding path is acceptance scenario Phase 2 #5). 

The goods sale does not relieve inventory and does not recognize cost of goods sold. Inventory stays on the statement of financial position, so profit below is not a trading gross margin. Inventory costing is out of scope. 

### 12.1 Opening capital 

|Account|Debit|Credit|
|---|---|---|
|Kas|20,000,000|0|
|Modal disetor|0|20,000,000|



### 12.2 Sale of ordinary goods 

Harga jual 12,000,000. DPP = 11/12 × 12,000,000 = 11,000,000. PPN = 12% × 11,000,000 = 1,320,000. Customer owes 13,320,000. Cash has not moved. 

|Account|Debit|Credit|
|---|---|---|
|Piutang usaha|13,320,000|0|
|Pendapatan|0|12,000,000|
|Utang PPN keluaran|0|1,320,000|



### 12.3 Inventory purchase, on credit 

Harga jual 6,000,000. DPP 5,500,000. PPN 660,000. Payable 6,660,000. 

|Account|Debit|Credit|
|---|---|---|
|Persediaan|6,000,000|0|
|PPN masukan|660,000|0|
|Utang usaha|0|6,660,000|



### 12.4 Service, paid, with illustrative withholding 

Fee 2,400,000 (divisible by 300). DPP 2,200,000. PPN 264,000. Illustrative PPh 23 = 48,000. Cash paid = (2,400,000 + 264,000) − 48,000 = 2,616,000. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 16 of 24 

|Account|Debit|Credit|
|---|---|---|
|Beban jasa|2,400,000|0|
|PPN masukan|264,000|0|
|Utang PPh 23|0|48,000|
|Kas|0|2,616,000|



### 12.5 Payroll 

Gross 5,000,000. e-Bupot PPh 21 = 200,000. Net cash 4,800,000. 

|Account|Debit|Credit|
|---|---|---|
|Beban gaji|5,000,000|0|
|Utang PPh 21|0|200,000|
|Kas|0|4,800,000|



### 12.6 VAT settlement 

Output VAT 1,320,000. Creditable input VAT 660,000 + 264,000 = 924,000. Cash paid 396,000. Both VAT accounts end at zero. 

|Account|Debit|Credit|
|---|---|---|
|Utang PPN keluaran|1,320,000|0|
|PPN masukan|0|924,000|
|Kas|0|396,000|



Every journal balances. Together the six entries total 48,964,000 in gross debits and 48,964,000 in gross credits. The trial balance below is smaller because it nets each account; output VAT and input VAT net to zero and are omitted. 

### 12.7 Trial balance, after posting 

|Account|Debit|Credit|
|---|---|---|
|Kas|12,188,000|0|
|Piutang usaha|13,320,000|0|
|Persediaan|6,000,000|0|
|Beban jasa|2,400,000|0|
|Beban gaji|5,000,000|0|
|Utang usaha|0|6,660,000|



Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 17 of 24 

|Account|Debit|Credit|
|---|---|---|
|Utang PPh 23|0|48,000|
|Utang PPh 21|0|200,000|
|Modal disetor|0|20,000,000|
|Pendapatan|0|12,000,000|
|Total|38,908,000|38,908,000|



Kas: 20,000,000 − 2,616,000 − 4,800,000 − 396,000 = 12,188,000 . PPh 23 and PPh 21 remain liabilities because they are settled separately from VAT. 

### 12.8 EMKM income statement, December 2026 

Comparative column is zero because the fixture has no prior period. Corporate income tax is omitted on purpose. 

|Line item|December 2026|Comparative|
|---|---|---|
|Pendapatan|12,000,000|0|
|Beban jasa|2,400,000|0|
|Beban gaji|5,000,000|0|
|Laba (12,000,000 − 2,400,000 − 5,000,000)|4,600,000|0|



### 12.9 EMKM statement of financial position, 31 December 2026 

|Line item|31 Dec 2026|Comparative|
|---|---|---|
|Kas|12,188,000|0|
|Piutang usaha|13,320,000|0|
|Persediaan|6,000,000|0|
|Aset|31,508,000|0|
|Utang usaha|6,660,000|0|
|Utang PPh 23|48,000|0|
|Utang PPh 21|200,000|0|
|Liabilitas|6,908,000|0|
|Modal disetor|20,000,000|0|
|Saldo laba|0|0|
|Laba tahun berjalan|4,600,000|0|
|Ekuitas|24,600,000|0|



Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 18 of 24 

Line item 31 Dec 2026 Comparative Liabilitas + ekuitas 31,508,000 0 

Saldo laba is zero because no prior fiscal year exists; Laba tahun berjalan is the computed currentyear profit, not a posted closing line. Assets (31,508,000) equal liabilities (6,908,000) plus equity (24,600,000). No cash-flow statement is produced under EMKM. Under SAK EP, the same books would add a statement of changes in equity (opening capital 20,000,000 + profit 4,600,000 = ending equity 24,600,000) and a cash-flow statement ending at cash 12,188,000 once bab 6 and bab 7 are read. 

### 12.10 Bank worksheet, same evening 

The bank statement still shows 12,584,000 (book cash before the 396,000 VAT payment cleared). The worksheet does not post. 

|Reconciliation line|Rupiah|
|---|---|
|Balance on the bank statement|12,584,000|
|Less outstanding payment (VAT settlement)|396,000|
|Adjusted bank balance|12,188,000|
|Balance in Kas|12,188,000|
|Book adjustments|0|
|Adjusted book balance|12,188,000|



A later bank fee would be a new posted journal (debit bank-fee expense, credit Kas). Until that entry exists, the trial balance stays unchanged and the worksheet displays any book difference. 

## 13. Acceptance scenarios 

Each scenario names the observable result. "It balances" is not enough. 

### Phase 1, no tax lines 

1. Posting the opening entry yields Kas 20,000,000, modal disetor 20,000,000, equal trial-balance columns, and a balanced statement of financial position. Repeating the post with the same idempotency_key returns the single entry; concurrent attempts on the same source leave one 

journal entry and Kas 20,000,000, not 40,000,000, rejecting conflicting duplicates with 409 . 

2. An entry whose debits do not equal credits is rejected, leaving no posted row behind. 

3. A draft or discarded entry is absent from the trial balance, financial statements, and party balances. 

4. A one-sided entry, a negative amount, both debit and credit on one line, a zero line, or a group/inactive account is rejected. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 19 of 24 

5. Updating or deleting a posted header or posted line is rejected. Reversing the opening entry posts a new swapped entry with reversal_of_entry_id set, keeps the original in status = posted , blocks a second reversal, and nets the trial balance to zero. 

6. A post dated in a locked month is rejected, and a post racing the lock does not land in the locked month. Across a fiscal year boundary, prior-year net profit moves automatically into Saldo laba while current-year net profit appears in Laba tahun berjalan. 

7. A preparer cannot post or lock. A reviewer cannot post a draft they created (unless company.solo_operator is true , which logs self_posted = true ) and cannot lock. A closer 

can lock/reopen and cannot change PKP. An admin without Reviewer cannot post. An auditor cannot write or hold another role. Every lock, reopen, and settings change writes an immutable audit row. 

8. Deleting any posted journal, posted line, non-draft tax document, posted invoice/payment, or audit event is rejected regardless of date; discarding an unposted draft hides it from reports without deleting rows. 

9. EMKM report generation emits the three statements (financial position, income statement, and structured notes) with a deterministic comparative column, and does not emit a cash-flow statement. sak_indonesia fails with "presentation standard not loaded" . 

10. Currency other than IDR or language other than id is rejected unless a bookkeeping_permission row with a Coretax reference is present. 

11. The bank worksheet never changes Kas. For the opening entry alone (statement 20,000,000 and book 20,000,000), matching posts nothing. 

12. A second full payment of the same invoice is rejected, an unreversed payment blocks reversing its invoice, and the first payment credits the receivable rather than income. 

13. 0.10 + 0.20 is not a money test. Money is 64-bit integer rupiah; any float or binary decimal column is a failing check. 

### Phase 2, the section 12 fixture 

1. pmk131-ordinary on harga_jual_idr 12,000,000 stores exact DPP 11,000,000 and PPN 1,320,000, and credits revenue 12,000,000. 

2. harga_jual_idr 10,000,000 under pmk131-ordinary does not auto-fill VAT while draft_local ; once issued_in_coretax , Coretax figures within 1 rupiah of the rational formula 

(such as DPP 9,166,667 and PPN 1,100,000) post cleanly, while DPP 9,166,600 or PPN 1,200,000 is rejected. 

3. An item flagged luxury, or flagged as a separate nilai lain object, cannot use pmk131-ordinary . 

4. A non-PKP company, or a supply dated before effective_masa , cannot post output VAT or an output tax invoice. 

5. Input VAT posted while faktur_masukan is unapproved or creditable = false stays in ppn_masukan_held , is excluded from VAT settlement, and moves to ppn_masukan only after a 

reviewer posts the tax_credit_approval transfer entry. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 20 of 24 

6. The section 12 settlement leaves both VAT accounts at zero and reduces Kas by 396,000. Trial balance totals 38,908,000 = 38,908,000; profit is 4,600,000; assets equal liabilities plus equity at 31,508,000. 

7. The bank worksheet in section 12 leaves Kas untouched, reconciling both adjusted bank and adjusted book to 12,188,000. 

8. A Pasal 23 line without a loaded rule ID does not withhold. Customer withholding linked via bupot_received settles the receivable alongside cash without reducing revenue. The illustrative 

48,000 appears only when a test loads that rate explicitly. 

9. A pt , cv , or firma company has no 0.5% final-tax calculation. 

10. PPh 21 on the payroll entry equals the stored e-Bupot amount (200,000), and net cash (4,800,000) plus that amount equals gross pay (5,000,000). 

11. Posting a PKP customer invoice or PKP vendor bill is rejected while its tax document is still draft_local . 

12. Two concurrent posts of the sale leave one receivable of 13,320,000, not 26,640,000. 

### Phase 3 

1. SAK EP report generation for the section 12 fixture includes a statement of changes in equity showing 20,000,000 + 4,600,000 = 24,600,000 and a cash-flow statement whose ending cash is 12,188,000, with profit unchanged at 4,600,000. Specific line labels inside those two statements wait until bab 6 and bab 7 are read. 

## 14. Architecture 

Telescopic monorepo where dependencies point strictly inward: 

|Workspace layer|Responsibility and boundary|
|---|---|
|crates/core|Pure Rust accounting and tax validation rules. Zero database, HTTP, or Worker<br>runtime dependencies.|
|crates/store|Persistence traits and transaction coordination. Depends only on<br>core ; free of<br>Worker types and drivers until D5 is approved.|
|apps/api|Rust Cloudflare Worker (<br>workers-rs ). Authenticates, enforces roles, and invokes<br>coreinside<br>storetransactions.|
|apps/web|Accounting UI (Next.js App Router on Cloudflare Workers via OpenNext). Calls<br>apps/apiover HTTP; never computes official VAT in browser code.|
|apps/docs|Operator and engineer documentation (Next.js + Fumadocs via OpenNext). Isolated<br>from accounting state and<br>apps/web .|



Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 21 of 24 

The seven domain folders are mirrored under src/<area>/ across core , store , api , and web : accounts (chart of accounts and party ), journal ( journal_entry , journal_line , invoice , and payment ), ledger (account running-balance queries), closing ( period and bank_statement_line ), reporting (trial balance and statement packs), tax ( pkp_registration , tax_rule , and tax_document ), and audit ( audit_event ). Shared JS packages appear under packages/ only when reused by a second app. 

The scaffold declares @opennextjs/cloudflare for both Next.js apps and worker for the API. This PRD claims no deployed environment or working screen beyond the scaffold read on 3 December 2026. UI targets shadcn/ui ; no accounting form ships until D4 picks the form library, and server validation errors map directly to the failing field. JS tasks run via pnpm until D6 evaluates Turborepo. 

## 15. Phasing, exclusions, and decisions 

### Phases 

- Phase 1: Whole-rupiah double entry, Indonesian chart of accounts, parties, journal, ledger, trial balance, EMKM three statements (with comparative column, Saldo laba / Laba tahun berjalan split, and structured notes), multi-role memberships across the five roles, append-only audit, monthly period lock/reopen, permanent no-delete on posted records, customer invoice, linked customer payment, linked reversals, manual journal, and non-posting bank worksheet. No tax invoice and no VAT accounts. 

- Phase 2: PKP effective date, pmk131-ordinary integer VAT rule, vendor bills, tax-document register with Coretax numbers typed or pasted, ppn_masukan_held and reviewed credit-approval transfers, closer-posted VAT settlement draft, payroll and vendor journals accepting e-Bupot amounts or loaded rule IDs, and non-PKP enforcement. Blocked until D1 is answered. 

- Phase 3: SAK EP five-statement pack over the same ledger after bab 6 and bab 7 are read far enough to name lines, plus dated final-tax eligibility records only after PP 20/2026 articles are loaded per legal form. 

### Out of scope for all three phases 

Coretax API and PJAP; luxury-goods VAT; PMK 11/2025 objects; PPh 21 TER tables; corporate income tax; the input-VAT exclusion list; NITKU format validation; a 0.5% switch on a normal PT; inventory costing and cost of goods sold; fixed assets and depreciation; deferred revenue schedules; bank-feed import and suspense accounts; multi-currency books; syariah standards; cryptographic hash chains; irreversible period locks; monthly closing journals; a cash-flow statement inside the EMKM pack; and English or USD books without a recorded Coretax permission row. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 22 of 24 

### Decisions for the founder 

|ID|Question|Recommendation|Blocks|
|---|---|---|---|
|D1|Is the first company already a<br>PKP?|Do not default. Yes charges VAT from<br>effective_masa ; No books gross purchases<br>and forbids output VAT.|Phase 2|
|D2|Allow an optional<br>solo_operatorcompany<br>override when a company has<br>only one finance employee?|Keep<br>solo_operator = falseby default.<br>Multi-role membership already lets a two-person<br>team separate drafting from posting. Allow an<br>Admin -toggled, audited override only if single-<br>person operation is needed.|Phase 1 roles|
|D3|Monthly period rows, or one<br>locked_throughdate?|Monthly rows, matching the Indonesian monthly<br>taxmasafrom the first schema.|Phase 1 schema|
|D4|React Hook Form or TanStack<br>Form?|Either works with<br>shadcn/ui . Pick before<br>building the first accounting form.|First accounting<br>form|
|D5|Which database: Postgres via<br>Hyperdrive or Cloudflare D1?|None until approved. Prefer Postgres via<br>Hyperdrive for interactive SQL transactions<br>(<br>FOR UPDATE ) in<br>crates/store ; choose<br>D1 only if accepting single-batch conditional<br>SQL or a per-company Durable Object write<br>gate. 64-bit integer rupiah fits both.|Any persisted<br>books|
|D6|Adopt Turborepo?|No, until<br>pnpmworkspace scripts prove to be a<br>bottleneck.|Nothing|
|D7|Whole rupiah, exact VAT on<br>multiples of Rp300, and Coretax-<br>entered DPP/PPN checked<br>within 1 rupiah when division<br>leaves a remainder?|Yes. Pure exact division rejects every price not<br>divisible by 300 (including Rp10,000,000).<br>Checking Coretax-issued integers within 1<br>rupiah keeps books in integer rupiah without<br>inventing an unread DJP rounding rule.|Phase 2|
|D8|Accrual only in the MVP?|Yes. Cash basis remains a separate future<br>question.|Phase 1|
|D9|Leave the 0.5% final tax off for<br>PT, CV, and firma?|Yes, until an explicit eligibility record is loaded<br>from PP 20/2026.|Phase 2|
|D10|Which auth provider?|None until approved. Roles remain in<br>membershipand<br>membership_role<br>regardless of provider.|First shared login|
|D11|Indonesian as the first language<br>of<br>apps/docs ?|Yes. Operator docs start in Indonesian; the legal<br>language of the books stays Indonesian either<br>way.|Docs content|



Legal form of the first company can default, for the tax switch only, to "not on the 0.5% final tax." That is the safe side for a normal PT and makes no guess about PKP status. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 23 of 24 

## 16. Sources checked, and what was not 

Checked online on 3 December 2026: 

- PMK 131/2024 JDIH record, summary, and abstract extract (record URL timed out on a later check with curl error 35; summary URL returned HTTP 200 on one check and timed out on a later check): https://jdih.kemenkeu.go.id/dok/pmk-131-tahun-2024 and https://jdih.kemenkeu.go.id/ <u>dok/pmk-131-tahun-2024/summary</u> 

- DJP corporate PKP page, updated 20 November 2026: https://www.pajak.go.id/id/wajib-pajak/b <u>adan/pendaftaran/pengukuhan-pkp</u> 

- PP 20/2026, JDIH BPK, status berlaku, 22 April 2026: https://peraturan.bpk.go.id/Details/3494 <u>15/pp-no-20-tahun-2026</u> 

- DJP FAQ on PP 20/2026, 26 November 2026: https://www.pajak.go.id/id/edukasi-pajak/sumber -belajar-pajak/faq-pp-nomor-20-tahun-2026-penyesuaian-pengaturan-di-bidang-pajak-penghasil <u>an-20261020</u> 

- DJP bookkeeping material, 26 November 2026, including the 10-year retention slide: https://ww <u>w.pajak.go.id/id/edukasi-pajak/sumber-belajar-pajak/kewajiban-pembukuan-bagi-wajib-pajak-2 0261027</u> 

- Elucidation of UU 28/2007, Pasal 28 ayat (11), 10-year retention (extract read; direct PDF download timed out): https://jdih.kemenkeu.go.id/api/download/41f6943a-e61f-49cb-9e3f-c33d <u>e38230cf/28TAHUN2007UU.pdf</u> 

- IAI SAK EMKM page 20, paragraphs 3.8–3.10, copyright 2016: https://www.iaiglobal.or.id/v03/fi <u>les/file_sak/emkm/files/basic-html/page20.html</u> 

- IAI SAK EP announcement, 7 December 2023: https://web.iaiglobal.or.id/Berita-IAI/detail/stand <u>ar_akuntansi_keuangan_indonesia_untuk_entitas_privat</u> 

- IAI SAK EP chapter list, effective 1 January 2025: https://web.iaiglobal.or.id/SAK-EP-Efektif/SA <u>K%20Entitas%20Privat%20Efektif%20Per%201%20Januari%202025</u> 

- IAI SAK Indonesia update, 24 January 2025: https://web.iaiglobal.or.id/Berita-IAI/detail/standa <u>r_akuntansi_keuangan_indonesia_efektif_per_1_januari_2025</u> 

- DJP Coretaxpedia on a nil VAT return, citing Pasal 44 PER-11/PJ/2025 for the 20th upload deadline (updated 17 September 2025; HTTP 200): https://pajak.go.id/id/coretaxpedia/lapor-pp <u>n-nihil</u> 

- PER-11/PJ/2025 entry (22 May 2025) and PER-12/PJ/2026 amendment entry (28 September 2026), both HTTP 200: https://www.pajak.go.id/en/regulations/G61yQy51RD-per-11-pj-2025 and https://www.pajak.go.id/en/regulations/yNdK4DJlB8-per-12-pj-2026 

- DJP learning page on PER-12, 20 November 2026: https://www.pajak.go.id/id/edukasi-pajak/su <u>mber-belajar-pajak/per-12-pj-2026</u> 

Not re-opened on this pass, and not used as acceptance tests: PMK 131 article text beyond the abstract and summary; PMK 11/2025 formulas; PMK 81/2024 articles; PMK 197/2013 (the PKP threshold is cited from the DJP page, not from that PMK); Pasal 23 rate text; PPh 21 tables; the NITKU Coretaxpedia page; the consolidated KUP statute; SAK EP bab 6 and bab 7; the SAK Indonesia presentation standard; and the ISO 4217 minor-unit table. 

Repo files read, not modified: README.md , workspace and package manifests, apps/api fetch handler, apps/web home page, and the layer READMEs needed to confirm the split. No build, no deploy, and no accounting test was run, because the cycle is not implemented. 

Aequitas Product Requirements · Founder Review (3 December 2026) 

Page 24 of 24 

