---
title: "Product Requirements (previous version, archived)"
description: "Archived: superseded by prd.md. Kept for history only."
---

# Aequitas product requirements

Status: founder review. Date checked: 3 December 2026. This file is the decision document. It is not legal advice, not a tax return, and not a claim that any accounting feature is built or deployed.

Reader: a software engineer who has not kept books. Indonesian terms are glossed on first use. Amounts are whole rupiah. Grouping commas are for reading and are not a decimal mark. Indonesian orthography writes the same amounts with a dot (`Rp12.188.000`).

Provenance: the repo `README.md` as read on this date, plus two internal working papers (Indonesia product design, and the accounting-cycle note). Law statements below were checked against the cited official pages on 3 December 2026. Where a page was not opened, the rule is not treated as confirmed.

## 1. Executive product goal

Aequitas is the shared ledger for an Indonesian company whose employees divide the work of the books. One person drafts, another posts, another locks the period, and an auditor can read what happened. The product carries a business event from a draft journal to financial statements, and it keeps the tax facts that those books depend on, dated to the rule that was in force.

The first release proves double-entry in whole rupiah, in Indonesian, under SAK EMKM (the micro, small, and medium-entity standard). Value-added tax for an ordinary taxable entrepreneur comes second, and only for the one rule that was read. Aequitas stores the numbers the Directorate General of Taxes (DJP) system, Coretax, issues. It does not issue tax-invoice serials or withholding slips.

Working name: Aequitas, Latin for fairness and balance, in the Cunilab ecosystem. Proposed mark: balanced scales. Proposed palette, not a build requirement: Obsidian `#111B19`, Emerald `#28483E`, Antique Gold `#C6AA73`, Parchment `#E9D9B7`. Module names below are provisional.

## 2. Confirmed, proposed, and open

**Confirmed** means a founder instruction already given, or a rule read from an official page cited in section 16.

**Proposed** means the MVP shape recommended here. It is ready to build after the founder accepts the decision row in section 15. It is not built.

**Open** means a question that blocks the phase named on that row.

| Item | Class |
| --- | --- |
| Multi-employee Indonesian company ledger; accrual statements are the goal | Confirmed product goal |
| Separate `apps/web` (accounting) and `apps/docs` (Fumadocs); Cloudflare Workers is the deployment target | Confirmed by the founder on 3 December 2026, and matched by the workspace as read |
| Rust domain in `crates/core`, persistence in `crates/store`, HTTP in `apps/api` (`workers-rs`) | Confirmed repo convention |
| Seven areas mirrored in core, store, api, and web: `accounts`, `journal`, `ledger`, `closing`, `reporting`, `tax`, `audit` | Confirmed repo convention |
| Provisional module names: Ordo, Tabula, Codex, Libra, Veritas, Sigillum, Vestigium. Tax has no brand name | Confirmed as provisional |
| React form library undecided (React Hook Form or TanStack Form) | Open, before the first accounting form |
| Turborepo | Open. The README records it as pending. The workspace uses pnpm |
| Database, file storage, auth provider, router crates beyond `worker`, shadcn component install, boundary lint | Open. Proposals only. No schema until the database is approved |
| Whole-rupiah money, the five roles, monthly periods, accrual only, no 0.5% final-tax switch for a normal PT | Proposed. Decision rows in section 15 |
| PMK 131/2024 ordinary VAT formula, from 1 January 2025, for a confirmed PKP | Confirmed law for that narrow case. Not a default company setting |
| PKP status of the first company | Open. Blocks phase 2 |

Nothing in the tree implements this cycle. As read on 3 December 2026: `apps/api` answers `/health` and returns 404 otherwise; `crates/core` and `crates/store` declare modules and have no database dependency; `apps/web` renders the name and the tagline; `apps/docs` is a separate Fumadocs app. Those are scaffold facts, not features.

## 3. Words an engineer needs

A **journal entry** is one business event written as two or more lines. Each line is a **debit** or a **credit** to an account. The words are sides of the entry. They do not mean good, bad, money in, or money out.

Five kinds of account are enough:

| Kind | Normal increase | Statement |
| --- | --- | --- |
| Asset | Debit | Financial position |
| Expense | Debit | Income |
| Liability | Credit | Financial position |
| Equity | Credit | Financial position |
| Income | Credit | Income |

Income increases equity. Expense decreases equity. That is why this equation can stay true after every posted entry:

**Assets = Liabilities + Equity**

Equity here includes the current period's profit, computed from income and expense. The software does not need a monthly closing journal to make the equation true.

**Accrual** records income when it is earned and an expense when it is incurred. Collecting cash is not income. Paying cash is not, by itself, an expense. DJP's bookkeeping material allows either accrual or cash as the method the taxpayer uses. This product's statements are accrual. Cash-basis books are out of the MVP.

An order or a quote is not yet a journal entry. The invoice is, when the goods have been delivered or the work has been done. A payment is a second entry: it moves cash and the receivable. It does not credit income again.

**PKP** (*Pengusaha Kena Pajak*) is a person or company confirmed by DJP as a VAT collector. **Non-PKP** is everyone else. **DPP** (*dasar pengenaan pajak*) is the VAT base. It is not the revenue figure. **Masa** is a tax period, a calendar month for VAT. **NPWP** is the taxpayer number. **NITKU** is a place identifier, not a second taxpayer. **e-Faktur** is the VAT invoice. **e-Bupot** is the withholding slip. Both are issued in Coretax.

## 4. Personas, roles, and workflow

These roles are a control for a shared ledger. They are not a statutory chart of offices.

