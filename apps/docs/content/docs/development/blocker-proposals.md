---
title: "Blocker Proposals (approved)"
description: "Approved rules for D-01 to D-03: posting, tenant isolation, tax-document lifecycle (P-03 pending tax-specialist confirmation)."
---


**Status: APPROVED by the owner on 2026-12-04. P-03 was revised on 2026-12-04 after the accounting & tax research (output VAT is due at the tax point), and again the same day for the settlement rule (D-24: a masa's settlement follows its SPT); its open legal points are numbered consultant questions. The store is Cloudflare D1 (decision register), so the On D1/SQLite subsections are the chosen implementation path.** References below are relative to apps/docs/content/docs/development/ on the local docs/development-specs branch, read on 4 December 2026. D-01–D-03 are open at decision-register.md:10–12; D-05 remains open at decision-register.md:14 and prd.md:462.

These proposals use Rust crates/core validation and the workers-rs API, an IDR-only whole-Rupiah MVP, and one ledger of record. They preserve the permanent posted ledger and reversal rules in prd.md:138–174; tax functionality stays in Phase 2 (prd.md:742–744). They do not select a store, ORM, auth provider, or statutory rounding policy.

## P-01 Posting contract (resolves D-01)

### State, invariants, and source identity

- draft → posted or discarded; discarded is terminal. “Posted → reversed-by-entry” is a derived relationship, never an UPDATE to the posted original: a new posted entry names reversal_of_entry_id. Both entries remain in all posted-ledger sums. A reversal cannot itself be reversed; an original can have only one posted reversal (prd.md:170–176).
- Every post has at least two lines, each with exactly one positive debit/credit and the other zero; checked integer totals must match and fit i64. Reject overflow, fractions, floats, non-IDR, inactive/group accounts, missing control-account parties, and unauthorized manual AR/AP postings (prd.md:144–166,192; architecture.md:234). Use i128 for validation totals and checked i64 conversion; do not allow SQLite SUM overflow to become floating arithmetic.
- entry_date is a validated civil date inside the named company/month, whose period row must exist and be open. document_date can differ. Ledger sequence is a positive, monotonically increasing per-company commit sequence; drafts have no sequence (architecture.md:188–198).
- A posted original permanently consumes (company_id, source_type, source_id). Reversal never releases it. Reversals use source_type = reversal, source_id = the original entry ID, and reversal_of_entry_id = that same ID. Manual originals alone may omit source_id; all document-generated entries require it. A replacement commercial document needs a new document ID.
- This permanent uniqueness matches permanent source voiding (prd.md:178–180), avoids an index depending on another row, and prevents reposting a voided document. **Changes prd.md:150,178–180,196,438:** replace “unreversed source” uniqueness with permanent posted-source uniqueness.
- Idempotency binds company, entry ID, expected draft version, action, dates, normalized lines, source, and reversal target into a canonical payload hash. An exact replay returns the existing committed result without a new sequence or audit event; reuse with any different payload returns 409. Retry authorization is checked before returning the result. **Changes prd.md:150:** explicitly require matching payload, not merely matching entry ID.
- **Changes prd.md:300,668:** a bookkeeping permission does not enable non-IDR posting in this MVP. Remove the unused FX fields from architecture.md:287–291; this does not decide permission handling for display language.

### Atomic posting sequence

1. API derives tenant and actor from active membership; loads the draft, source, period, account/party/tax references and effective settings. crates/core validates the complete frozen candidate, arithmetic, control-account semantics, roles and maker-checker rule (prd.md:114–118,160; architecture.md:198). Persist the complete candidate, including proposed snapshots, as a versioned draft before posting; validation requires its snapshots to match the referenced current records. Every draft header or line mutation increments the parent row_version atomically.
2. Start one store transaction. Serialize the company sequence allocator, period, source document and payment allocations; use a fixed lock order: company, period, then affected documents ordered by ID. Recheck membership/roles and versions of every mutable input validated by core; immutable tax facts need no version recheck. Resolve idempotency before allocating.
3. Recheck period open/date, expected draft version, source not posted/voided, current source amount, and all references. For payments, calculate remaining balance from unreversed posted allocations while reserving the invoice/bill against concurrent payments and reversal. A payment consumes that reservation in this transaction; it is not a new authoritative stored balance (prd.md:188,286–288). Invoice reversal requires no unreversed payment.
4. Allocate ledger_seq inside the same transaction; freeze the already-materialized lines/snapshots by promoting exactly the validated draft version to posted, without further line writes. No line can be added after promotion. Set posted_by/posted_at and persist the source status or reversal/void event, payment allocation, and immutable audit event atomically (prd.md:154).
5. Abort on any stale version, failed authorization, missing/locked period, invalid reference, source/idempotency collision, overpayment, illegal reversal, zero-row required write, numeric overflow, or failed invariant. Commit only if every required row was written once; expose no successful posting on partial failure.
6. A period lock takes the same serialization gate as posting and audits its own transition. If posting commits first, the lock includes it; if locking commits first, posting fails. Reopening never rewrites history. Draft creation remains allowed in a locked month, consistent with the posting-only restriction at prd.md:202; **changes ui-spec.md:96**.

### On D1/SQLite

Choose one D1 batch per command, with database-side CHECK assertions; never try to abort after inspecting a returned batch result, because it has already committed. D1 executes a batch in one transaction and rolls it back on a statement error; a zero-row UPDATE is not an error. [D1 batch contract](https://developers.cloudflare.com/d1/worker-api/d1-database/)

The SQL below is a proposed replacement/addendum to architecture.md:248–294, not a runnable migration: the source journal_lines definition ends unfinished at architecture.md:293–294, and parent/source tables still need their full schema. Rebuild table definitions to apply changed columns and table constraints; do not use unsupported SQLite ALTER TABLE ADD CONSTRAINT.

~~~sql
-- Replace journal_entries.ledger_seq at architecture.md:251:
ledger_seq INTEGER,
-- Add inside journal_entries; retain existing idempotency uniqueness:
CHECK ((status = 'posted' AND ledger_seq IS NOT NULL AND ledger_seq > 0
        AND posted_by IS NOT NULL AND posted_at IS NOT NULL)
    OR (status IN ('draft','discarded') AND ledger_seq IS NULL)),
CHECK ((source_type = 'reversal' AND reversal_of_entry_id IS NOT NULL
        AND source_id IS NOT NULL AND source_id = reversal_of_entry_id)
    OR (source_type <> 'reversal' AND reversal_of_entry_id IS NULL)),
CHECK (source_type = 'manual' OR source_id IS NOT NULL),

-- Add inside journal_lines; omit tx_currency/debit_tx/credit_tx/FX fields:
CHECK ((debit_idr > 0 AND credit_idr = 0)
    OR (credit_idr > 0 AND debit_idr = 0)),
UNIQUE (company_id, journal_entry_id, line_no),
CHECK (line_no > 0)

-- After completing both table definitions:
CREATE UNIQUE INDEX uq_posted_source
ON journal_entries(company_id, source_type, source_id)
WHERE status = 'posted' AND source_id IS NOT NULL;
DROP INDEX idx_unique_reversal;
CREATE UNIQUE INDEX idx_unique_reversal
ON journal_entries(company_id, reversal_of_entry_id)
WHERE status = 'posted' AND reversal_of_entry_id IS NOT NULL;

CREATE TABLE ledger_counters (
  company_id TEXT PRIMARY KEY REFERENCES companies(id),
  last_seq INTEGER NOT NULL CHECK(last_seq >= 0)
) STRICT;
CREATE TABLE posting_assertions (
  command_id TEXT NOT NULL,
  guard TEXT NOT NULL,
  ok INTEGER NOT NULL CHECK(ok = 1),
  PRIMARY KEY(command_id, guard)
) STRICT;

-- Examples inside the batch; :company comes only from membership.
INSERT INTO posting_assertions VALUES (:command, 'period',
  EXISTS(SELECT 1 FROM periods WHERE company_id=:company
    AND period_year=:year AND period_month=:month AND status='open'));
INSERT INTO posting_assertions VALUES (:command, 'draft',
  EXISTS(SELECT 1 FROM journal_entries WHERE company_id=:company
    AND id=:entry AND status='draft' AND row_version=:version));
UPDATE ledger_counters SET last_seq=last_seq+1
WHERE company_id=:company AND last_seq < 9223372036854775807;
INSERT INTO posting_assertions VALUES (:command, 'sequence-write', changes()=1);
-- Candidate lines/snapshots were saved and versioned before the post command.
UPDATE journal_entries SET status='posted', posted_by=:actor, posted_at=:now,
  ledger_seq=(SELECT last_seq FROM ledger_counters WHERE company_id=:company)
WHERE company_id=:company AND id=:entry AND status='draft' AND row_version=:version;
INSERT INTO posting_assertions VALUES (:command, 'promotion-write', changes()=1);
-- Source/payment/audit writes and their assertions also precede this cleanup.
DELETE FROM posting_assertions WHERE command_id=:command;
~~~

Each predicate in steps 2–5 must use INSERT ... VALUES (..., EXISTS(...)) or COALESCE(predicate,0), so a missing row produces a failing CHECK rather than no assertion row. Apply the shown changes() assertion immediately after every required conditional write. Read current payment totals and mutable-reference versions inside this batch; preflight reads alone are insufficient. Sequence counters are initialized at company creation; missing counters abort. A concurrent exact retry may lose a constraint race: after rollback, read the existing committed entry through an authoritative read and return it only if tenant, entry ID and payload match.

Required triggers: reject UPDATE/DELETE of a header whose OLD.status is posted; reject INSERT into a posted parent; reject UPDATE/DELETE of a line under a posted OLD parent and UPDATE moving a line to a posted NEW parent. Use RAISE(ABORT, 'immutable posted ledger'); also reject direct INSERT of a posted header, forcing draft → guarded promotion. At promotion a trigger checks at least two lines, equal integer sums, matching open period/date, and, for a reversal, a posted non-reversal target plus exact swapped lines (including account/party/tax references and snapshots). Draft line updates/deletes/inserts bump parent row_version. Audit events reject all UPDATE/DELETE. A failed trigger aborts its statement and therefore the D1 batch. [SQLite trigger error semantics](https://www.sqlite.org/lang_createtrigger.html)

Bind i64 money as validated decimal text and CAST to INTEGER, and read aggregates as text; reject out-of-range input in Rust before SQLite can clamp a cast. Keep the sum-of-debits bound within i64 for SQLite validation. The source index above uses only its own row; SQLite partial indexes cannot contain subqueries. [SQLite partial-index restrictions](https://www.sqlite.org/partialindex.html)

### Acceptance tests

1. Given a valid draft, when two identical submissions race, then one entry, sequence, source transition and post audit event exist and both successful responses identify that entry; a changed payload with the same key returns 409.
2. Given the same source and two different keys/drafts, when posting races, then only one posts; after its reversal, another original post for that source still fails.
3. Given a posted original, when reversed, then exact swapped lines post in an open period, the original remains unchanged, and both sum to zero; a second reversal and reversal-of-reversal both fail.
4. Given a stale draft or a concurrently changed account, membership, tax status or source, when posting, then it revalidates or fails without sequence, source, allocation or audit residue.
5. Given a post racing a lock, when either wins serialization, then only post-before-lock or lock-before-rejected-post is observable; a lock permits drafts but never a later post into that locked month.
6. Given two payments each exceeding the remaining balance when combined, when submitted concurrently, then at most one succeeds; a concurrent paid-invoice reversal cannot bypass the payment check.
7. Given malformed dates, wrong periods, one/zero lines, both-sided/negative/zero amounts, non-IDR, overflow or invalid control-account references, when posting, then all effects roll back.
8. Given a deliberately zero-row guarded write or failed last audit write, when the batch runs, then the entire batch rolls back; adding/moving/editing/deleting a posted line or editing/deleting its header fails.

## P-02 Tenant isolation (resolves D-02)

### Authorization and relational contract

The existing company-scoped-query rule (prd.md:430) is mandatory but insufficient: architecture.md:262,278 references global IDs and architecture.md:280,283–284 lacks tenant-enforcing foreign keys.

- The authenticated session identifies a person. A selected company is only a lookup hint: the API verifies an active membership for that person and derives company_id and effective roles from it on every request. Reject company_id in business payloads. Reject disabled memberships and unauthorized object actions; do not trust UI role switches (prd.md:114,450,454; ui-spec.md:28).
- Every object lookup, mutation, list, export, background job and idempotency replay uses the derived tenant. Referenced IDs are resolved under that tenant before core validation. Missing and foreign-tenant objects return the same not-found response, without disclosing existence.
- Every tenant-owned parent has UNIQUE(company_id,id); every child relationship carries that composite foreign key. company_id is immutable, NOT NULL and references companies(id). Use restrictive deletion/update behavior, never cascading deletion of history.
- Extend this to membership actors, periods, source documents and P-03 events. Source type/ID is polymorphic, so core and transactional guards must resolve the specific source table under the tenant; a generic FK to an arbitrary ID is not sufficient. Actor columns must reference tenant membership keys (or composite company/user keys unique in memberships), not an unscoped user.
- Private object keys begin with server-generated company_id, for example company_id/period/content_hash.xml, matching architecture.md:125. Authorize metadata and downloads before signing or streaming; do not accept arbitrary client storage keys, share cross-tenant signed URLs, or rely on prefixing alone. Prefix caches/export jobs with the same tenant.

### On D1/SQLite

Use these indexes and CREATE TABLE constraints in the replacement 8.2 definitions. Parent names below normalize the singular entity names in prd.md:424 to plural SQL names; they are proposed schema names, not existing migrations.

~~~sql
CREATE UNIQUE INDEX uq_entry_tenant ON journal_entries(company_id,id);
CREATE UNIQUE INDEX uq_account_tenant ON accounts(company_id,id);
CREATE UNIQUE INDEX uq_party_tenant ON parties(company_id,id);
CREATE UNIQUE INDEX uq_tax_document_tenant ON tax_documents(company_id,id);
CREATE UNIQUE INDEX uq_line_tenant ON journal_lines(company_id,id);

-- journal_entries: replace the single-column reversal FK at architecture.md:262:
FOREIGN KEY(company_id) REFERENCES companies(id),
FOREIGN KEY(company_id,reversal_of_entry_id)
  REFERENCES journal_entries(company_id,id),
FOREIGN KEY(company_id,period_year,period_month)
  REFERENCES periods(company_id,period_year,period_month)

-- journal_lines: replace architecture.md:278 and complete missing references:
FOREIGN KEY(company_id) REFERENCES companies(id),
FOREIGN KEY(company_id,journal_entry_id) REFERENCES journal_entries(company_id,id),
FOREIGN KEY(company_id,account_id) REFERENCES accounts(company_id,id),
FOREIGN KEY(company_id,party_id) REFERENCES parties(company_id,id),
FOREIGN KEY(company_id,tax_document_id) REFERENCES tax_documents(company_id,id)
~~~

Add UNIQUE(company_id,id) to memberships and composite FOREIGN KEY(company_id,drafted_by) / FOREIGN KEY(company_id,posted_by) REFERENCES memberships(company_id,id) to journal_entries; store membership IDs in these actor columns and compare their person IDs for maker-checker enforcement. Periods have PRIMARY KEY(company_id,period_year,period_month). Apply the same composite pattern to accounts.parent_id, tax_documents.party_id, invoice.party_id/tax_document_id, payment.invoice_id/party_id/cash_account_id/tax_document_id, and tenant-owned rule references (prd.md:424). A deliberately global immutable rule catalogue may use a global rule FK; company-specific rule activation remains tenant-owned. Nullable party/tax references are allowed only where P-01 permits absence.

Verify PRAGMA foreign_keys returns 1 on the chosen adapter; do not disable it for writes. SQLite composite foreign keys require matching parent uniqueness; CHECK constraints do not replace them. [SQLite foreign-key requirements](https://www.sqlite.org/foreignkeys.html)

### Negative acceptance tests

1. Given membership only in A, when the client selects B, forges company_id=B, or uses a disabled A membership, then authorization fails before accounting writes.
2. Given an A line, when its journal_entry_id names B's entry, then API authorization and a direct constraint test both fail.
3. Given an A line, when its account_id, party_id or tax_document_id independently names B's corresponding row, then each of the three cases fails at API and FK level, including line UPDATE.
4. Given an A reversal or period reference, when its target exists only in B, then it fails; a globally valid UUID does not grant access.
5. Given A's invoice/payment/tax document, when any referenced source, parent account, party, cash account, event or actor membership belongs only to B, then the relevant composite FK or transactional source guard rejects it.
6. Given A's user, when requesting B's object/export/blob via direct URL, modified prefix, guessed key or idempotency key, then no data or signed URL is returned.
7. Given a person belonging to both A and B, when acting under A membership with a B object, then the request still fails; membership in both does not merge tenant contexts.

## P-03 Tax-document lifecycle and accruals (resolves D-03)

**Revised 4 December 2026 after accounting-tax-research.md.** The first version booked output VAT to a holding account and left it out of tax due until a faktur was issued (old P-03 at blocker-proposals.md:181,183). Research finding D says that is wrong: output VAT is owed from the **tax point** (when the supply happens, or earlier if paid in advance), not from when the faktur is issued (PP 44/2022 Art. 23; accounting-tax-research.md:59–61,146). This revision fixes that and applies findings A, B, C, E and I. Legal points the research could not settle are marked **consultant question #N**, matching the numbered list at accounting-tax-research.md:262–274.

### Immutable facts, append-only events

The PRD lets a tax document's status change in place (prd.md:398–401), but also forbids UPDATE on non-draft rows (prd.md:442), and it holds back commercial posting until the faktur is issued (prd.md:404–407). **Changes prd.md:398–407,424,442:** keep tax-document facts immutable, record every lifecycle step as an appended event, and stop using issuance as a gate for any ledger posting.

- Working drafts are edited in the control plane. On export, or when recording a document issued outside Aequitas, create an immutable `tax_documents` snapshot: tenant, kind (`faktur_keluaran`, `faktur_masukan`, `bupot_issued`, `bupot_received`), commercial source ID, party/NPWP/NITKU snapshots, `tax_point_date`, `faktur_date` (the date printed on the document, null until known), `invoice_masa`, price, DPP/tax amounts, rule ID, export fingerprint, and optional `retry_of_document_id` / `replaces_document_id`. Snapshots are never updated or deleted; a revised fact needs a new document ID.
- `tax_point_date` comes from the commercial source: delivery of goods, completion/recognition of a service fee, or an earlier advance or stage payment (PP 44/2022 Art. 23(1)–(5); finding A, accounting-tax-research.md:59–61). It is separate from `faktur_date`. Which advance and staged-work cases move the tax point earlier: **consultant question #2**.
- `tax_document_events` stores one row per step, each in one of four **tracks**. The current value of each track is its latest event; facts never change.
  - `review` (internal): `prepared → reviewed`. A reviewer checked our own data. This is not DJP acceptance.
  - `djp` (Coretax): `exported → submitted → djp_approved | djp_rejected`, and later `djp_approved → cancelled | replaced`. The view exposes `submitted_at` and `approved_at` (DJP acceptance and serial number) as separate columns (finding B, accounting-tax-research.md:73–83,91).
  - `credit` (buyer side, `faktur_masukan` only): `pending → creditable | non_creditable`. This is our decision as the buyer; DJP acceptance is necessary for it but not sufficient (finding C, accounting-tax-research.md:102).
  - `report` (return): `reported`, which carries `reported_masa`, the tax-return period that actually contains the document.
- The Coretax serial number and its evidence arrive only through events; never invent a number (prd.md:403). Export stores immutable bytes and a fingerprint, but it is not submission and not approval.
- A preparer records events. A reviewer posts any resulting journal under P-01. An event never inserts ledger lines directly. An event may be recorded in a locked accounting period; only a journal it requires needs an open period, or a Closer-authorized adjustment date.

### Four different "undo" cases (finding B, accounting-tax-research.md:89–95)

| Case | What happened | Tax-document handling | Ledger effect |
|---|---|---|---|
| Rejected-submission retry | DJP rejected the upload, so no faktur exists yet. | New snapshot with `retry_of_document_id`; resubmit. Not a replacement. | None. Output VAT has been owed since the tax point anyway. If the faktur is dated in the masa being settled, the rejection blocks that settlement until the retry is approved. |
| Statutory replacement (pengganti) | An accepted faktur needs correcting. | New snapshot with `replaces_document_id`. The predecessor gets a `replaced` event. The successor is reported in the original period. | None if amounts are unchanged. Otherwise one reviewed delta entry (see below). If the original masa is already settled, the delta goes to a correction of that masa, never to the current masa. |
| Cancellation (pembatalan) | An accepted faktur is withdrawn, e.g. wrong buyer, but the sale is real. | `cancelled` event. A new document for the correct buyer is still required. | None. The sale and its output VAT stay. Cancelling a document is not proof that the sale went away. Until the new faktur is reported, the VAT is an open exception again; if the cancelled document's masa was already settled, that masa needs a correction. |
| Commercial reversal / return | The sale really did not happen, or goods came back. | Return or cancellation evidence, per **consultant question #4**. | A reviewed commercial adjustment (P-01 reversal or credit note) reduces revenue, AR and output VAT together. The reduction enters the settlement of the masa in which the return document is reported. |

There is no automatic "move VAT back to holding" rule for any of these cases. Exact Coretax steps, correction periods and buyer-side actions for each case are **consultant question #4**.

### Output VAT: a liability from the tax point

**Changes prd.md:404–407 and old P-03 :181,183:** post the customer invoice at the tax point, whatever state the faktur is in, with output VAT going straight to `ppn_keluaran`.

- **Drop `ppn_keluaran_held`.** Research D allows a holding account only if it stays a liability that is counted in tax due. A sub-account that behaves exactly like `ppn_keluaran` adds nothing, and it invites the old mistake of leaving it out of the tax total. Whether the faktur is missing is a paperwork status on the document, not a ledger account.
- The due-tax reconciliation for a period still lists **every** output-VAT line whose `tax_point_date` falls in that period, whether or not it has a faktur. Missing paperwork never removes the liability. **The settlement and payment for a masa cover only what that masa's SPT reports** (D-24): `djp_approved` documents whose `faktur_date` falls in the masa, later confirmed by `reported_masa`. Two kinds of exception follow:
  - **Belongs to this masa, not final:** a faktur dated in the masa but not yet `djp_approved` (exported, submitted, or rejected and awaiting retry). It blocks the settlement until it is approved.
  - **Belongs to a later masa:** no faktur yet, or a faktur dated in a later masa. The line stays in `ppn_keluaran` as an open exception. The Closer must acknowledge each one with a reason before posting. It then carries to the masa in which its faktur is reported and enters that masa's settlement. The only departure is a correction for the tax-point masa directed by the consultant.

  Approving this design and its journals: **consultant questions #1 and #2**.
- A faktur created late can bring a fine of 1% of DPP, and one created more than three months late can be invalid for the buyer's input credit (finding A, accounting-tax-research.md:63–65). Show this as a warning, and carry the expected fine with a carried exception. Post the fine only when it is assessed.
- When the approved faktur's DPP/PPN differs from the posted amount (for example, a rounding stage, see below), a reviewed `tax_amount_adjustment` entry posts the difference between AR and `ppn_keluaran`, using source = the event ID and P-01 permanent uniqueness. A posted commercial total is never rewritten.
- One commercial source per faktur is a product restriction in the MVP. Combined monthly faktur, advances and staged invoices show an explicit "not supported" message rather than being mapped silently (finding B, accounting-tax-research.md:93).

### Input VAT: a pending queue with a credit window (finding C, accounting-tax-research.md:102–114)

**Changes prd.md:355–365 and old P-03 :182:** `ppn_masukan_held` stays, but now as a temporary review queue, never a permanent asset.

- A PKP purchase posts its VAT to `ppn_masukan_held` with credit state `pending`, unless the reviewer has already marked it `creditable` with evidence, in which case it posts to `ppn_masukan`.
- Store `invoice_masa` (the faktur month), `last_credit_masa` = invoice_masa + 3 periods, `claimed_masa`, reason, evidence and reviewer. A December invoice can be credited in December through March. The date we received or uploaded it does not restart the window (UU PPN Art. 9(9)).
- `pending → creditable` needs `djp_approved`, the correct buyer identity, and a business purpose. One reviewed transfer then debits `ppn_masukan` and credits held, with `claimed_masa ≤ last_credit_masa`.
- `pending → non_creditable` (known non-creditable): one reviewed transfer debits the purchase's expense or asset cost account and credits held. A pending item past `last_credit_masa` becomes an overdue exception that must be resolved this way.
- Only `ppn_masukan` claimed in a period enters that period's settlement. Held items never do. Which evidence proves eligibility, and how expired, cancelled, mixed-use and pre-registration VAT are treated: **consultant question #3**.

### Withholding: posting is not gated by the slip (finding E, accounting-tax-research.md:173–177)

**Changes brd.md:79, prd.md:375–379,409 and old P-03 :192–194:** five separate steps, each with its own evidence:

1. **Economic posting** at the withholding trigger: payment, availability for payment, or due date, whichever the rule says. Payer side: debit expense gross, credit AP net, credit `utang_pph23` (or 4(2)/21). Recipient side, at receipt: debit cash and `pph23_dibayar_dimuka`, credit AR. Revenue is never reduced (prd.md:377).
2. **Withholding obligation**: the liability above, linked to its `tax_rule_id`.
3. **Slip issuance**: a `bupot_issued` document, signed by the taxpayer's authorized signer in Coretax (PER-12/PJ/2026). For `bupot_received`, a missing slip is a `pending` evidence flag, not a reason to leave the payment unposted.
4. **Deposit**: a payment journal debiting `utang_pph23` and crediting cash, due by the 15th of the next month.
5. **Filing**: a `reported` event with `reported_masa`, due by the 20th (PMK 81/2024 Arts. 94, 171).

XML is generated from the posted transaction, has no ledger effect, and is never a posting prerequisite. This removes the circular dependency at prd.md:188,408. Reconcile liabilities against slips, then deposits, then filed returns. Specific PPh 23/4(2)/21 objects, trigger dates and slip deadlines: **consultant question #5**. Final-tax (4(2), 0.5%) amounts use separate accounts from creditable PPh 23; final-tax eligibility is **consultant question #6**.

### Rounding (finding I, accounting-tax-research.md:228–238)

**Changes prd.md:341–351 and old P-03 :184:** round whole-Rupiah DPP and PPN half-up (PER-11/PJ/2025 Art. 129(2)–(3)). For a single-line, positive, ordinary document: DPP = half_up(price × 11/12), then PPN = half_up(DPP × 12/100). Rp10,000,000 gives DPP 9,166,667 and PPN 1,100,000. Keep the prd.md:347 bounds as a check on typed-in amounts.

The research did not settle whether rounding happens per line or on the header total, nor how discounts or negative corrections are handled. So **XML export is blocked for multi-line, discounted and negative documents** until official fixtures match (**consultant question #7**). Those invoices still post their output VAT, computed on the document total, and any difference from the approved faktur goes through `tax_amount_adjustment`. The reviewer-entered "contractual VAT" exception (old P-03 :184) is withdrawn.

### December service, January faktur (finding D, accounting-tax-research.md:128–146)

The example is an ordinary taxable service by a PKP seller: Rp10,000,000, completed and earned on 20 December, no advance payment, and VAT of Rp1,100,000 (DPP 9,166,667). Revenue stays at the selling price (prd.md:329).

**Case 1: faktur dated 20 December, submitted and approved on 5 January.** This faktur belongs to the December return, and the January approval alone does not make it late.

| Entry/date | Account | Debit (Rp) | Credit (Rp) |
|---|---|---:|---:|
| Sale at tax point, 20 Dec | Piutang usaha | 11,100,000 | 0 |
| Sale at tax point, 20 Dec | Pendapatan | 0 | 10,000,000 |
| Sale at tax point, 20 Dec | PPN Keluaran | 0 | 1,100,000 |
| December settlement (illustrative; no input VAT), 31 Dec | PPN Keluaran | 1,100,000 | 0 |
| December settlement (illustrative; no input VAT), 31 Dec | Utang PPN | 0 | 1,100,000 |

The 5 January approval is an event only (`approved_at` = 5 Jan, `faktur_date` = 20 Dec, `reported_masa` = December), so January gets no journal. Until that approval, the faktur is a "belongs to this masa, not final" exception, so the December settlement waits for it. It is dated 31 Dec and posted while December is still open.

**Case 2: faktur actually dated 5 January (late-dated).** The tax point is still December. PER-11 Art. 60(1) puts the faktur's reporting in its creation month, January.

| Entry/date | Account | Debit (Rp) | Credit (Rp) |
|---|---|---:|---:|
| Sale at tax point, 20 Dec | Piutang usaha | 11,100,000 | 0 |
| Sale at tax point, 20 Dec | Pendapatan | 0 | 10,000,000 |
| Sale at tax point, 20 Dec | PPN Keluaran | 0 | 1,100,000 |
| 5 Jan | (no journal; event only) | 0 | 0 |
| January settlement (illustrative; no input VAT), 31 Jan | PPN Keluaran | 1,100,000 | 0 |
| January settlement (illustrative; no input VAT), 31 Jan | Utang PPN | 0 | 1,100,000 |

December's due-tax reconciliation lists the Rp1,100,000 and flags it "late-dated faktur: tax point December, faktur January". The December SPT does not report this faktur, so the December settlement leaves it out. Before posting, the Closer acknowledges the exception with a reason. The Rp1,100,000 stays in `ppn_keluaran` at 31 December and enters the January settlement shown above. No second liability is created. The exception shows a warning for a possible fine of 1% × 9,166,667 ≈ Rp91,667, posted only when assessed. If the consultant directs a correction for December instead, the Closer records it under the lock rules. The filing and correction steps are **consultant question #1**.

In both cases December holds revenue of Rp10,000,000, AR of Rp11,100,000 and an output-VAT liability of Rp1,100,000, and every entry balances. The precise journal treatment is rated Likely (accounting-tax-research.md:137) and needs the company accountant's approval (**consultant question #2**).

### On D1/SQLite

`tax_documents` is STRICT, with UNIQUE(company_id,id), CHECKs on kind and on whole-Rupiah amounts, and composite FKs for tenant, source, party, `retry_of_document_id` and `replaces_document_id` (P-02). `tax_document_events` is STRICT with PRIMARY KEY(id), UNIQUE(company_id,id), UNIQUE(company_id,tax_document_id,event_no), UNIQUE(company_id,idempotency_key), CHECK(event_no>0), CHECK(track IN ('review','djp','credit','report')), a CHECK on (track, state) pairs, an `event_at` field (the external date of the step) separate from `recorded_at`, nullable `reported_masa`/`claimed_masa`, and composite FKs to documents and memberships.

~~~sql
CREATE UNIQUE INDEX uq_tax_event_order
  ON tax_document_events(company_id,tax_document_id,event_no);
CREATE UNIQUE INDEX uq_tax_event_retry
  ON tax_document_events(company_id,idempotency_key);
CREATE UNIQUE INDEX uq_tax_successor
  ON tax_documents(company_id,replaces_document_id)
  WHERE replaces_document_id IS NOT NULL;
CREATE UNIQUE INDEX uq_tax_retry_successor
  ON tax_documents(company_id,retry_of_document_id)
  WHERE retry_of_document_id IS NOT NULL;
CREATE TRIGGER tax_event_no_update BEFORE UPDATE ON tax_document_events
BEGIN SELECT RAISE(ABORT, 'immutable tax event'); END;
CREATE TRIGGER tax_event_no_delete BEFORE DELETE ON tax_document_events
BEGIN SELECT RAISE(ABORT, 'immutable tax event'); END;
~~~
Use either these indexes or the equivalent UNIQUE table constraints, not both. Add matching UPDATE/DELETE abort triggers on `tax_documents`.

The event batch checks, using P-01's failing-CHECK pattern, that the expected latest event_no is unchanged, that the transition is allowed within its track, that the required evidence is present, and that a replacement has the same source and no cycle. Only then does it insert event_no+1 and the audit event. A view `tax_document_status` derives `submitted_at`, `approved_at`, the DJP state, the credit state and `reported_masa` from the latest event per track, using ordinary SELECTs inside the batch and never a partial-index subquery. Tax-effect journals (`tax_credit_transfer`, `tax_noncreditable_transfer`, `tax_amount_adjustment`) use source_id = event ID, P-01 permanent source uniqueness, and P-01's atomic posting contract. Output-VAT reconciliation is a query over posted `ppn_keluaran` lines grouped by `tax_point_date` month and joined to the document status. It never reads a "held" balance. The settlement amount for a masa sums only lines whose document is `djp_approved` with `faktur_date` in that masa. Acknowledgements are stored in an append-only, STRICT `vat_exception_acks` table: company, settlement masa, journal line or document, reason, membership, `carried_to_masa`. It has UNIQUE(company_id, settlement_masa, journal_line_id), no UPDATE or DELETE, and composite tenant FKs (P-02). The settlement batch asserts, with P-01's failing-CHECK pattern, that no "belongs to this masa, not final" line exists and that every "later masa" line has an acknowledgement.

### Acceptance tests

1. Given the Case 1 example, when the invoice posts on 20 Dec with no faktur, then December has revenue 10,000,000, AR 11,100,000 and `ppn_keluaran` 1,100,000, December's due-tax reconciliation includes 1,100,000, December's settlement is blocked until the faktur dated 20 Dec is approved, and the 5 Jan approval adds an event but no journal. After it, the December settlement includes 1,100,000.
2. Given Case 2, when `faktur_date` = 5 Jan is recorded, then December's reconciliation still lists 1,100,000 flagged late-dated. December's settlement cannot post until the Closer acknowledges it with a reason, and then excludes it. `ppn_keluaran` keeps 1,100,000 at 31 Dec. The January settlement includes 1,100,000 once the faktur is approved, and no second liability is created.
3. Given an invoice with no faktur at period end, when the settlement draft is built, then the VAT is listed as a missing-faktur exception and stays in `ppn_keluaran`. It is excluded from this settlement only after an acknowledgement with a reason, and it enters the settlement of the masa in which its faktur is reported. Missing paperwork never removes the liability.
4. Given a rejected submission, when it is retried, then a new snapshot linked by `retry_of_document_id` is created and no ledger line changes. A second retry of the same predecessor fails on `uq_tax_retry_successor`.
5. Given an approved faktur, when it is replaced with equal amounts, then there is no journal. With different amounts, exactly one reviewed `tax_amount_adjustment` posts, even under concurrent submits.
6. Given a wrong-buyer cancellation, then revenue, AR and output VAT are unchanged and a new-document task is shown. Given a real return, then only a reviewed commercial adjustment reduces revenue, AR and VAT.
7. Given a December input faktur that is still pending, then it stays in held and out of settlement. `creditable` with `claimed_masa` ≤ March posts one transfer. A `claimed_masa` of April fails. `non_creditable` moves the amount to cost.
8. Given an internal `reviewed` event without `djp_approved`, when a credit transfer is attempted, then it fails. DJP approval alone also cannot set `creditable` without a reviewer decision.
9. Given a vendor payment with PPh 23 and no slip yet, then the payment posts its liability. The slip, deposit and `reported` events attach later, and the reconciliation lists any liability that has no slip, deposit or filing.
10. Given Rp10,000,000 on one line, then the export gives DPP 9,166,667 and PPN 1,100,000 (half-up). A multi-line or negative document posts, but its XML export is refused.
11. Given immutable facts, when an event arrives, then the facts are unchanged. A duplicate idempotency key replays the earlier result, a changed payload conflicts, and stale or illegal transitions fail.
12. Given a locked period, when a late approval or cancellation is recorded, then the event is kept, but any journal it requires fails until an authorized date or reopen is supplied. Nothing is backdated silently.
13. Given an approved faktur in an already-settled masa, when it is replaced with a different amount or cancelled for a wrong buyer, then the current masa's settlement is unchanged, a correction task is raised for the original masa, and a cancelled line reappears as an open exception until its new faktur is reported.

## Impact on other docs

- P-01 changes prd.md:150,178–180,196,438 to permanent source uniqueness; clarifies prd.md:144–174,202,436–442 and tests at prd.md:642–672; changes currency exceptions at prd.md:300,668. Replace architecture.md:214,233 and complete architecture.md:248–294; update ui-spec.md:92–96 for terminal reversal and posting-only locks. Resolves the rule gap in D-01 (decision-register.md:10) on approval; affects D-13, D-14 and D-19 (decision-register.md:22–23,28).
- P-02 strengthens prd.md:424,430,450–454 and architecture.md:125,248–294; annotate ui-spec.md:28 and ui-spec.md:49 that actor/object access is server-authorized. Resolves the contract gap in D-02 (decision-register.md:11) on approval; D-22 auth-provider selection remains open (decision-register.md:31).
- P-03 changes prd.md:342,348,398–406,424,442,680–690 and extends prd.md:356–364,408,744; updates architecture.md:166,214,237 and adds lifecycle schema after architecture.md:294. Change ui-spec.md:44,76 from tax-gated commercial posting to separate accrual/issuance/approval states and ui-spec.md:47,98–102 to distinguish provisional amounts from issued export facts. Changes brd.md:79 to draft-based withholding export. Resolves the D-03 design contradiction (decision-register.md:12) on approval, subject to specialist confirmation; affects D-08 and D-20 (decision-register.md:17,29).
- D-04/D-05 remain open (decision-register.md:13–14): proposals do not approve a stack or release scope. Reflect accepted changes in phase-matrix.md:19,23,31–36,52 without advancing tax features into Phase 1. Refresh stale architecture line references in decision-register.md:10–12 and phase-matrix.md after editing; restored DDL is now at architecture.md:245–294.

## Open questions for the owner

1. Approve permanent posted-source uniqueness and a new source ID for commercial replacement? **Recommend yes:** it matches permanent voiding and requires no cross-row partial index.
2. Approve monthly period rows and the IDR-only gate even when a permission exists? **Recommend yes:** retain posting-only locks and leave drafts editable.
3. Approve pre-issuance commercial VAT accrual into holding, including reviewer-entered contractual amounts for nonmultiples of Rp300? **Recommend yes, subject to tax-specialist confirmation:** keep official DPP/PPN and XML issuance separate; this explicitly changes the PRD's no-unissued-guess rule only for commercial holding.
4. Confirm tax-period assignment, cancellation/replacement effects, input creditability and withholding export-before-post ordering? **Recommend a tax specialist signs off before Phase 2 release; do not infer legal timing from upload dates.**
5. Which store should implement the accepted contract? **Recommend retaining the PRD's Postgres preference until a D1 proof passes the same guard/rollback/concurrency cases** (prd.md:462,764); this page itself approves neither.

Validation: reviewed the cited local specifications and official D1/SQLite transaction/index documentation; no repository files were changed and the SQL/tests above were not executed.
Risk: these are proposed contracts, not verified migrations or tax advice; parent-table definitions, adapter behavior and marked regulatory assumptions still require implementation validation and owner approval.
