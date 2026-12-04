---
title: "Blocker Proposals (approved)"
description: "Approved rules for D-01 to D-03: posting, tenant isolation, tax-document lifecycle (P-03 pending tax-specialist confirmation)."
---


**Status: APPROVED by the owner on 2026-12-04. P-03 tax treatment is pending tax-specialist confirmation. The store is Cloudflare D1 (decision register), so the On D1/SQLite subsections are the chosen implementation path.** References below are relative to apps/docs/content/docs/development/ on the local docs/development-specs branch, read on 4 December 2026. D-01–D-03 are open at decision-register.md:10–12; D-05 remains open at decision-register.md:14 and prd.md:462.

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

### Immutable facts, append-only events

The mutable lifecycle at prd.md:398–400 conflicts with the non-draft UPDATE prohibition at prd.md:442; commercial posting is also delayed until issuance at prd.md:404–406. **Changes prd.md:398–406,424,442:** separate immutable tax_document facts from lifecycle events and remove issuance as a prerequisite for commercial accrual.

- Edit working tax drafts in the control plane. At export or recording an externally issued document, create an immutable tax_documents snapshot: tenant, kind, commercial source ID, party/identity snapshots, business/document date, tax period, price, DPP/tax amounts if known, rule ID and export fingerprint. Never update/delete that snapshot. Revised facts require a new document ID; exported snapshots are never overwritten.
- Append tax_document_events(id, company_id, tax_document_id, event_no, state, actor_membership_id, occurred_at, effective_date, coretax_number, creditable, reason, evidence_ref, replacement_document_id, idempotency_key, payload_sha256). Current status is the highest event_no, never a mutable fact column. Coretax-assigned number and issuance/approval evidence enter through events; do not fabricate a number (prd.md:402).
- Allowed transitions: initial draft_local; draft_local → issued_in_coretax, rejected or cancelled; issued_in_coretax → approved, rejected, cancelled or replaced; approved → cancelled or replaced; rejected → replaced; cancelled and replaced are terminal. Export records immutable bytes/fingerprint but does not itself advance issuance status. No approved → rejected shortcut: record cancellation/replacement evidence.
- Replacement links exactly one new document of the same tenant, kind and commercial source. Rejected-document replacement may start draft_local; replacing an issued/approved document requires the successor already issued. The successor must not already replace another document; prohibit cycles and multiple successors. Capture official replacement linkage when applicable — **verify with tax specialist**.
- A rejected draft is corrected through a new snapshot, not silently resubmitted with altered facts. Coretax-returned amounts differing from an export snapshot likewise require a new snapshot linked to the failed/superseded attempt.
- A preparer records evidence; a reviewer posts any resulting accounting transfer under P-01. An event never directly inserts ledger lines. A pending required transfer stays visible and blocks the affected tax settlement until reviewed; the lifecycle event itself may still be recorded when the accounting period is locked.

### Commercial accrual and tax recognition

**Changes prd.md:404–406:** post the invoice/bill on the date the underlying sale/purchase is recognized, irrespective of faktur status; recognize revenue/expense or the relevant asset and AR/AP once. This follows the completed-work boundary at prd.md:190; the specific recognition and tax-period treatment below are proposed assumptions — **verify with tax specialist**.