| Role | May | May not |
| --- | --- | --- |
| Preparer | Draft a journal | Post, lock a period, change tax or framework settings |
| Reviewer | Post a journal someone else drafted | Lock a period, change tax or framework settings, post a journal they drafted |
| Closer | Lock the period, and post the VAT settlement draft | Change framework or PKP status |
| Admin | Change effective-dated settings, with a reason on the audit row | Post journals |
| Auditor | Read books, tax documents, and the audit log | Write |

One membership per person per company. The server enforces the role. Hiding a button is not the control.

Day in the life of one sale:

1. Something has happened that changes what the company owns, owes, or has earned.
2. A preparer drafts the journal in Tabula. A draft has no ledger effect.
3. A different person, the reviewer, posts it. Posting runs the controls in section 6 in one transaction.
4. Codex and Libra show the posted lines. Veritas reads the same lines.
5. At month end the closer posts the VAT settlement, if the company is a PKP in that month, and locks the month in Sigillum.
6. Vestigium already has a row for the draft, the post, the settlement, and the lock.

A two-person company may not have five people. The default remains: the poster is not the drafter. A solo-operator exception is decision D2. It is not silent, and using it writes an audit row.

## 5. Journals and posting controls

Ordo is the chart of accounts. Each account has a code, an Indonesian name, a kind, a parent, and whether it is a group. Only a leaf of this company can be posted. Customers and vendors are parties on the line, not accounts of their own.

Tabula stores the document and the lines separately. Reports read posted lines. They do not keep a second set of totals.

Proposed entry fields: date, status (`draft`, `posted`, `reversed`), memo, source type, source id, idempotency key, reversal link, drafted-by, posted-by, posted-at, period. A line has account, optional party, optional tax document, debit, credit, memo. Debit and credit are whole rupiah. One of them is zero. Neither is negative. The line is not zero. An entry has at least two lines.

Posting, in the same transaction that publishes the entry:

1. Lock the source document and the period row.
2. If that source already has a posted entry, return the existing one.
3. Reject the post when any control below fails, and leave no posted row behind.
4. Write the audit row in the same transaction, or roll it back with the entry.

Controls:

- Debits equal credits, exactly, in whole rupiah.
- The account is an active leaf of this company.
- A receivable or payable line names a party.
- The entry date falls in an open period.
- Draft lines are invisible to the ledger, the trial balance, and the statements.
- Posted lines are not updated and not deleted. A correction is a new reversing entry in an open period, linked to the original.
- One source document posts at most one journal entry.
- A payment credits the receivable (or the payable), not income. The payment cannot exceed the document's remaining balance. Remaining balance is the original amount minus linked posted payments. Overpayment is refused in the MVP.
- An invoice screen states that posting it recognizes income, which is true only when the work is done or the goods are delivered. Billing before that is a liability (unearned revenue) and is a manual journal, not the invoice button.
- Ordinary customer billing is an invoice document. A bank fee and a reversal are manual journals. A free journal is not the way to record a sale or a payment, because the document holds the party and the open balance.

A balanced entry can still be the wrong entry. A missing invoice, a wrong account, or the same wrong amount on both sides still balances. The trial balance checks the arithmetic. The document link and the tests check the meaning.

Two employees, or one double-click, must not post the same invoice twice. Each attempt would balance, and the trial balance would still match. The unique source key and the row lock are what stop that. Summing the lines is the balance. There is no `balance = balance + amount` column in the MVP.

## 6. Period close

Sigillum does two different jobs. They stay separate.

**Lock.** A locked month rejects a new post dated in that month. The lock does not delete or reverse anything. Closing the month is moving the month's status to locked, by the closer, with an audit row. Reopening is allowed in the MVP, by the closer, and is audited. The first lock is not irreversible.

**Earnings.** The income statement sums income and expense lines in the date range. The statement of financial position shows current earnings as that profit, inside equity, without a monthly closing journal. A stored earnings balance is not kept. A year-end transfer into retained earnings can be a later, reviewed journal. It is not in the three phases below.

**VAT settlement** is neither of those. It is an ordinary balanced journal that clears output VAT against creditable input VAT and cash. The app may propose the draft from the VAT accounts. The closer posts it. It does not post itself. Phase 1 has no VAT accounts, so it has no settlement.

Bank reconciliation is a close procedure the app can remind the closer about. An open worksheet does not block the trial balance.

Recommended period model, decision D3: one row per company per calendar month, because Indonesian VAT and withholding periods are months. The alternative, a single `locked_through` date, is smaller and fits a generic ledger. It fights the tax calendar once phase 2 starts. The recommendation is months from the first schema, so phase 2 does not migrate history.

A closed period keeps the reporting framework it was closed under.

## 7. Bank reconciliation

The bank worksheet answers a different question from the trial balance: why does this cash account disagree with the bank's statement?

Three meanings of "reconciliation" stay apart:

| Job | What it changes |
| --- | --- |
| Trial balance | Nothing. It checks that posted debits equal posted credits |
| Bank worksheet | Nothing, until someone posts a missing book item (a fee, interest, a dishonored receipt) as its own journal |
| Payment link | Which invoice a payment settled. The general ledger already has the cash and receivable lines |

The MVP worksheet matches statement lines to cash-ledger lines. Unmatched lines are reconciling items. Matching does not insert a journal. A bank feed that posts through a suspense account is out of scope. Suspense is worth adding when a feed, not an employee, is the source of cash.

Section 12 shows the worksheet on the worked example. The outstanding VAT payment explains the gap. It is not a new journal.

## 8. Reporting frameworks and their limits

