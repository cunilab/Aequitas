---
title: "Blocker Proposals (approved)"
description: "Approved rules for D-01 to D-03: posting, tenant isolation, tax-document lifecycle (P-03 pending tax-specialist confirmation)."
---


D-22 is no longer an open auth-provider choice. The [access architecture](/dev-docs/development/auth-architecture) (2026-12-09) adopts a custom Rust access module on the Worker.

**Status: APPROVED by the owner on 2026-12-04. P-03 incorporates the 2026-12-05 final review of D-24 and D-17. Its open tax points are numbered consultant questions. The store is Cloudflare D1 (decision register), so the On D1/SQLite subsections are the chosen implementation path.** References below are relative to apps/docs/content/docs/development/ on the local docs/development-specs branch, read on 4 December 2026. D-01–D-03 are open at decision-register.md:10–12; D-05 remains open at decision-register.md:14 and prd.md:462.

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

### Implementation status (posting pull request)

P-01 is built for manual journals in `0004_journals.sql` and described in [Manual journals and posting](/dev-docs/development/data-model#manual-journals-and-posting). Differences from the text above: posting needs an explicit open `periods` row (a draft, save or reversal draft opens its month, audited; the post never creates a row); the draft check is the header `row_version` plus an in-batch compare of the stored lines with the saved revision, with no line-level bump triggers; a manual journal cannot use a receivable or payable control account until the document workflows exist; source documents, payments and tax documents are not part of this pull request, so the source-uniqueness and allocation rules are not exercised yet. Every other rule above is enforced both by the Worker and by triggers.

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

**Engineering recommendation, confirm with consultant.** P-03 applies the final review of D-24 and D-17. The [numbered consultant questions](/dev-docs/development/accounting-tax-research#still-needs-a-licensed-tax-consultant) cover open filing, journal and operational details.

### Immutable facts, append-only events

Keep tax-document facts immutable and record each lifecycle step as an appended event. Post the commercial accrual at its tax point.

- Working drafts are edited in the control plane. On export, or when recording a document issued outside Aequitas, create an immutable `tax_documents` snapshot: tenant, kind (`faktur_keluaran`, `faktur_masukan`, `bupot_issued`, `bupot_received`), commercial source ID, party/NPWP/NITKU snapshots, `tax_point_date`, `faktur_date` (the date printed on the document, null until known), `invoice_masa`, price, DPP/tax amounts, rule ID, export fingerprint, and optional `retry_of_document_id` / `replaces_document_id`. Snapshots are never updated or deleted; a revised fact needs a new document ID.
- `tax_point_date` comes from the commercial source: delivery of goods, completion/recognition of a service fee, or an earlier advance or stage payment (PP 44/2022 Art. 23(1)–(5); finding A, accounting-tax-research.md:59–61). It is separate from `faktur_date`. Which advance and staged-work cases move the tax point earlier: **consultant question #2**.
- `tax_document_events` stores one row per step, each in one of four **tracks**. The current value of each track is its latest event. Facts never change.
  - `review` (internal): `prepared → reviewed`. A reviewer checked our own data. This is not DJP acceptance.
  - `djp` (Coretax): `exported → submitted → djp_approved | djp_rejected`, and later `djp_approved → cancelled | replaced`. The view exposes `submitted_at` and `approved_at` (DJP acceptance and serial number) as separate columns (finding B, accounting-tax-research.md:73–83,91).
  - `credit` (buyer side, `faktur_masukan` only): `pending → creditable | non_creditable`. This is our decision as the buyer; DJP acceptance is necessary for it but not sufficient (finding C, accounting-tax-research.md:102).
  - `report` (return): `reported`, which carries `reported_masa` and the SPT version that actually contains the document.
- The Coretax serial number and its evidence arrive only through events; never invent a number (prd.md:403). Export stores immutable bytes and a fingerprint, but it is not submission and not approval.
- A preparer records events. A reviewer posts any resulting journal under P-01. An event never inserts ledger lines directly. An event may be recorded in a locked accounting period; only a journal it requires needs an open period, or a Closer-authorized adjustment date.

### Retry, replacement, cancellation and return

| Case | Tax-document handling | Ledger and reporting effect |
|---|---|---|
| Rejected-submission retry | Keep the rejection and resubmit a new snapshot linked by `retry_of_document_id` within the approval deadline. Escalate if approval is unavailable. | No new accrual. Keep any unresolved item on the tax-point masa reconciliation. |
| Statutory replacement (*pengganti*) | Link the new snapshot with `replaces_document_id` and record the predecessor’s `replaced` event. | Apply the difference to the original reporting period and correct affected filed returns. Post one reviewed delta journal if the amounts change. |
| Cancellation because the transaction never occurred | Record the `cancelled` event and cancellation evidence. | Correct the original reporting period. Reverse the commercial entry if one was posted. Correct affected filed returns, including the buyer’s where applicable. |
| Cancellation for the wrong buyer when the sale occurred | Record the `cancelled` event and issue the correct invoice. | Preserve the sale and output VAT. Correct affected filed returns, including the buyer’s where applicable. Keep the item open until the new invoice and filing treatment are reconciled. |
| Actual return | Retain the return note and use its return date. | Post the reviewed commercial adjustment. If a later replacement incorporates the return, correct any previously reported return note so the reduction is counted once. |

Consultant question #4 covers Coretax steps, the affected seller and buyer returns, and evidence. [PER-11/PJ/2025 Arts. 31–32, 44, 48–50 and 58–60](https://stats.pajak.go.id/en/regulations/G61yQy51RD-per-11-pj-2025) · [DJP return procedure](https://www.pajak.go.id/id/coretaxpedia/retur-barang).

### Output VAT: a liability from the tax point

Post the sale and accrue output VAT to `ppn_keluaran` at the statutory tax point, including an earlier advance where applicable. The tax-point reconciliation lists every output-VAT line for that masa. The status of the faktur is recorded against the source.

- A valid original faktur is reported in the masa of its printed creation date under Art. 60(1). Submission and approval have their own dates. A missing faktur has no invoice masa. Keep a missing or late-dated faktur on the tax-point masa reconciliation as an open item with an owner, deadline and required filing or correction action. Acknowledgement does not defer payment. Obtain the documented treatment for the tax-point masa and reconcile any prior payments before finalizing the proposal. When the valid late original arrives, report it in its invoice masa and check what has already been settled.
- For ordinary e-Faktur, upload and approval are due by the 20th of the month after creation under Art. 44. Retry a rejected submission within the applicable approval deadline. If approval is unavailable, escalate before the payment and filing deadlines and document the authorized resolution. Under Art. 59, a faktur made more than three months after it was required is deemed unmade and the buyer cannot credit the VAT. Track the potential 1% DPP fine separately from VAT and post it only when assessed.
- A difference between the approved faktur and posted DPP or VAT creates a reviewed `tax_amount_adjustment` for the difference between AR and `ppn_keluaran`. Use the event ID as the source under P-01 permanent uniqueness. Keep the posted commercial total intact.

### VAT settlement and SPT reconciliation

The Closer prepares a proposal for the target masa and reconciles it to the Coretax draft SPT. Include applicable digunggung supplies, carried-forward credits and prior payments. Send unsupported items, including aggregate, advance or staged supplies the MVP cannot map, to manual reconciliation. The MVP maps one commercial source per faktur where supported.

Assign each effective source amount once to its reporting period and SPT version. Link corrections to the original assignment, apply a replacement’s difference to the original reporting period, and reconcile payments already allocated before calculating what remains due. Preserve the original version and its evidence. Follow the cancellation and return rules above when the effective amount changes.

Obtain documented treatment for open items before the applicable payment and filing deadlines. Complete any required payment and file in Coretax. The Closer posts the settlement only after the filed SPT and its receipt match the reconciled proposal and any payment evidence is allocated. A mismatch returns the proposal to reconciliation. Posting follows P-01 period controls. Consultant questions #1, #2, #4 and #7 cover this design.

Sources: [PP 44/2022 Art. 23](https://pajak.go.id/en/regulations/ERlXzmG1Mz-44-tahun-2022) · [PER-11/PJ/2025 Arts. 31–32, 44, 48–50 and 58–60](https://stats.pajak.go.id/en/regulations/G61yQy51RD-per-11-pj-2025) · [PER-12/PJ/2026](https://pajak.go.id/en/regulations/yNdK4DJlB8-per-12-pj-2026) · [KUP Art. 14(1)(d) and (4)](https://www.pajak.go.id/sites/default/files/2023-05/SDSN%202023%207.1_0.pdf) · [DJP aggregate reporting](https://pajak.go.id/id/coretaxpedia/xml-transaksi-digunggung) · [DJP compensation guidance](https://pajak.go.id/id/coretaxpedia/nilai-kompensasi-tidak-terisi).

### Input VAT: a pending queue with a credit window (finding C, accounting-tax-research.md:102–114)

**Changes prd.md:355–365 and old P-03 :182:** `ppn_masukan_held` stays, but now as a temporary review queue, never a permanent asset.

- A PKP purchase posts its VAT to `ppn_masukan_held` with credit state `pending`, unless the reviewer has already marked it `creditable` with evidence, in which case it posts to `ppn_masukan`.
- Store `invoice_masa` (the faktur month), `last_credit_masa` = invoice_masa + 3 periods, `claimed_masa`, reason, evidence and reviewer. A December invoice can be credited in December through March. The date we received or uploaded it does not restart the window (UU PPN Art. 9(9)).
- `pending → creditable` needs `djp_approved`, the correct buyer identity, and a business purpose. One reviewed transfer then debits `ppn_masukan` and credits held, with `claimed_masa ≤ last_credit_masa`.
- `pending → non_creditable` (known non-creditable): one reviewed transfer debits the purchase's expense or asset cost account and credits held. A pending item past `last_credit_masa` becomes an overdue exception that must be resolved this way.
- Only eligible `ppn_masukan` claimed in the period enters the ordinary credit total. Keep pre-registration purchases out of this queue. Where Art. 9(9a) applies, calculate the deemed credit as 80% of output VAT that should have been collected before registration and record the affected periods and evidence under D-17. Consult questions #3 and #10. [PMK 164/2023 Arts. 17–21 and examples](https://www.peraturan.go.id/files/permenkeu-no-164-tahun-2023.pdf) · [UU PPN Art. 9(9a)](https://www.pajak.go.id/sites/default/files/2021-12/SDSN%20UU%20PPN%20Indo-%20dengan%20tanda%20perubahan_UU%20HPP.pdf).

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

The 5 January approval records `approved_at`. The printed `faktur_date` stays 20 December. Record `reported_masa` and the SPT version when filing is evidenced. Approval creates no January journal. The illustrative settlement journal can post to 31 December once the filed return and receipt match the proposal and December is open.

**Case 2: valid original faktur dated 5 January (late-dated).** Post the same 20 December sale and VAT accrual. December's reconciliation retains Rp1,100,000 as an open item until the filing or correction treatment is documented. The later valid original is reported in January under Art. 60(1). Reconcile the January reporting amount against the December treatment and payments already made. Calculate any remaining settlement from the reconciled return and payment allocation. The document creates no second liability. Track the possible fine separately (1% × Rp9,166,667 ≈ Rp91,667), and post it only when assessed. Confirm the exact Coretax treatment and journal under consultant questions #1 and #2.

### On D1/SQLite

`tax_documents` is STRICT, with UNIQUE(company_id,id), CHECKs on kind and on whole-Rupiah amounts, and composite FKs for tenant, source, party, `retry_of_document_id` and `replaces_document_id` (P-02). `tax_document_events` is STRICT with PRIMARY KEY(id), UNIQUE(company_id,id), UNIQUE(company_id,tax_document_id,event_no), UNIQUE(company_id,idempotency_key), CHECK(event_no>0), CHECK(track IN ('review','djp','credit','report')), a CHECK on (track, state) pairs, an `event_at` field (the external date of the step) separate from `recorded_at`, nullable `reported_masa`, `spt_version` and `claimed_masa`, and composite FKs to documents and memberships.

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

The event batch checks, using P-01's failing-CHECK pattern, that the expected latest event_no is unchanged, that the transition is allowed within its track, that the required evidence is present, and that a replacement has the same source and no cycle. Only then does it insert event_no+1 and the audit event. A view `tax_document_status` derives `submitted_at`, `approved_at`, the DJP state, the credit state, `reported_masa` and SPT version from the latest event per track, using ordinary SELECTs inside the batch and never a partial-index subquery. Tax-effect journals (`tax_credit_transfer`, `tax_noncreditable_transfer`, `tax_amount_adjustment`) use source_id = event ID, P-01 permanent source uniqueness, and P-01's atomic posting contract.

Output-VAT reconciliation groups posted `ppn_keluaran` lines by the commercial tax-point masa and joins them to document status. Replace the proposed `vat_exception_acks` with append-only, STRICT `vat_open_items` records keyed by company, source line and revision. Store tax-point masa, optional document, status/reason, owner membership, deadline, required filing or correction action, and the authorized treatment and evidence when documented. Revisions preserve history and use composite tenant FKs (P-02). Pending approval records the approval deadline and escalation before payment and filing are due.

Store source assignments with the settlement proposal and its SPT version. Uniqueness covers company, SPT version and source amount identity, including replacement deltas. Preserve the original assignment on correction and allow only one effective assignment of the same amount across reporting periods and versions. Record draft and filed SPT evidence, receipt, payment allocations and manual reconciliation evidence with the proposal. In the P-01 atomic posting batch, check the expected proposal version, source assignments, documented treatment for open items, and agreement between the proposal, filed SPT, receipt and payment evidence. Apply permanent posting uniqueness to the proposal version, with a distinct source for authorized corrections.

### Acceptance tests

1. Given the Case 1 sale with no approved faktur on 20 December, December already has revenue 10,000,000, AR 11,100,000 and output VAT 1,100,000 on its reconciliation. Approval on 5 January adds an event and no journal. The Closer can post the December settlement only after the filed December SPT and receipt match its proposal.
2. Given a valid 5 January original, its document is reported in January. December retains the tax-point item and documented treatment. If December already accounted for or paid the amount, reconcile that allocation before calculating any January balance. No second liability or duplicate payment arises.
3. Given a missing faktur or unavailable approval, keep the liability on the tax-point reconciliation with an owner, deadline and action. Acknowledging the item cannot authorize deferral or settlement posting. Retry within the approval deadline, then escalate in time for payment and filing. A faktur made more than three months after it was required is deemed unmade and gives the buyer no credit. Any fine is tracked separately.
4. Given a rejected submission, when it is retried, then a new snapshot linked by `retry_of_document_id` is created and no ledger line changes. A second retry of the same predecessor fails on `uq_tax_retry_successor`.
5. Given an approved faktur, when it is replaced with equal amounts, then there is no journal. With different amounts, exactly one reviewed `tax_amount_adjustment` posts, even under concurrent submits.
6. Given cancellation of a transaction that never occurred, correct the original period and affected filed returns. For the wrong buyer on a real sale, preserve the sale, issue the correct invoice and correct the affected returns. Use the return date for an actual return. If a replacement later includes the same return, correct the previous return note to count the reduction once.
7. Given a December input faktur that is still pending, then it stays in held and out of settlement. `creditable` with `claimed_masa` ≤ March posts one transfer. A `claimed_masa` of April fails. `non_creditable` moves the amount to cost.
8. Given an internal `reviewed` event without `djp_approved`, when a credit transfer is attempted, then it fails. DJP approval alone also cannot set `creditable` without a reviewer decision.
9. Given a vendor payment with PPh 23 and no slip yet, then the payment posts its liability. The slip, deposit and `reported` events attach later, and the reconciliation lists any liability that has no slip, deposit or filing.
10. Given Rp10,000,000 on one line, then the export gives DPP 9,166,667 and PPN 1,100,000 (half-up). A multi-line or negative document posts, but its XML export is refused.
11. Given immutable facts, when an event arrives, then the facts are unchanged. A duplicate idempotency key replays the earlier result, a changed payload conflicts, and stale or illegal transitions fail.
12. Given a locked period, when a late approval or cancellation is recorded, then the event is kept, but any journal it requires fails until an authorized date or reopen is supplied. Nothing is backdated silently.
13. Given a February replacement of a December invoice, apply only the difference to December and link the correction to the original SPT assignment. The February proposal does not pay the same amount again.
14. Given a Coretax draft with digunggung supplies, credit carried forward and prior payments, reconcile them to the proposal. Unsupported items require manual evidence. A missing receipt, unresolved mismatch or duplicate effective assignment fails the posting batch.
15. Given late or official PKP registration, review the earlier supplies and affected returns. Store the SPPKP effective date and first masa of collection separately. Pre-registration purchases stay out of the ordinary queue and any applicable Art. 9(9a) credit uses 80% of output VAT that should have been collected.

## Impact on other docs

- P-01 changes prd.md:150,178–180,196,438 to permanent source uniqueness; clarifies prd.md:144–174,202,436–442 and tests at prd.md:642–672; changes currency exceptions at prd.md:300,668. Replace architecture.md:214,233 and complete architecture.md:248–294; update ui-spec.md:92–96 for terminal reversal and posting-only locks. Resolves the rule gap in D-01 (decision-register.md:10) on approval; affects D-13, D-14 and D-19 (decision-register.md:22–23,28).
- P-02 strengthens prd.md:424,430,450–454 and architecture.md:125,248–294; annotate ui-spec.md:28 and ui-spec.md:49 that actor/object access is server-authorized. Resolves the contract gap in D-02 (decision-register.md:11) on approval; D-22 auth-provider selection remains open (decision-register.md:31).
- P-03 changes prd.md:342,348,398–406,424,442,680–690 and extends prd.md:356–364,408,744; updates architecture.md:166,214,237 and adds lifecycle schema after architecture.md:294. Change ui-spec.md:44,76 from tax-gated commercial posting to separate accrual/issuance/approval states and ui-spec.md:47,98–102 to distinguish provisional amounts from issued export facts. Changes brd.md:79 to draft-based withholding export. Resolves the D-03 design contradiction (decision-register.md:12) on approval, subject to specialist confirmation; affects D-08 and D-20 (decision-register.md:17,29).
- D-04/D-05 remain open (decision-register.md:13–14): proposals do not approve a stack or release scope. Reflect accepted changes in phase-matrix.md:19,23,31–36,52 without advancing tax features into Phase 1. Refresh stale architecture line references in decision-register.md:10–12 and phase-matrix.md after editing; restored DDL is now at architecture.md:245–294.

## Open questions for the owner

1. Approve permanent posted-source uniqueness and a new source ID for commercial replacement? **Recommend yes:** it matches permanent voiding and requires no cross-row partial index.
2. Approve monthly period rows and the IDR-only gate even when a permission exists? **Recommend yes:** retain posting-only locks and leave drafts editable.
3. Confirm the commercial output-VAT accrual journal at the tax point and the documented filing treatment when faktur evidence is missing. See consultant questions #1 and #2.
4. Confirm tax-period assignment, cancellation/replacement effects, input creditability and withholding export-before-post ordering? **Recommend a tax specialist signs off before Phase 2 release; do not infer legal timing from upload dates.**
5. Which store should implement the accepted contract? **Recommend retaining the PRD's Postgres preference until a D1 proof passes the same guard/rollback/concurrency cases** (prd.md:462,764); this page itself approves neither.

Validation: reviewed the cited local specifications and official D1/SQLite transaction/index documentation; no repository files were changed and the SQL/tests above were not executed.
Risk: these are proposed contracts, not verified migrations or tax advice; parent-table definitions, adapter behavior and marked regulatory assumptions still require implementation validation and owner approval.
