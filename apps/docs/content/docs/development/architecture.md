---
title: Technical Architecture
description: Source document, imported as-is.
---
> **Decisions 2026-12-04:** Blocker proposals P-01 (posting), P-02 (tenant isolation) and P-03 (tax-document lifecycle, pending tax-specialist confirmation) are approved, and the store is Cloudflare D1. Where this document conflicts with [Blocker Proposals](/docs/development/blocker-proposals) or the [Decision Register](/docs/development/decision-register), those pages win. This document has not yet been rewritten to match.

CUNILAB ECOSYSTEM · CONSOLIDATED MASTER ENGINEERING BLUEPRINT 

# Aequitas Master Technical Architecture & Engineering Specification 

Date Verified: 3 December 2026  |  Scope: Monorepo, UI, ORM, Edge Stack, Math, Chronology, Audit & ACID Ledger 

Architectural Summary: Aequitas is engineered for 10-year Indonesian statutory durability ( UU KUP Pasal 28 ), mathematical exactness, and $0/month initial operation on Cloudflare's Free Tier with a zero-rewrite upgrade path to PostgreSQL 18. It combines a Turborepo hybrid Rust + TypeScript monorepo, the shadcn/ui headless component ecosystem, a Split-Plane SeaORM 2.0 + SeaQuery 1.0 persistence layer, residue-free Rust integer mathematics, bitemporal civil-date chronology ( jiff ), hash-chained audit logs, and an append-only ACID double-entry ledger. 

## 1. Monorepo Architecture & Turborepo Governance 

Aequitas uses a telescopic monorepo orchestrated by pnpm Workspaces and Turborepo [1]. Dependencies point strictly inward: apps/api → crates/store → crates/core on the backend, and apps/{web,docs} → packages/ui on the frontend. 

aequitas/ ├── Cargo.toml                  # Virtual Cargo workspace ([workspace.metadata] name = "aequitas-rust") ├── pnpm-workspace.yaml         # Declares apps/* and packages/* ├── turbo.jsonc                 # Unified TS + Rust task graph, caching rules, and boundary constraints ├── crates/ │ ├── core/                   # Pure Rust: zero DB/HTTP/ORM deps; Money(i64), residue math, jiff dates, SAK & tax rules │ └── store/                  # Rust persistence: SeaORM 2.0 entities (CRUD) + SeaQuery 1.0 atomic ledger batches ├── packages/ │ └── ui/                     # @aequitas/ui — shared shadcn/ui primitives, Tailwind v4 tokens, RupiahInput ├── apps/ │ ├── api/                    # Rust Cloudflare Worker (workers-rs Wasm): Auth, RBAC, D1 / SQLite-DO / R2 / KV bindings │ ├── web/                    # Next.js App Router (@opennextjs/cloudflare): accounting workspace UI │ └── docs/                   # Independent Next.js + Fumadocs Worker: bilingual operator & API documentation └── messages/                   # Shared locale dictionaries & canonical accounting glossary (id.json, en.json) 

Aequitas Master Technical Architecture & Engineering Specification 

Page 1 of 11 

### 1.1 Turborepo Unified Rust + TypeScript Rules 

- Hybrid Package Graph: Turborepo discovers both pnpm packages and Cargo crates via the root virtual Cargo.toml , hashing transitive local Rust crate dependencies, Cargo.lock , and the exact rustc -vV compiler identity [1]. 

Explicit Cross-Crate File Inputs: Any SQL migration file or Coretax XSD schema embedded via include_str! or include_bytes! must be listed alongside $TURBO_DEFAULT$ in turbo.jsonc task inputs so cache hits never serve stale SQL. Intermediate Rust library crates keep cache: false to rely on Cargo incremental builds while caching entrypoint checks, lints, and Wasm/OpenNext builds. 

Zero-Plugin Architectural Guardrails ( turbo boundaries ): Native boundaries rules in turbo.jsonc forbid apps/docs from importing accounting state, forbid packages/ui from importing app routes, and keep apps/web decoupled from Rust crates (communicating strictly over typed HTTP JSON DTOs). 