The company picks one framework, with an effective date. Veritas renders only that pack. A line that belongs to another framework cannot be posted into the period.

### SAK EMKM

Read on the IAI-hosted SAK EMKM, copyright 2016, page 20:

- Paragraph 3.9: the minimum set is the statement of financial position, the income statement, and the notes.
- Paragraph 3.8: one comparative period, unless the standard says otherwise.
- Paragraph 3.10: a complete set therefore covers two periods for each required statement, plus the related notes.

That page does not add a cash-flow statement or a statement of changes in equity to the minimum. This pass did not read every later page for an amendment. EMKM output in Aequitas is the three statements, with a comparative column. It does not offer a cash-flow statement as if the standard required one. The illustrative notes in the broader file use historical cost, accrual, and rupiah; those notes were not re-read page by page on this pass. The hosted page that was opened does not restate an effective date. The product treats EMKM as available for the periods the company selects.

### SAK Entitas Privat (SAK EP)

IAI announcement, 7 December 2023: SAK EP is for an entity without public accountability that issues general-purpose financial statements. A publicly accountable entity uses it only when its regulator allows that. It replaces SAK ETAP. It is effective for periods beginning on or after 1 January 2025. Early adoption is allowed for periods beginning on or after 1 January 2022, if disclosed.

The IAI chapter list for the edition effective 1 January 2025 includes the statement of financial position (bab 4), the statement of comprehensive income and the income statement (bab 5), the statement of changes in equity (bab 6), the cash-flow statement (bab 7), and the notes (bab 8). Chapter bodies were not opened. Phase 3 may add those five statements for the same ledger. It may not invent line classifications for bab 6 or bab 7 before those chapters are read. It may not relabel the EP pack as full SAK Indonesia.

### SAK Indonesia

IAI's 24 January 2025 update describes SAK Indonesia as the standards convergent with IFRS Accounting Standards, plus local standards issued by IAI's standards board. The presentation standard was not opened. `sak_indonesia` may be stored on the company. Report generation fails with "presentation standard not loaded." Syariah standards are out of scope.

Reports are queries over posted lines:

- Trial balance at a date: posted lines with `entry_date <= as-of`, grouped by account. The two columns must match. Zero-balance accounts may be omitted.
- Ledger: the same lines for one account, in date order, with a running balance.
- Income statement: income and expense accounts in the range.
- Financial position: assets, liabilities, and equity at a date, with current earnings plugged in so the equation holds.
- Invoice outstanding: invoice amount minus linked posted payments.

If a stored total ever disagrees with the sum of lines, the stored total is wrong. The MVP does not store report totals.

## 9. Indonesian taxes, effective-dated

Rates live in rule rows: a source URL, `effective_from`, `effective_to`, a kind, a numerator, and a denominator. The application does not ship a rate that has no row. A row is not edited after it has been used; a later rule is a new row.

### 9.1 Bookkeeping currency, language, retention

DJP's bookkeeping material dated 26 November 2026, describing UU KUP Pasal 28: a corporate taxpayer keeps books in Indonesia, in rupiah, in Indonesian, in Latin letters and Arabic numerals, covering assets, liabilities, equity, income, expenses, and sales and purchase data, enough to prepare a balance sheet and an income statement. The same material says the method may be accrual or cash, consistently, and that a foreign language or a currency other than rupiah requires permission. Changes of method, fiscal year, or that permission go through Coretax.

The same DJP slide says books, records, and the documents behind them, including electronic records, are kept for 10 years in Indonesia. The elucidation of UU 28/2007 on KUP, Pasal 28 ayat (11), says the same 10 years. The consolidated article after later amendments was not re-opened. The engineering control is: no delete of a posted journal, a tax document, or an audit event while `entry_date + 10 calendar years` is still in the future. If a consolidated text differs, the constant is retargeted. Voiding is a reversing entry, which the 10-year rule also retains.

`company.currency` stays `IDR` and `company.language` stays `id` unless a `bookkeeping_permission` row exists with a Coretax reference. Account names are stored in Indonesian. An English screen is a label layer, not a second set of books.

Money columns are integers. There is no float and no binary approximation. This pass did not open the ISO 4217 minor-unit table, so it does not claim a sen exponent. The product rule is whole rupiah because the books are rupiah and the VAT rule below must divide exactly.

### 9.2 PKP is a dated fact

DJP's corporate PKP page, published and updated 20 November 2026: an entrepreneur who supplies taxable goods or taxable services must be confirmed as a PKP, except a small entrepreneur whose limit the Minister sets. Confirmation is by application or by the office. A small entrepreneur may choose to be confirmed. The page states the threshold as gross turnover above Rp4,800,000,000. It states one exception that was read: the small-entrepreneur limit does not apply to a gold-jewelry entrepreneur.

That threshold is context. The app does not decide PKP status from turnover, and it does not encode the gold-jewelry exception until that exception is its own rule row. PKP is entered.

`pkp_registration` has `status` (`non_pkp` or `pkp`) and `effective_masa` (the first day of the tax period). A supply dated before `effective_masa` cannot carry output VAT. A non-PKP purchase is recorded at the gross amount, with no input-VAT asset. There is no default. Charging VAT without confirmation, and failing to charge it after confirmation, are both wrong. Decision D1 asks which the first company is.

### 9.3 The one VAT rule that is confirmed

PMK 131/2024, JDIH record: stipulated and promulgated 31 December 2024, effective 1 January 2025, status in force until revoked (`berlaku s.d. Dicabut` means in force, not revoked). The record showed no amendment history on 3 December 2026. A later instrument can exist without a history link on that page.