- Before output faktur issuance, book contractual VAT to ppn_keluaran_held, not settlement-eligible ppn_keluaran. On evidenced issuance, a reviewed transfer debits held and credits output VAT for the issued amount. If issuance predates commercial posting, use output VAT directly and mark that effect satisfied by the commercial journal; do not also transfer it.
- Input VAT starts in ppn_masukan_held until both issued and approved with explicit creditability evidence; issuance alone does not make it creditable. Then debit ppn_masukan and credit held. Already approved/creditable bills can use input VAT directly, retaining prd.md:356–364. Eligibility, crediting window, and which evidence establishes approval are assumptions — **verify with tax specialist**.
- Holding accounts are excluded from VAT settlement. Tax period comes from documentary/rule evidence, never automatically from the receipt/upload month; an applicable locked accounting period requires a Closer decision to reopen or use an explicitly authorized adjustment date. Issuance in January is not proof that December supply belongs in January's tax return — **verify with tax specialist**.
- **Changes prd.md:342,348,680–682:** for pre-issuance commercial accrual, accept a reviewer-confirmed whole-Rupiah contractual VAT amount into holding even when price is not a multiple of 300. Keep DPP uncomputed and label this “commercial accrual; not issued VAT”; do not auto-generate an official XML amount from it. Statutory DPP/PPN still require issued evidence and the integer bounds at prd.md:344–350. This provisional-accrual treatment requires approval — **verify with tax specialist**.
- Reject/cancel does not undo a real sale or payable. Before any tax recognition, leave contractual tax in holding pending resolution. After recognition, draft a reviewed compensating transfer returning output VAT or credited input VAT to holding, linked to the terminal event; do not rewrite or remove the earlier lines. If no replacement will follow, a reviewer-approved commercial adjustment handles customer refund/receivable reduction or nonrecoverable purchase cost; no automatic revenue reversal or write-off. Tax cancellation consequences and nonrecoverability treatment — **verify with tax specialist**.
- Replacement releases the old tax effect and recognizes the new one exactly once; it never reposts revenue/expense or the full AR/AP. Different issued amounts require an explicit reviewed delta against the contractual receivable/payable or cost, with evidence; they cannot silently change the original commercial total.
- Serialize tax-effect posting against the commercial source and latest event version. Use one source document per effect, source_type = tax_issuance / tax_credit_approval / tax_status_adjustment and source_id = event ID, with P-01 permanent uniqueness. Track the current effective tax document per commercial source as a versioned control reference; monetary position is always derived from posted lines. A superseded effect draft cannot post. Replacement is allowed only after prior required effects are posted/compensated or explicitly proved unnecessary.
- Preserve the no-reversal-of-reversal rule: tax compensations are new reviewed status-adjustment entries, not an attempt to reverse a reversal. Amounts equal the still-recognized effect determined from the ledger, not the document's original tax amount blindly.

### Withholding XML order

**Changes brd.md:79:** withholding XML is generated from a validated, version-frozen bill/payment draft: draft → export → record external issuance → reviewer posts the withholding-bearing transaction. Export does not require a posted bill/payment and has no ledger effect, removing the circular prerequisite with prd.md:188,408. Editing exported draft inputs invalidates that export; changed issued facts require replacement evidence before posting.

A commercial bill can accrue first without its later payment/withholding event; the issued slip gates only the withholding-bearing event, not the underlying expense/AP recognition. Customer receipts with withholding retain the linked bupot_received requirement and never reduce revenue (prd.md:188,376). Whether external issuance can precede the relevant payment, and the legal withholding recognition date, are assumptions — **verify with tax specialist**.

### December sale / January faktur

prd.md:330 specifies “base ratio 11/12 and rate ratio 12/100”; prd.md:350 supplies the Rp10,000,000 example with issued DPP Rp9,166,667 and PPN Rp1,100,000. The net sale therefore remains Rp10,000,000; this is not a claim that 11% is a separate statutory rate.

Assume completed work on 20 December, a contractual Rp1,100,000 tax accrual, no payment, and an evidenced faktur on 5 January with those amounts. January reclassification is illustrative accounting timing, not a filing-period ruling — **verify with tax specialist**.

| Entry/date | Account | Debit (Rp) | Credit (Rp) |
|---|---|---:|---:|
| Commercial sale, 20 Dec | Piutang usaha | 11,100,000 | 0 |
| Commercial sale, 20 Dec | Pendapatan | 0 | 10,000,000 |
| Commercial sale, 20 Dec | ppn_keluaran_held | 0 | 1,100,000 |
| Issuance transfer, 5 Jan | ppn_keluaran_held | 1,100,000 | 0 |
| Issuance transfer, 5 Jan | ppn_keluaran | 0 | 1,100,000 |