## 2. Frontend Design System, shadcn/ui Stack, & Bilingual Localization 

Initializing the workspace via pnpm dlx shadcn@latest init --monorepo [2] sets up synchronized components.json manifests in packages/ui and apps/web on Tailwind CSS v4 and the modern Base UI headless engine, themed to the Aequitas palette (Obsidian #111B19 , Emerald #28483E , Antique Gold #C6AA73 , Parchment #E9D9B7 ). 

### 2.1 Curated shadcn/ui Companion Stack for Financial Workflows 

|Accounting UI Surface|Selected Library & Primitive|Financial Engineering Rationale|
|---|---|---|
|Multi-Line Journal &<br>Invoice Forms|<Field/>+React Hook Form<br>+Zod v4|Uncontrolled inputs prevent full-form re-renders<br>across 50+<br>useFieldArrayjournal lines;<br>setFocus()jumps straight to an unbalanced<br>debit/credit cell on server validation errors.|
|Ledger, Trial Balance,<br>& Aging Grids|<Table/>+<br>@tanstack/react-table(+<br>react-virtual>1k rows)|Headless control over sticky right-aligned<br>columns (<br>font-variant-numeric:<br>tabular-nums ), hierarchical CoA group<br>expansion, and bulk row selection for Coretax<br>XML export.|
|Account & Party<br>Keyboard Lookup|Combobox (<br><Popover/>+<br><Command/>via<br>cmdk )|Bookkeepers work entirely by keyboard; filters<br>hundreds of Indonesian CoA leaf codes (<br>1-<br>1100 Kas ) and vendor/customer names in<br>milliseconds.|
|Accounting Date &<br>Period Pickers|<Calendar/>+<br><Popover/><br>(<br>react-day-picker )|Bound strictly to timezone-free civil strings<br>(<br>"2026-12-31" ), never JS<br>Dateinstants,<br>preventing WIB/WITA/WIT midnight shifts.|



Aequitas Master Technical Architecture & Engineering Specification 

Page 2 of 11 

|Accounting UI Surface|Selected Library & Primitive|Financial Engineering Rationale|
|---|---|---|
|Whole-Rupiah|Custom<br><RupiahInput/>over|Formats live Indonesian thousand dots (<br>Rp|
|Monetary Input|<InputGroup/>|12.188.000 ) while storing pure base-10 digit<br>strings (<br>"12188000" ) validated via<br>BigInt<br>—zero JS float conversion.|
|Executive Dashboards<br>& Drill-Downs|shadcnCharts (Recharts v3),<br><Sheet/> ,<br><AlertDialog/> ,<br>nuqs|<Sheet/>inspects source invoices from<br>Ledger rows without losing scroll state;<br>nuqs<br>encodes report date filters in shareable URLs<br>for external auditors.|



### 2.2 Three-Layer Bilingual Architecture ( id Statutory Books + en Executive View) 

Indonesian tax law ( UU KUP Pasal 28 ) mandates keeping statutory books in Bahasa Indonesia ( id ) and Rupiah ( IDR ), while founders and investors frequently read reports in English ( en ). Aequitas separates language concerns cleanly across three layers without maintaining two sets of books: 

1. Statutory Ledger Layer: companies.bookkeeping_locale defaults to id and accounts.name_id is mandatory unless an official Coretax foreign-language bookkeeping permit 

is recorded. DJP tax exports always emit name_id . 

2. Canonical Accounting Taxonomy: Every account maps to an immutable taxonomy_key (such as ASSET.CURR.AR_TRADE or EQ.CURRENT_EARNINGS ) with curated IAI SAK Indonesian and IFRS English names (Piutang Usaha ↔ Trade Receivables), enabling Indonesian, English, or side-by-side bilingual PDF/XLSX statements from the same ledger lines. 

3. UI & Error Localization ( next-intl ): apps/api emits machine-readable error codes with structured parameters (e.g., PERIOD_LOCKED ), which next-intl translates into the active user's UI language alongside contextual hover tooltips for Indonesian tax terms ( PKP , DPP Nilai Lain , PPh Pasal 23 ). 

## 3. ORM Evaluation & Split-Plane Persistence Strategy 

Using an ORM in a Rust + Cloudflare Workers financial system requires balancing developer ergonomics on everyday CRUD screens against strict ACID immutability on double-entry postings. 

### 3.1 Evaluation of Rust & Edge ORM Candidates (Verified Late 2026) 

|Candidate|Cloudflare Wasm / D1 &|Strengths|Financial Ledger Risks &|
|---|---|---|---|
||Postgres Support||Verdict|
|SeaORM 2.0 +|Full:|Strongly-typed columns, entity|SELECTED (Split-Plane):|
|SeaQuery 1.0 [3]|ProxyDatabaseTrait|migrations, 100% safe Rust|Use SeaORM 2.0 for|
|[4] [5]|for D1/DO on<br>wasm32+|(<br>#!|Control Plane CRUD &|
||native<br>sqlx-postgres|[forbid(unsafe_code)] ),|reads; use underlying|
||for Postgres 18.|single AST targeting both|SeaQuery 1.0ASTs for|
|||SQLite and Postgres.|atomic Ledger batch<br>commits.|



Aequitas Master Technical Architecture & Engineering Specification 

Page 3 of 11 

|Candidate|Cloudflare Wasm / D1<br>& Postgres Support|Strengths|Financial Ledger Risks &<br>Verdict|
|---|---|---|---|
|Diesel 2.2+|Weak on Wasm/D1:<br>Relies on C<br>libpq /<br>libsqlite3 ;<br>community<br>diesel-<br>d1lacks production<br>transactions.|Fast compile-time DSL on<br>native Linux servers.|Rejected for Edge Starter:<br>Blocks running<br>apps/api<br>on Cloudflare Workers + D1<br>Free Tier.|
|SQLx /<br>sqlx-d1|Split:Native SQLx<br>requires Tokio sockets;<br>sqlx-d1lacks D1<br>transactions and locks<br>SQL to SQLite.|Zero ORM overhead; raw<br>SQL clarity.|Used Under the Hood on<br>Scale-Up:Serves as<br>SeaORM's native driver if<br>migrating from D1 to<br>PostgreSQL 18.|
|TS ORMs (Drizzle /<br>Prisma)|Strong in JS Workers,<br>disconnected from Rust<br>crates/core .|Fast schema prototyping in<br>TypeScript.|Rejected:Splits domain<br>validation from DB<br>persistence and re-exposes<br>JS 53-bit<br>Numberprecision<br>hazards.|



- 3.2 Four Classic ORM Anti-Patterns in Accounting Apps (And How Aequitas Blocks Them) 

1. Accidental Active-Record Mutation: Calling ActiveModel::save() or update() on a posted journal or line emits an SQL UPDATE , violating audit immutability. Rule: Ledger entities ( journal_entries once posted, journal_lines , audit_events ) implement insert/select traits only—no update or delete helpers exist in Rust, backed by database ABORT triggers. 

2. Sequential await Calls Breaking D1 Atomicity: Standard ORM workflows await parent insert, then loop awaiting child line inserts. On Cloudflare D1, separate await calls execute as separate auto-committed transactions—leaving half-written unbalanced entries if line 4 fails! Rule: Posting compiles all statements via SeaQuery 1.0 into a single Vec<Statement> executed in one atomic d1.batch() (or Durable Object / Postgres transaction). 

3. ORM Contamination of Domain Logic: Deriving ORM macros inside crates/core couples pure math tests to database schemas. Rule: crates/core has zero SeaORM dependencies; crates/store maps pure domain structs to SeaORM models at the repository boundary. 

4. 53-Bit Proxy Truncation & N+1 Report Loops: Generic Wasm ORM proxies marshal SQLite integers via JavaScript Number , losing precision above 2<sup>53</sup> − 1. Rule: All Trial Balance, General Ledger, and Aging reports run as single set-based SeaQuery aggregations casting 64-bit sums via CAST(SUM(...) AS TEXT) for lossless Rust i64 / i128 parsing. 

## 4. Zero-Cost Cloudflare Starter Stack, Quotas, & Scale Path 

Aequitas runs at $0/month for early adopters on Cloudflare's Free Tier while respecting hard platform limits (daily quotas reset at 00:00 UTC / 07:00 WIB and fail closed rather than billing overages) [6] [7]: 

Aequitas Master Technical Architecture & Engineering Specification 

Page 4 of 11 

|Cloudflare<br>Service|Verified Free Tier<br>Quota (Dec 2026)|Platform Pitfall to<br>Guard Against|Aequitas Engineering Pattern|
|---|---|---|---|
|Workers<br>(<br>workers-<br>rs )|100,000 req/day;10<br>ms CPU/invocation|Heavy JS ORMs<br>or high-cost<br>Argon2 exceed 10<br>ms CPU (<br>Error<br>1102 ).|Rust Wasm validates journals in <1.5 ms CPU;<br>push report sums into single SQL queries.|
|D1 (SQLite<br>Edge)|10 DBs; 500 MB/DB<br>(5 GB total); 5M<br>reads/day; 100k<br>writes/day; 50<br>queries/req[7]|No interactive<br>multi-roundtrip<br>locks; JS<br>Number<br>53-bit binding cap<br>[8].|Commit via single atomic<br>db.batch()with<br>conditional<br>WHERE status='open'guards +<br>TEXTinteger casting.|
|SQLite<br>Durable<br>Objects|Included on Free Tier<br>(SQLite backend);<br>shares 5 GB / 5M<br>read / 100k write pool<br>[9]|128 MB isolate<br>RAM limit; long-<br>lived idle sockets<br>incur duration on<br>Paid plans.|Optional per-company<br>LedgerCoordinatorDOgives strictly<br>serializable single-threaded ACID writes via<br>short RPC bursts.|
|Workers KV|100k reads/day;1,000<br>writes/day; 1 GB|Eventually<br>consistent (up to<br>60s stale reads);<br>tiny write quota.|BANNEDfor sessions, locks, idempotency, or<br>balances. Read-only cache for holiday & tax-<br>rule JSON only.|
|R2 Object<br>Storage|10 GB storage; 1M<br>Class A writes/mo;<br>10M Class B<br>reads/mo; $0 egress<br>[10]|Throttled to1<br>write/sec per<br>object key(<br>HTTP<br>429on overwrite).|Write immutable content-addressed keys only:<br>{company_id}/{period}/{sha256}.xml .|



Zero-Rewrite Scale Path: Upgrading to Workers Paid ($5/month base) unlocks 30s–5m CPU limits, 10 GB per D1 database (up to 100,000 tenant databases), and Hyperdrive—allowing 

crates/store to switch SeaQuery from SqliteQueryBuilder to PostgresQueryBuilder on PostgreSQL 18 without touching a single line of crates/core . 

## 5. Mathematical Precision, Rust Numeric Types, & Division Residue 

Binary floating-point arithmetic is banned workspace-wide via #! 

[deny(clippy::float_arithmetic)] . Every monetary value uses exact integer or decimal types matched to its domain stage: 

- Posted Ledger & Sub-Ledger Balances ( Money(i64) ): Signed 64-bit whole Rupiah (max ~Rp9.22 quintillion) using checked arithmetic ( checked_add , checked_sub , checked_mul ). Serialized over HTTP JSON as strings ( "12188000" ) and handled as native BigInt in TypeScript. 

- Statutory Tax Ratios ( Ratio { num: i128, den: i128 } ): Evaluates (amount as i128) * num prior to division so intermediate products never overflow 64 bits. 

Aequitas Master Technical Architecture & Engineering Specification 

Page 5 of 11 

- Pre-Ledger Unit Prices & Quantities ( rust_decimal::Decimal ): 96-bit integer-mantissa base-10 decimal (100% pure Rust, wasm32 safe) used only when multiplying fractional invoice quantities before quantizing line totals to Money(i64) . 

### 5.1 Solving Division Residue & Foemmel's Conundrum (“The Missing Rupiah”) 

Integer addition and subtraction are closed, but division always produces remainders. Naive per-line rounding creates 1–4 Rupiah imbalances on multi-line discounts, shared cost allocations, and 12-month prepaid amortizations [11]. crates/core::money enforces three deterministic residue rules: 

1. Largest Remainder Method (Hamilton Apportionment) for Multi-Line Allocations: To split exact integer total T across n lines with positive weights w1..wn (sum W ): 

```text
q[i] = (T * w[i]) / W          // Exact integer floor share (computed in i128)
r[i] = (T * w[i]) % W          // Exact numerator remainder
rem = T - sum(q[0..n])         // Exact leftover Rupiahs (always 0 <= rem < n)
// Sort line indices by (r[i] DESC, line_no ASC) and add +1 Rupiah to the first `rem` lines.
```

This guarantees ∑ allocated[i] == T with zero leftover Rupiah and deterministic tie-breaking. 

2. Schedule Tail-Absorption Rule: When amortizing or depreciating asset cost C over N monthly periods, months 1..(N − 1) post round_half_even(C / N) and final month N posts exact C − ∑ months[1..N−1] , guaranteeing zero residual zombie balance at contract end. 

3. Document-Level VAT Consistency ( PMK 131/2024 ): Under DPP = Harga Jual × 11 / 12 and PPN = DPP × 12 / 100 , local Coretax XML export computes DPP at the invoice-line/header level matching DJP half-up rounding ( RoundingMode::HalfAwayFromZero ), while importing Coretax-issued serials validates |dpp × 12 − harga_jual × 11| < 12 and |ppn × 100 − dpp × 12| < 100 so 1-Rupiah Coretax rounding differences never block ledger posting. 

## 6. Chronological, Calendar, & Timezone Engineering ( jiff ) 

Indonesia spans three timezones—WIB ( Asia/Jakarta , UTC+7), WITA ( Asia/Makassar , UTC+8), and WIT ( Asia/Jayapura , UTC+9). Converting a local morning invoice date ( 2026-12-01 01:30 WIB ) to UTC ( 2026-11-30T18:30:00Z ) silently corrupts the VAT period (Masa Pajak) from December into November. 

- Civil Dates vs. UTC Instants: Aequitas standardizes on the Rust jiff crate [12]. Accounting dates ( document_date , entry_date , due_date ) use clockless jiff::civil::Date (stored as 10-byte YYYY-MM-DD strings with zero timezone offset). Audit timestamps ( posted_at , occurred_at ) use UTC jiff::Timestamp . Each company stores an IANA timezone (default Asia/Jakarta ) used solely to resolve “today” from a UTC instant. 

Aequitas Master Technical Architecture & Engineering Specification 

Page 6 of 11 

- Clockless wasm32 Isolation: Because calling SystemTime::now() panics on bare wasm32unknown-unknown [13], crates/core disables ambient clock features and requires today: civil::Date or now: Timestamp as explicit function arguments—making leap-year and periodclose tests 100% deterministic. 

- Anchor-Offset Month Clamping (Preventing Month-End Drift): Adding 1 month iteratively turns Jan 31 → Feb 28 → Mar 28 instead of Mar 31 . All recurring templates and amortization schedules store (start_date, anchor_day) and compute installment k directly from origin via add_months_anchored(start_date, k, anchor_day) , clamping safely on February 28/29. Pro-rata calculations require an explicit DayCount enum ( ActualActual , Actual365Fixed , or Thirty360 ). 

- Indonesian Statutory Holiday Roll-Forward ( PMK 81/2024 ): Monthly PPh payment (15th), PPh filing and e-Faktur upload (20th), and PPN payment/filing (month-end) roll forward to the next working day when falling on weekends, National Holidays, or decreed Cuti Bersama [1 4], driven by a data-driven holiday_calendar table cached in Workers KV. 

## 7. Versioning, Bitemporality, & Cryptographic Auditability 

To ensure historical financial statements and tax registers never mutate when master data changes or prior periods are reopened for audit adjustments, Aequitas enforces three historical guarantees: 

1. Bitemporal Ledger Clocks (Valid Time vs. System Sequence): Every posted entry records document_date (commercial/tax event date), entry_date (General Ledger period date), and (posted_at, ledger_seq) (monotonic commit sequence). Reopening December 2026 in mid- 

January to post an audit adjustment assigns a new ledger_seq without altering prior rows— allowing Aequitas to query both the Current Restated Books ( entry_date ≤ 2026-12-31 ) and the exact As-Reported Snapshot ( entry_date ≤ 2026-12-31 AND ledger_seq ≤ close_seq ). 

2. Master-Data Snapshots, Effective-Dated Rules, & Draft Optimistic Locking: Posting an invoice or tax document freezes party_legal_name_snapshot , party_npwp16_snapshot , party_nitku_snapshot , account_code_snapshot , and account_name_id_snapshot on the immutable record so future vendor/account edits never 

alter closed history. 

   - Tax rates, PKP status, and SAK frameworks use non-overlapping effective-dated rows ( effective_from .. effective_to ). PKP registration stores the exact SPPKP effective date and first collection masa separately under D-17. VAT settlement uses the open-item records, evidence and versioned source assignments in P-03.

   - Mutable drafts and master records carry row_version INTEGER NOT NULL DEFAULT 1 ; updates check WHERE id = ?1 AND row_version = ?2 to return 409 Conflict instead of silently overwriting concurrent edits. 

Aequitas Master Technical Architecture & Engineering Specification 

Page 7 of 11 

3. Hash-Chained Audit Log ( Vestigium ) & Signed Close Snapshots ( Sigillum ): Every state transition appends to audit_events with a per-company sequential audit_seq and cryptographic hash chain: 

event_hash = SHA-256(prev_event_hash ǁ company_id ǁ audit_seq ǁ occurred_at ǁ actor_id ǁ action ǁ canonical_after_json) 

Any unauthorized database tampering breaks every subsequent hash. Locking a month stores (through_ledger_seq, statement_sha256) and archives the rendered JSON financial pack to immutable R2 storage for 10 years. 

## 8. ACID Double-Entry Ledger Architecture & Schema Blueprint 

Aequitas separates the mutable Operational Control Plane from the strictly append-only Ledger Data Plane: 

[1. CONTROL PLANE: Mutable Drafts with row_version] Invoices | Vendor Bills | Payments | Cash Vouchers | Coretax XML Drafts | Bank CSVs │ Post Command + Deterministic Idempotency Key ▼ [2. ACID TRANSACTION GATE: Single D1 batch() / SQLite DO Tx / Postgres Serializable Tx] • Idempotency check (exact replay → 200 existing; payload hash mismatch → 409 Conflict) • Period open check (status = 'open') & Source unpaid balance check (no overpayment) • Pure Rust Core: ∑ Debit == ∑ Credit (i64), Active Leaf, Control Sub-ledger, Maker ≠ Checker │ [3. LEDGER DATA PLANE: Strict Append-Only — BEFORE UPDATE/DELETE Triggers Raise Abort] • journal_entries (status = 'posted' forever; monotonic ledger_seq; reversal_of_entry_id) • journal_lines   (single-sided i64 Rupiah + frozen account/party snapshots + FX metadata) • audit_events    (SHA-256 hash chain) + period_account_checkpoints (O(1) closed rollups) 

### 8.1 Defense Matrix Against Chronic Financial System Failures 

|Chronic Failure Mode|How Traditional Apps Corrupt<br>Books|Aequitas Ledger Guarantee|
|---|---|---|
|1. Hot-Account Lock|Updating<br>accounts.balance +=|Zero mutable balance column on|
|Contention &|xonKas/Bankserializes or deadlocks|accounts ; locks only period & source|
|Deadlocks|concurrent users.|doc; closed months write immutable<br>period_account_checkpointsfor|
|||O(1) multi-year reads.|



Aequitas Master Technical Architecture & Engineering Specification 

Page 8 of 11 

|Chronic Failure Mode|How Traditional Apps Corrupt<br>Books|Aequitas Ledger Guarantee|
|---|---|---|
|2. Retry Double-<br>Posting|Network timeout retries “Post Invoice,”<br>doubling revenue and AR while staying<br>balanced.|UNIQUE(company_id,<br>idempotency_key)+ partial unique<br>index on active unreversed<br>(company_id, source_type,<br>source_id) .|
|3. GL vs. AR/AP Aging<br>Drift|Manual journal hitsPiutang Usaha<br>directly without an invoice link.|control_subledger IN<br>('ar','ap')rejects manual journals;<br>requires<br>party_id+ operational<br>document source.|
|4. Reversal Query<br>Inversion & Orphans|Mutating status to<br>'reversed'<br>drops half the pair; reversing a paid<br>invoice leaves negative AR.|Original stays<br>status = 'posted' ;<br>linked swapped entry sets<br>reversal_of_entry_id ; blocks<br>reversing invoices with active payments.|
|5. Multi-Year Retained<br>Earnings Desync|Synthetic year-end closing entries drift<br>after prior-year audit adjustments.|Virtual fiscal-year split computesSaldo<br>Laba(<br>< fy_start ) andLaba Tahun<br>Berjalan(<br>≥fy_start ) dynamically from<br>posted lines.|
|6. Unapproved VAT &<br>Advance Ambiguity|Editing tax lines in place when Coretax<br>status changes from pending to<br>creditable.|Two-phase clearing accounts (PPN<br>Masukan Belum Dikreditkan → PPN<br>Masukan) via explicit reviewed transfer<br>entries.|



Aequitas Master Technical Architecture & Engineering Specification 

Page 9 of 11 

### 8.2 Core Append-Only Ledger DDL (SQLite STRICT / PostgreSQL Portable) 

```sql
CREATE TABLE journal_entries (
     id                      TEXT PRIMARY KEY,          -- UUIDv7
     company_id              TEXT NOT NULL,
     ledger_seq              INTEGER NOT NULL,          -- Monotonic per-company commit sequence
     document_date           TEXT NOT NULL,             -- Civil Date YYYY-MM-DD
     entry_date              TEXT NOT NULL,             -- Civil Date YYYY-MM-DD (GL period date)
     period_year             INTEGER NOT NULL,
     period_month            INTEGER NOT NULL CHECK (period_month BETWEEN 1 AND 12),
     status                  TEXT NOT NULL CHECK (status IN ('draft','posted','discarded')),
     row_version             INTEGER NOT NULL DEFAULT 1,-- Optimistic lock while status = 'draft'
     source_type             TEXT NOT NULL,
     source_id               TEXT,
     idempotency_key         TEXT NOT NULL,
     payload_sha256          TEXT NOT NULL,
     reversal_of_entry_id    TEXT REFERENCES journal_entries(id),
     memo                    TEXT NOT NULL,
     drafted_by              TEXT,
     posted_by               TEXT,
     posted_at               TEXT,                      -- RFC 3339 UTC Instant (bitemporal axis)
     UNIQUE (company_id, ledger_seq),
     UNIQUE (company_id, idempotency_key)
) STRICT;

CREATE UNIQUE INDEX idx_unique_reversal
    ON journal_entries (reversal_of_entry_id)
    WHERE status = 'posted' AND reversal_of_entry_id IS NOT NULL;

CREATE TABLE journal_lines (
    id                       TEXT PRIMARY KEY,
    company_id               TEXT NOT NULL,
    journal_entry_id         TEXT NOT NULL REFERENCES journal_entries(id),
    line_no                  INTEGER NOT NULL,
    account_id               TEXT NOT NULL,
    account_code_snapshot TEXT NOT NULL,                -- Frozen at post time
    account_name_snapshot TEXT NOT NULL,                -- Frozen statutory Indonesian name
    party_id                 TEXT,
    tax_document_id          TEXT,
    debit_idr                INTEGER NOT NULL DEFAULT 0 CHECK (debit_idr >= 0),
    credit_idr               INTEGER NOT NULL DEFAULT 0 CHECK (credit_idr >= 0),
    tx_currency              TEXT NOT NULL DEFAULT 'IDR',
    debit_tx                 INTEGER NOT NULL DEFAULT 0 CHECK (debit_tx >= 0),
    credit_tx                INTEGER NOT NULL DEFAULT 0 CHECK (credit_tx >= 0),
    fx_rate_num              INTEGER NOT NULL DEFAULT 1 CHECK (fx_rate_num > 0),
    fx_rate_den              INTEGER NOT NULL DEFAULT 1 CHECK (fx_rate_den > 0),
    memo                     TEXT,
```
> Note: the source PDF ends the journal_lines definition here; the remaining columns and constraints are missing from the original.

Aequitas Master Technical Architecture & Engineering Specification 

Page 10 of 11 

## 9. Verified Technical References 

1. Turborepo Documentation — Rust Cargo Workspace Graph, Task Hashing, & Input Rules (2026): <u>https://turborepo.dev/docs/guides/tools/rust</u> 

2. Turborepo Documentation — shadcn/ui Monorepo Initialization & Shared UI Package Setup: htt <u>ps://turborepo.dev/docs/guides/tools/shadcn-ui</u> 

3. SeaQL — Announcing SeaORM 2.0 Stable (Strongly-Typed Columns, Entity Workflow, & SeaQuery 1.0, July 2026): https://www.sea-ql.org/blog/2026-07-27-sea-orm-2.0/ 

4. SeaORM Official Cloudflare Workers + D1 ProxyDatabaseTrait Integration Pattern: https://gith <u>ub.com/seaql/sea-orm/blob/master/examples/proxy_cloudflare_worker_example/README.md</u> 

5. SeaQuery 1.0 — Safe Rust Multi-Backend SQL AST Builder for SQLite & PostgreSQL (Aug 2026): <u>https://github.com/seaql/sea-query</u> 

6. Cloudflare Workers Platform Pricing & Free Plan Quotas (Nov 2026): https://developers.cloudflar <u>e.com/workers/platform/pricing/</u> 

7. Cloudflare D1 Platform Limits & Throughput Quotas (Dec 2026): https://developers.cloudflare.co <u>m/d1/platform/limits/</u> 

8. Cloudflare D1 Worker Binding API — Atomic batch() Execution & 53-Bit MAX_SAFE_INTEGER Limit (Dec 2026): https://developers.cloudflare.com/d1/worker-api/ 

9. Cloudflare Durable Objects SQLite Backend Limits & Free Tier Availability (Nov 2026): https://de <u>velopers.cloudflare.com/durable-objects/platform/limits/</u> 

10. Cloudflare R2 Quotas & Per-Key Write Rate Limits (Dec 2026): https://developers.cloudflare.co <u>m/r2/platform/limits/</u> 

11. Foemmel's Conundrum & Largest-Remainder (Hamilton) Monetary Allocation Pattern: https://st <u>ackoverflow.com/questions/35931885/algorithms-to-deal-with-apportionment-problems</u> 

12. jiff Rust Date/Time Library (Civil Dates, Timestamps, & Checked Calendar Arithmetic): http <u>s://docs.rs/jiff</u> 

13. jiff WebAssembly Platform Guide ( wasm32-unknown-unknown Clock & Timezone Isolation): htt <u>ps://docs.rs/jiff/latest/jiff/_documentation/platform/index.html</u> 

14. DJP Coretaxpedia — Tax Payment & Filing Holiday Shift Rules under PMK 81/2024 : https://paja <u>k.go.id/id/coretaxpedia/jatuh-tempo-jatuh-pada-hari-libur</u> 

Aequitas Master Technical Architecture & Engineering Specification 

Page 11 of 11 