The JDIH abstract and summary, as read:

- Import and supply of taxable goods, and the related services and cross-border uses named in the summary, are charged at 12% of the tax base.
- For taxable goods that are not luxury goods, for taxable services, and for the cross-border uses named in the summary, the base is a *nilai lain* equal to 11/12 of the import value, selling price, or compensation. VAT is 12% of that base.
- Luxury taxable goods use the selling price or import value as the base. The luxury annex and the January 2025 transition were not opened. Luxury cannot be invoiced in Aequitas.
- A PKP that already uses a *nilai lain* or a specific amount under a separate regulation is outside Pasal 2 and Pasal 3 of PMK 131. DJP's regulation list titles PMK 11/2025 (4 February 2025) as that kind of separate instrument. Its formulas were not read. Those supplies cannot be invoiced in Aequitas.
- When the selling price divides evenly by 12, `12% × (11/12 × price)` equals `11% × price`. The buyer pays selling price plus VAT. The buyer does not pay the taxable base plus VAT.
- **Revenue is the selling price.** The DPP is stored beside it.

The only active rule in the first tax release is `pmk131-ordinary`:

```text
dpp = harga_jual × 11 / 12
ppn = dpp × 12 / 100
```

Both divisions must be exact. A selling price that leaves a remainder is rejected. No rounding rule was read, so none is applied. The user cannot tick "luxury" or "special base" by hand. A posted VAT line stores `harga_jual_idr`, `dpp_idr`, `ppn_idr`, and the rule id. Revenue is credited for `harga_jual_idr`.

Worked check: harga jual 12,000,000. DPP = 11,000,000. PPN = 1,320,000. Revenue credit = 12,000,000. Customer owes 13,320,000. Harga jual 10,000,000 leaves a remainder (`110,000,000 / 12`) and is rejected.

### 9.4 Input VAT

PMK 131's summary says input VAT on taxable purchases may be credited under the tax rules. It does not list the exclusions, and the crediting window was not read. Those are not generalized.

Design until that list is loaded: input VAT posts to `ppn_masukan_held`. It moves to `ppn_masukan` only when the purchase tax invoice is marked approved and a rule id sets `creditable = true`. Anything else stays in holding and is left out of the net payable. A non-PKP has neither account. The settlement entry clears only the creditable balance.

### 9.5 Withholding, payroll, and the 0.5% final tax

Withholding is per document. It is never a company-wide tax mode.

- The company pays a vendor for a service or asset rent that is a PPh Pasal 23 object: the company withholds. Debit the expense for the gross fee. Credit a withholding liability only when the line has a loaded Pasal 23 rule id. This pass did not open the statute text or the service list. **No Pasal 23 rate is shipped.** The 2% in section 12 is an illustration inside one example, not a rule row.
- A customer withholds on the company's sales: credit revenue for the full selling price, and debit prepaid income tax. Revenue is not reduced.
- Payroll: the employer withholds PPh Pasal 21. Credit `utang_pph21` for the amount on the e-Bupot. The MVP does not compute a TER (the effective monthly rate). No TER table was opened. PMK 168/2023 is titled, on DJP's list, as the withholding guidance for employment income. Its tables were not read.
- Corporate income tax is not computed in any of the three phases.

PP 20/2026, JDIH BPK: stipulated, promulgated, and effective 22 April 2026, status *berlaku*, amends PP 55/2022. DJP's FAQ page dated 26 November 2026 describes it as extending the 0.5% final income tax for individuals and one-person companies (*perseroan perorangan*) whose gross turnover stays within Rp4.8 billion. The paragraph that was read does not name a multi-shareholder PT as a beneficiary. Cooperative coverage and the transition for an existing CV, firma, or PT were not re-read article by article. The Rp4.8 billion figure also appears in the PKP threshold. They are different tests and different switches.

Design: no 0.5% calculation for `legal_form` of `pt`, `cv`, or `firma`. A later verified eligibility record may turn a final-tax amount on for a named subject. That amount is tax expense. It is not a credit against ordinary income tax. Other final taxes stay unloaded.

### 9.6 What tax code must not assume

Unread, so not coded: the PMK 131 luxury annex; PMK 11/2025 formulas and any amendment of them; Pasal 23 rates and the service list; the PPh 21 TER table; the input-VAT exclusion list and credit window; NITKU digit length; the full PP 20/2026 transition; the consolidated UU KUP PDF after 2007. Gold jewelry is not a special case in the app.

## 10. Coretax boundaries

Coretax is DJP's system. Aequitas is not a channel of it in the MVP.

DJP Coretaxpedia, updated 17 September 2025, cites Pasal 44 of PER-11/PJ/2025 for an e-Faktur upload deadline of the 20th of the following month. An indexed DJP news item dated 14 November 2026 also describes PER-11 as assigning the tax-invoice serial on upload, limiting paper invoices to force majeure, accepting NIK as NPWP, and requiring the invoice at delivery or at receipt of payment, whichever is first. A direct fetch of that news URL (`pajak.go.id/en/node/117035`) returned the site's error page, so it is not used as a stable link.

PER-12/PJ/2026, dated 28 September 2026, amends PER-11. DJP's learning page dated 20 November 2026 describes that amendment as SPT correction calculations and who may sign a withholding slip. This pass did not open the PER-12 articles. Upload deadlines, serial format, and the NIK rule are therefore not acceptance tests.

The product boundary does not depend on those unread articles:

- `tax_document.coretax_number` is nullable. Status moves `draft_local` → `issued_in_coretax` → `approved`, or to `rejected` or `cancelled`.
- Aequitas never generates a serial or a withholding-slip number. A person types or pastes the number Coretax returned.
- The commercial invoice may exist first. The VAT journal for a PKP supply posts only after `issued_in_coretax`.
- e-Bupot is the same boundary. The books store the withholding amount and the Coretax reference.
- No Coretax API client, and no PJAP (application-provider) integration, in any of the three phases.
- Identity columns: `npwp16` on the company; `nitku` as a place id. Tax documents copy the counterparty NPWP and NITKU as entered. They do not rewrite a branch into a head office. The Coretaxpedia page on NITKU was not re-opened, so no NITKU exception is coded, and no digit regex is enforced.
- PMK 81/2024 is titled on DJP's list as the administration regulation for the core tax system (list date 14 October 2024). Its articles were not read. It is not implemented.

## 11. Data, integrity, and security

Proposed entities, for the founder to accept with the database decision. Names can change. The constraints cannot.

```text
company(id, legal_name, legal_form, npwp16, nitku, language, currency,
        fiscal_year_start_month, framework, framework_effective_from)
  legal_form: pt | cv | firma | perseroan_perorangan | koperasi | orang_pribadi
  framework: emkm | ep | sak_indonesia
  language default id; currency default IDR

pkp_registration(company_id, status, effective_masa, ended_on)
bookkeeping_permission(company_id, kind, coretax_ref, effective_from)

tax_rule(id, source_url, effective_from, effective_to, kind, num, den, predicate)
  first row only: pmk131-ordinary, dpp 11/12, rate 12/100,
  predicate luxury = false and separate nilai lain = false,
  effective_from 2025-01-01, source the PMK 131 JDIH URL

account(id, company_id, code, name_id, kind, parent_id, is_group, active)
journal_entry(...)   status draft | posted | reversed
journal_line(...)    debit_idr and credit_idr are integers; one is zero; neither is negative
tax_document(...)    kind faktur_keluaran | faktur_masukan | bupot_issued | bupot_received
                     coretax_status as in section 10; creditable default false
membership(company_id, user_id, role)
audit_event(...)     append-only: actor, action, entity, before, after, time, reason
period(company_id, year, month, status, framework_at_close)
```

Every business row carries `company_id`. Queries are scoped to it. Phase 1 can operate one company. The key is there so a second company is not a migration.

Integrity:

- The posting transaction in section 5 is the only way a line becomes visible to reports.
- Unique posted source `(company_id, source_type, source_id)`.
- No update and no delete grant on posted lines, tax documents inside the retention window, or audit events.
- Settings that are effective-dated and audited: legal form, NPWP, framework, PKP registration, bookkeeping permission, tax-rule activation. The audit row stores the instrument or the user reason.
- NPWP and NITKU are not written to client-visible logs. The chosen store must provide access control. Encryption at rest is part of the database approval, not a claim about a vendor.

Security:

- Authorization is checked in `apps/api`. The form library cannot be the authority.
- Secrets and Cloudflare bindings stay in Worker `Env`. They are not shipped to the browser.
- The auth provider is not chosen. Sessions, passwords, and SSO wait for that approval. Whichever provider is picked, the five roles still live in `membership`.
- `apps/web` calls `apps/api` over HTTP. It does not link Rust crates. `apps/docs` does not read accounting state.
- Integer money only. A float column is a defect.

Database: not selected. Cloudflare D1 and Postgres via Hyperdrive are candidates that can run a transaction. Neither is approved. `crates/store` stays free of Worker types and of a driver until the choice is made. No SQL migration is authorized by this PRD.

## 12. Worked example

December 2026. The company is a PKP for the whole month. Framework EMKM. Rule `pmk131-ordinary`. No luxury item. No PMK 11 object. No 0.5% final tax. No corporate income tax. The service withholding uses an **illustrative** 2% (`48,000 = 2% × 2,400,000`). That rate is not a product rule. PPh 21 is an entered e-Bupot amount of 200,000, not a computed bracket. The purchase invoice is already approved and creditable, so the example uses `PPN masukan` and skips the holding account. The holding path is acceptance test T6.

The goods sale does not relieve inventory and does not recognize cost of goods sold. Inventory stays on the statement of financial position. Profit below is not a trading gross margin. Inventory costing is out of scope.

### Opening capital

| Account | Debit | Credit |
| --- | ---: | ---: |
| Kas | 20,000,000 | |
| Modal disetor | | 20,000,000 |

### Sale of ordinary goods

Harga jual 12,000,000. DPP = 11/12 × 12,000,000 = 11,000,000. PPN = 12% × 11,000,000 = 1,320,000. Customer owes 13,320,000. Cash has not moved.

| Account | Debit | Credit |
| --- | ---: | ---: |
| Piutang usaha | 13,320,000 | |
| Pendapatan | | 12,000,000 |
| Utang PPN keluaran | | 1,320,000 |

### Inventory purchase, on credit

Harga jual 6,000,000. DPP 5,500,000. PPN 660,000. Payable 6,660,000.

| Account | Debit | Credit |
| --- | ---: | ---: |
| Persediaan | 6,000,000 | |
| PPN masukan | 660,000 | |
| Utang usaha | | 6,660,000 |

### Service, paid, with illustrative withholding

Fee 2,400,000, chosen because 11/12 of it is a whole rupiah. DPP 2,200,000. PPN 264,000. Illustrative PPh 23 is 48,000. Cash paid = (2,400,000 + 264,000) − 48,000 = 2,616,000. A fee of 2,000,000 is rejected under `pmk131-ordinary` because 11/12 is not a whole rupiah.