December contains revenue Rp10,000,000 and AR Rp11,100,000; January adds neither. Each entry balances. Official DPP is metadata on the immutable issued snapshot, not revenue.

### On D1/SQLite

Create tax_document_events as STRICT with PRIMARY KEY(id), UNIQUE(company_id,id), UNIQUE(company_id,tax_document_id,event_no), UNIQUE(company_id,idempotency_key), CHECK(event_no>0), a CHECK listing the six states above, and composite FKs to tax_documents, replacement tax_documents and memberships. Add UNIQUE(company_id,replacement_document_id) WHERE replacement_document_id IS NOT NULL to prevent two predecessors claiming one successor. Give the source control reference UNIQUE(company_id,source_type,source_id) and a row_version.

For example, the event uniqueness and replacement reservation are ordinary SQLite indexes:
~~~sql
CREATE UNIQUE INDEX uq_tax_event_tenant ON tax_document_events(company_id,id);
CREATE UNIQUE INDEX uq_tax_event_order
  ON tax_document_events(company_id,tax_document_id,event_no);
CREATE UNIQUE INDEX uq_tax_event_retry
  ON tax_document_events(company_id,idempotency_key);
CREATE UNIQUE INDEX uq_tax_successor
  ON tax_document_events(company_id,replacement_document_id)
  WHERE replacement_document_id IS NOT NULL;
CREATE TRIGGER tax_event_no_update BEFORE UPDATE ON tax_document_events
BEGIN SELECT RAISE(ABORT, 'immutable tax event'); END;
CREATE TRIGGER tax_event_no_delete BEFORE DELETE ON tax_document_events
BEGIN SELECT RAISE(ABORT, 'immutable tax event'); END;
~~~
Use either these indexes or the equivalent UNIQUE table constraints above, not both.

The event batch asserts expected latest event_no, the exact allowed transition, evidence requirements, same-source replacement and acyclicity using P-01's failing CHECK pattern before inserting event_no+1 and audit event. Initial event requires no predecessor; all later events require the expected predecessor. UPDATE/DELETE triggers RAISE(ABORT) on tax facts and events. Tax posting separately asserts that this event is still the applicable event and its source/effect is not already satisfied, then uses P-01's atomic posting contract. Never use a partial-index subquery to derive “latest” or “active” tax status.

### Acceptance tests

1. Given the December/January example, when commercial posting precedes issuance, then December revenue/AR exist exactly as above and January only reclassifies Rp1,100,000; held output VAT is absent from settlement.
2. Given Rp10,000,000 with no faktur, when posting the approved contractual accrual, then no official DPP is invented; issued DPP 9,166,667/PPN 1,100,000 passes the PRD bounds and the invalid figures in prd.md:682 fail.
3. Given immutable facts and an issued event, when approval arrives, then a new event appears without changing facts; duplicate event keys replay, changed payloads conflict, and stale/concurrent illegal transitions fail.
4. Given an unapproved input faktur, when issuance occurs, then input VAT remains held; approval plus creditability permits one reviewed transfer, never two under concurrent submissions.
5. Given rejection/cancellation before or after recognition, when processed, then revenue/AP survive, necessary compensating drafts are visible, and pending adjustments block settlement; no posted row is edited.
6. Given an issued replacement, when applied twice or concurrently with an old transfer draft, then only the current chain produces effects, old recognized tax is compensated once, new tax is recognized once, and revenue/expense is unchanged.
7. Given a locked required period, when recording cancellation or late issuance, then evidence is retained but journal posting fails until an authorized date/reopen is supplied; no silent backdating occurs.
8. Given a withholding draft, when exported before posting, then XML can be produced without ledger effects; issued evidence permits review/post, while edited exports, missing references and duplicate post attempts cannot double-recognize withholding.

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