| Account | Debit | Credit |
| --- | ---: | ---: |
| Beban jasa | 2,400,000 | |
| PPN masukan | 264,000 | |
| Utang PPh 23 | | 48,000 |
| Kas | | 2,616,000 |

### Payroll

Gross 5,000,000. e-Bupot PPh 21 = 200,000. Net cash 4,800,000.

| Account | Debit | Credit |
| --- | ---: | ---: |
| Beban gaji | 5,000,000 | |
| Utang PPh 21 | | 200,000 |
| Kas | | 4,800,000 |

### VAT settlement

Output VAT 1,320,000. Creditable input VAT 660,000 + 264,000 = 924,000. Cash paid 396,000. Both VAT accounts end at zero.

| Account | Debit | Credit |
| --- | ---: | ---: |
| Utang PPN keluaran | 1,320,000 | |
| PPN masukan | | 924,000 |
| Kas | | 396,000 |

Every journal balances. The six entries together have debits of 48,964,000 and credits of 48,964,000. The trial balance below is smaller because it nets each account. Output VAT and input VAT net to zero and drop out.

### Trial balance, after posting

| Account | Debit | Credit |
| --- | ---: | ---: |
| Kas | 12,188,000 | |
| Piutang usaha | 13,320,000 | |
| Persediaan | 6,000,000 | |
| Beban jasa | 2,400,000 | |
| Beban gaji | 5,000,000 | |
| Utang usaha | | 6,660,000 |
| Utang PPh 23 | | 48,000 |
| Utang PPh 21 | | 200,000 |
| Modal disetor | | 20,000,000 |
| Pendapatan | | 12,000,000 |
| **Total** | **38,908,000** | **38,908,000** |

Kas: 20,000,000 − 2,616,000 − 4,800,000 − 396,000 = 12,188,000. The VAT accounts are omitted because their balances are zero. PPh 23 and PPh 21 remain liabilities. They are not part of the VAT payment.

### EMKM income statement, December 2026

Comparative column is zero: the fixture has no prior period. Corporate income tax is omitted on purpose.

| | December 2026 | Comparative |
| --- | ---: | ---: |
| Pendapatan | 12,000,000 | 0 |
| Beban jasa | 2,400,000 | 0 |
| Beban gaji | 5,000,000 | 0 |
| Laba | 4,600,000 | 0 |

Laba = 12,000,000 − 2,400,000 − 5,000,000 = 4,600,000. The expense lines are deductions, not additions.

### EMKM statement of financial position, 31 December 2026

| | 31 Dec 2026 | Comparative |
| --- | ---: | ---: |
| Kas | 12,188,000 | 0 |
| Piutang usaha | 13,320,000 | 0 |
| Persediaan | 6,000,000 | 0 |
| **Aset** | **31,508,000** | **0** |
| Utang usaha | 6,660,000 | 0 |
| Utang PPh 23 | 48,000 | 0 |
| Utang PPh 21 | 200,000 | 0 |
| **Liabilitas** | **6,908,000** | **0** |
| Modal disetor | 20,000,000 | 0 |
| Laba tahun berjalan | 4,600,000 | 0 |
| **Ekuitas** | **24,600,000** | **0** |
| **Liabilitas + ekuitas** | **31,508,000** | **0** |

Laba tahun berjalan is the computed profit, not a posted closing line. Assets 31,508,000 equal liabilities 6,908,000 plus equity 24,600,000. No cash-flow statement is produced.

An EP pack for the same books would add a statement of changes in equity and a cash-flow statement. The only equity movement in the fixture is the profit: opening paid-in capital 20,000,000, profit 4,600,000, ending equity 24,600,000. Ending cash 12,188,000 is not the profit. Cash-flow line names are not specified until bab 7 is read.

### Bank worksheet, same evening

The bank statement still shows 12,584,000. That is book cash before the 396,000 VAT payment cleared. The worksheet does not post.

| | Rupiah |
| --- | ---: |
| Balance on the bank statement | 12,584,000 |
| Less outstanding payment (VAT settlement) | 396,000 |
| Adjusted bank balance | 12,188,000 |
| Balance in Kas | 12,188,000 |
| Book adjustments | 0 |
| Adjusted book balance | 12,188,000 |

A later bank fee would be a new posted journal, debit bank-fee expense, credit Kas. Until that entry exists, the trial balance stays as above and the worksheet shows the book difference.

## 13. Acceptance scenarios

Each scenario names the observable result. "It balances" is not enough.

Phase 1, no tax lines:

1. Posting the opening entry yields Kas 20,000,000, modal disetor 20,000,000, trial-balance columns equal, and a statement of financial position that balances. Repeating the post, including two concurrent attempts, leaves one journal entry and Kas 20,000,000, not 40,000,000.
2. An entry whose debits do not equal credits is rejected, and no posted row remains.
3. A draft is absent from the trial balance, the statements, and any party balance.
4. A one-sided line, a negative amount, both sides on one line, a zero line, or a group account is rejected.
5. Updating or deleting a posted line is rejected. Reversing the opening entry posts the swapped entry, keeps the original, links them, and returns the trial balance to empty.
6. A post dated in a locked month is rejected. A post racing the lock does not land in the locked month.
7. A preparer cannot post or lock. A reviewer cannot post a journal they drafted and cannot lock. A closer can lock and cannot change PKP. An admin cannot post. An auditor cannot write. Locking and reopening each write an audit row that cannot be updated.
8. Delete of a journal, tax document, or audit event dated inside 10 years is rejected.
9. EMKM report generation emits the three statements and a comparative column. It does not emit a cash-flow statement. `sak_indonesia` fails with "presentation standard not loaded."
10. Currency other than IDR, or language other than `id`, is rejected unless a bookkeeping-permission row is present.
11. The bank worksheet does not change Kas. For the opening entry alone, statement 20,000,000 and book 20,000,000, the worksheet posts nothing.
12. A second full payment of the same invoice is rejected. The first payment does not credit income.
13. `0.10 + 0.20` is not a money test. Money is integer rupiah. A float or database `money` column is a failing check.

Phase 2, the section 12 fixture:

14. `pmk131-ordinary` on harga jual 12,000,000 stores DPP 11,000,000 and PPN 1,320,000, and credits revenue 12,000,000.
15. Harga jual 10,000,000 under that rule is rejected.
16. An item flagged luxury, or flagged as a separate *nilai lain* object, cannot use `pmk131-ordinary`.
17. A non-PKP company, or a supply before `effective_masa`, cannot post output VAT or an output tax invoice.
18. Input VAT with `creditable = false` stays in holding and is absent from the net payable.
19. The section 12 settlement leaves both VAT accounts at zero and Kas reduced by 396,000. The trial balance totals 38,908,000 = 38,908,000. Profit is 4,600,000. Assets equal liabilities plus equity at 31,508,000.
20. The bank worksheet in section 12 does not change Kas. Adjusted bank and adjusted book are both 12,188,000.
21. A Pasal 23 line without a rule id does not withhold. Revenue is not reduced when a customer withholds. The illustrative 48,000 appears only when a test inserts that rate on purpose.
22. A `pt` company has no 0.5% final-tax calculation.
23. PPh 21 on the payroll entry equals the stored e-Bupot amount, 200,000, and net cash 4,800,000 plus that amount equals gross pay 5,000,000.
24. The VAT journal for a PKP supply is rejected while the tax document is still `draft_local`.
25. Two concurrent posts of the sale leave one receivable of 13,320,000, not 26,640,000.

Phase 3:

26. EP report generation for this fixture includes a statement of changes in equity showing 20,000,000 + 4,600,000 = 24,600,000, and a cash-flow statement whose ending cash is 12,188,000. Line names inside those two statements wait on the unread chapters. Profit remains 4,600,000.

## 14. Architecture

Telescopic monorepo. Dependencies point inward.

```text
crates/core     Pure Rust rules. No database, HTTP, or Worker runtime.
crates/store    Persistence. Depends only on core. No driver until the database is approved.
apps/api        Rust Cloudflare Worker (workers-rs). Depends on core and store.
apps/web        Accounting UI. Next.js App Router, Cloudflare Workers via OpenNext.
apps/docs       Documentation. Next.js + Fumadocs, Cloudflare Workers via OpenNext.
```

`apps/web` talks to `apps/api` over HTTP. `apps/docs` does not read the books and does not depend on `apps/web`. The seven areas are mirrored under `src/<area>/` in core, store, api, and web. Docs is outside that mirror. Shared JS packages appear under `packages/` only when a second app reuses them.

The scaffold, as read, declares `@opennextjs/cloudflare` for both Next.js apps and `worker` for the API. That is a declaration of the deployment target. This PRD does not claim a deployment, a passing build, or a working screen beyond the source that was opened.

UI: shadcn/ui is the component target. The form library is undecided. No accounting form ships until that choice is made. The first forms are the journal draft, the invoice, the payment, and the settings screens in section 4. Server errors from the posting controls are shown on the field that failed.

Docs: operator and engineer documentation lives in `apps/docs`, compiled with Fumadocs. The language of the site is not the legal language of the books. Indonesian first is the recommendation. The books stay Indonesian either way.

JS tasks: pnpm, as the workspace uses today (`pnpm -r` / `pnpm --filter`). Turborepo is under evaluation for the task graph and caching across `apps/web`, `apps/docs`, and future packages. It is not adopted. Do not add it until decision D6 is accepted.

Rust rules that can change a posted total live in `crates/core`, where they can be tested without a Worker. The Worker authenticates, authorizes, and calls those rules inside the store transaction. The browser does not compute VAT for the books.

## 15. Phasing, exclusions, and decisions

### Phases

**Phase 1.** Whole-rupiah double entry, Indonesian chart of accounts, journal, ledger, trial balance, EMKM three statements with a comparative column, the five roles, append-only audit, monthly period lock, 10-year delete block, customer invoice, customer payment linked to that invoice, manual journal, bank worksheet that does not post. No tax invoice and no VAT accounts.

**Phase 2.** PKP effective date, the single `pmk131-ordinary` rule, tax-document register with a Coretax number typed or pasted, input-VAT holding, VAT settlement draft posted by the closer, payroll and vendor journals that accept an external amount or a loaded rule id. Non-PKP behavior from the tests above. Blocked until decision D1 is answered.

**Phase 3.** SAK EP statements for the same ledger, after bab 6 and bab 7 are read far enough to name lines. Final-tax eligibility only after the PP 20/2026 articles are stored as a dated record per legal form.

### Out of scope for all three phases

Coretax API and PJAP; luxury-goods VAT; PMK 11/2025 objects; PPh 21 TER tables; corporate income tax; the input-VAT exclusion list; NITKU validation; a 0.5% switch on a normal PT; inventory costing and cost of goods sold; fixed assets and depreciation; deferred revenue schedules; bank-feed import and suspense accounts; more than one currency; syariah standards; a hash chain; an irreversible lock; monthly closing journals; a cash-flow statement inside the EMKM pack; vendor bills as a product (they are the invoice with the sides flipped, and they are the obvious slice after phase 1, not part of proving it); English or USD books without a permission row.

### Decisions for the founder

| ID | Question | Recommendation | Blocks |
| --- | --- | --- | --- |
| D1 | Is the first company already a PKP? | Do not default. Yes means phase 2 charges VAT from `effective_masa`. No means gross purchases and no output VAT | Phase 2 |
| D2 | May the drafter also post, when the company has one finance employee? | No, by default. A named solo-operator membership is audited if you want it | Phase 1 roles |
| D3 | Monthly period rows, or one `locked_through` date? | Monthly rows, because the tax period is a month | Phase 1 schema |
| D4 | React Hook Form or TanStack Form? | Either works with shadcn/ui. Pick before the first form. This PRD does not pick | First accounting form |
| D5 | Which database? | None until you approve. Cloudflare D1 and Postgres via Hyperdrive are the candidates that can hold a transaction. Integer rupiah fits both | Any persisted books |
| D6 | Adopt Turborepo? | No, until pnpm scripts are shown to be the bottleneck | Nothing |
| D7 | Whole rupiah, and reject a VAT base that does not divide exactly? | Yes | Phase 2 |
| D8 | Accrual only in the MVP? | Yes. Cash basis stays a later question | Phase 1 |
| D9 | Leave the 0.5% final tax off for PT, CV, and firma? | Yes, until an eligibility record is loaded from PP 20/2026 | Phase 2 |
| D10 | Which auth provider? | None until you approve. Roles still live in the membership table | First shared login |
| D11 | Indonesian as the first language of `apps/docs`? | Yes. It does not change the language of the books | Docs content |

Legal form of the first company can default, for the tax switch only, to "not on the 0.5% final tax." That is the safe side for a normal PT. It is not a guess about PKP.

## 16. Sources checked, and what was not

Checked online on 3 December 2026:

- PMK 131/2024 JDIH record and summary, and the JDIH abstract extract. Record metadata and the summary text were read. A later direct fetch of the record URL timed out from this machine (curl error 35); the summary URL returned HTTP 200 on one check and timed out on a later check: https://jdih.kemenkeu.go.id/dok/pmk-131-tahun-2024 and https://jdih.kemenkeu.go.id/dok/pmk-131-tahun-2024/summary
- DJP corporate PKP page, updated 20 November 2026: https://www.pajak.go.id/id/wajib-pajak/badan/pendaftaran/pengukuhan-pkp
- PP 20/2026, JDIH BPK, status berlaku, 22 April 2026: https://peraturan.bpk.go.id/Details/349415/pp-no-20-tahun-2026
- DJP FAQ on PP 20/2026, 26 November 2026: https://www.pajak.go.id/id/edukasi-pajak/sumber-belajar-pajak/faq-pp-nomor-20-tahun-2026-penyesuaian-pengaturan-di-bidang-pajak-penghasilan-20261020
- DJP bookkeeping material, 26 November 2026, including the 10-year slide: https://www.pajak.go.id/id/edukasi-pajak/sumber-belajar-pajak/kewajiban-pembukuan-bagi-wajib-pajak-20261027
- Elucidation of UU 28/2007, Pasal 28 ayat (11), 10-year retention. The extract was read. A direct download of the PDF timed out from this machine: https://jdih.kemenkeu.go.id/api/download/41f6943a-e61f-49cb-9e3f-c33de38230cf/28TAHUN2007UU.pdf
- IAI SAK EMKM page 20, paragraphs 3.8–3.10, copyright 2016: https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page20.html
- IAI SAK EP announcement, 7 December 2023: https://web.iaiglobal.or.id/Berita-IAI/detail/standar_akuntansi_keuangan_indonesia_untuk_entitas_privat
- IAI SAK EP chapter list, effective 1 January 2025: https://web.iaiglobal.or.id/SAK-EP-Efektif/SAK%20Entitas%20Privat%20Efektif%20Per%201%20Januari%202025
- IAI SAK Indonesia update, 24 January 2025: https://web.iaiglobal.or.id/Berita-IAI/detail/standar_akuntansi_keuangan_indonesia_efektif_per_1_januari_2025
- DJP Coretaxpedia on a nil VAT return, citing Pasal 44 PER-11/PJ/2025 for the 20th upload deadline (page updated 17 September 2025; direct fetch HTTP 200): https://pajak.go.id/id/coretaxpedia/lapor-ppn-nihil
- PER-11/PJ/2025 regulation entry, 22 May 2025, and the PER-12/PJ/2026 amendment entry, 28 September 2026 (both HTTP 200): https://www.pajak.go.id/en/regulations/G61yQy51RD-per-11-pj-2025 and https://www.pajak.go.id/en/regulations/yNdK4DJlB8-per-12-pj-2026
- DJP learning page on PER-12, 20 November 2026: https://www.pajak.go.id/id/edukasi-pajak/sumber-belajar-pajak/per-12-pj-2026

Not re-opened on this pass, and not used as acceptance tests: PMK 131 article text beyond the abstract and summary; PMK 11/2025 formulas; PMK 81/2024 articles; PMK 197/2013 (the PKP threshold is cited from the DJP page, not from that PMK); the Pasal 23 rate text; PPh 21 tables; the NITKU Coretaxpedia page; the consolidated KUP statute; SAK EP bab 6 and bab 7; the SAK Indonesia presentation standard; the ISO 4217 minor-unit table.

Repo files read, not modified: `README.md`, workspace and package manifests, `apps/api` fetch handler, `apps/web` home page, and the layer READMEs needed to confirm the split. No build, no deploy, and no accounting test was run, because the cycle is not implemented.
