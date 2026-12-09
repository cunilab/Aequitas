---
title: Configurable tax rules and dated settings
description: Rule families, effective dates, release approval, company exceptions and implementation checks.
---

Where this page names an Admin role or step-up MFA, the [access architecture](/dev-docs/development/auth-architecture) (2026-12-09) wins: the customer role is manager, and MFA is deferred.

[D-35–D-40](/dev-docs/development/decision-register) establish the operator library as the default, a company emergency path for uncovered official changes, an effective date and history for each dynamic value, and in-app notices. Every rule family has a prototype detail under `/admin/tax-rules/[id]`, with **Mulai berlaku**, **Riwayat versi**, source, capability and a [phase label](/dev-docs/development/phase-matrix). The company reads **Aturan yang berlaku** at `/settings/tax`.

## Statutory inventory

**Confirmed** identifies a sourced treatment in the design review. **Likely** identifies details that still require evidence. Enabling calculation also requires a supported method, validated scope and passing fixtures.

| Rule family | Source and confidence | Date basis and treatment |
| --- | --- | --- |
| Ordinary VAT and DPP | **Confirmed.** [UU PPN Art. 7](https://www.pajak.go.id/sites/default/files/2021-12/SDSN%20UU%20PPN%20Indo-%20dengan%20tanda%20perubahan_UU%20HPP.pdf), [PMK 131/2024 Arts. 2–5](https://pajak.go.id/id/peraturan/ob1jjz41VB-131-tahun-2024). | Tax point, including an applicable advance. From January 2025, ordinary non-luxury supplies use 12% × (11/12 × consideration) before rounding. Store both fractions. Qualifying exports use a separate 0% regime. Luxury goods need their own treatment and transition. |
| Special DPP and specific-amount VAT | **Confirmed.** [PMK 11/2025 and amendments](https://jdih.kemenkeu.go.id/dok/pmk-11-tahun-2025/overview). | Tax point and evidenced object. Example for a free ordinary good uses 11/12 × (selling price − gross profit). Other objects have separate bases and methods. |
| DPP and VAT rounding | **Confirmed** whole-rupiah half-up direction. **Likely** stage for multi-line, discounts and negative corrections pending official fixtures. [PER-11/PJ/2025 Art. 129](https://pajak.go.id/id/peraturan/v10R4cRjbl). | Pin the calculation and export conventions to the document. D-08/P-03 governs staged rounding for supported positive single-line sales and the provisional and export gates. |
| PKP status and threshold review | **Confirmed.** [PMK 164/2023 Arts. 17–21](https://www.peraturan.go.id/files/permenkeu-no-164-tahun-2023.pdf), [UU PPN Art. 9](https://www.pajak.go.id/sites/default/files/2021-12/SDSN%20UU%20PPN%20Indo-%20dengan%20tanda%20perubahan_UU%20HPP.pdf). | Turnover over Rp4.8bn generally triggers review of taxable supplies during the fiscal year. Voluntary registration and exceptions exist. Keep the SPPKP effective date and first collection masa distinct under D-17. Where Art. 9(9a) applies, deemed pre-registration credit uses 80% of output VAT that should have been collected. |
| Input VAT credit window | **Confirmed.** UU PPN Art. 9(9) and [DJP Coretax clarification](https://pajak.go.id/id/siaran-pers/pengkreditan-pajak-masukan-pasca-implementasi-coretax). | Faktur month plus the next three tax periods, subject to eligibility, evidence and prior expense or capitalisation treatment. |
| Faktur register, approval and deemed-unmade deadlines | **Confirmed.** [PER-11/PJ/2025 Arts. 44, 58–60](https://pajak.go.id/id/peraturan/v10R4cRjbl), [PER-12/PJ/2026](https://pajak.go.id/en/regulations/yNdK4DJlB8-per-12-pj-2026). | Keep tax point, issue, upload, approval and filing evidence separate. Ordinary approval is due on the 20th of the month after creation. More than three months after the required creation date is deemed unmade. D-24 preserves original tax-point liability. |
| Late-faktur fine | **Confirmed.** [KUP Art. 14](https://www.pajak.go.id/sites/default/files/2023-05/SDSN%202023%207.1_0.pdf). | Violation and assessment, generally 1% of DPP. Record the assessment separately. |
| PPh 23 | **Confirmed.** [UU PPh Art. 23](https://www.pajak.go.id/id/undang-undang-nomor-36-tahun-2008), [DJP rates](https://www.pajak.go.id/id/pph-pasal-23). | Paid, made available or due as applicable. 15% of qualifying gross dividends, interest, royalties and awards, or 2% for qualifying listed services and non-land/building rental. Rates double where the no-NPWP rule applies. Verify NPWP or applicable NIK status. Review unknown identity. |
| PPh 4(2) | **Confirmed** general treatments. [PP 34/2017](https://pajak.go.id/id/peraturan/09lJ2gzlqL-34-tahun-2017), [PP 34/2016](https://pajak.go.id/id/peraturan/A03RPvEdO9-34-tahun-2016), [PP 9/2022](https://jdih.kemenkeu.go.id/dok/pp-9-tahun-2022/files), [DJP final-tax objects](https://stats.pajak.go.id/id/pph-pasal-4-ayat-2). | Use the object-specific payment, accrual or transfer event. Land/building rental generally uses 10% of gross rent including related charges. Transfers, construction, deposits, bonds, listed shares and lottery prizes have distinct treatments. Validate object, certificate and exemptions before automation. |
| PPh 21 TER | **Confirmed.** [PP 58/2023](https://stats.pajak.go.id/sites/default/files/lampiran/Lampiran%20PP58TAHUN2023.pdf), [PMK 168/2023](https://pajak.go.id/id/peraturan/wj1rkowdL2-168-tahun-2023). | Payroll period and final-period event, including departure. Monthly A/B/C depends on PTKP status and gross income. Daily TER uses dated bands and changes method above the supported band. The final period reconciles annual Article 17 tax less previous withholding. Version PTKP, deductions and brackets separately. |
| Final UMKM | **Confirmed.** [PP 55/2022 as amended by PP 20/2026 Arts. I–II](https://jdih.kemenkeu.go.id/api/download/d057ff82-50e7-4127-b66b-f704a36f071d/2026pp020.pdf). | Monthly turnover within dated tax-year eligibility. 0.5% for eligible turnover, with Rp4.8bn ceiling and Rp500m relief for eligible individuals. Apply 22 April 2026 changes by entity, cohort, aggregate turnover, exclusions, prior regime, remaining term and evidence. Some qualifying older entities retain unexpired periods. |
| KUP interest | **Confirmed.** [KMK 57/MK/EF.2/2026](https://pajak.go.id/id/peraturan/o0lEWpO1DZ-57-mk-ef-2-2026) is the December 2026 example. | Use the decree covering the statutory interest start where prescribed. Record article, purpose, duration, part-month and cap. Monthly publication does not imply summing successive monthly rates. |
| Filing penalties | **Confirmed.** [KUP Art. 7](https://www.pajak.go.id/sites/default/files/2023-05/SDSN%202023%207.1_0.pdf). | Filing obligation and assessment. Standard examples are Rp500k monthly VAT, Rp100k other monthly returns, Rp1m annual corporate and Rp100k annual individual, subject to exceptions. |
| Deposit and filing calendar | **Confirmed.** [PMK 81/2024](https://pajak.go.id/id/peraturan/b3vJPtqPJ3), [PMK 1/2026](https://jdih.kemenkeu.go.id/dok/pmk-1-tahun-2026/summary), KUP Art. 3. | Liability or fiscal period end. Ordinary monthly PPh 21/23/4(2) deposit by the following 15th and filing by the 20th. Ordinary PKP VAT paid before filing, with both due by the next month-end. Annual returns generally three months after year-end for individuals and four for companies. Store evidence of dated exceptions and extensions. |
| Holiday calendar | **Confirmed.** [2026 SKB 1497/2025, 2/2025, 5/2025](https://www.setneg.go.id/baca/index/inilah_skb_3_menteri_libur_nasional_dan_cuti_bersama_2026), [DJP deadline guidance](https://pajak.go.id/id/coretaxpedia/jatuh-tempo-jatuh-pada-hari-libur). | Use the year of the actual deadline, including January after a December period. Distinguish weekends, national holidays and joint leave. Apply next working day only where the obligation allows it. |
| DJP transaction codes, tax object codes, facility legends and units | **Confirmed** published reference forms and code validation. **Likely** exact workbook coverage until all four imports are reconciled. [DJP templates and converters](https://www.pajak.go.id/id/reformdjp/coretax/template-xml-dan-converter-excel-ke-xml), PER-11/PJ/2025. | Economic treatment uses the transaction date. File format follows submission or replacement requirements. Preserve literal codes, leading zeros and retired rows. Require evidenced entitlement for facility treatment. |
| SAK EMKM and SAK EP | **Confirmed** effective editions and EMKM scope. **Likely** detailed EP mapping pending final licensed chapters. [IAI EMKM scope](https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page13.html), [IAI EP effective edition](https://web.iaiglobal.or.id/SAK-EP-Efektif/SAK%20Entitas%20Privat%20Efektif%20Per%201%20Januari%202025). | Financial reporting period and evidenced eligibility and adoption at close. Eligible EMKM uses accrual and three statements including notes. EP is gated by D-09. |
| Books and retention | **Confirmed.** [KUP Art. 28](https://www.pajak.go.id/sites/default/files/2023-05/SDSN%202023%207.1_0.pdf). | Fiscal year, generally Indonesian/rupiah books and ten-year retention of qualifying records in Indonesia. Keep holds and D-31 counsel gates for custody and disposition. |

## Ownership and commercial inventory

| Actor | Authority |
| --- | --- |
| Platform operator | Draft, validate, publish and supersede global releases and dated subscription contracts. Review submitted regulation references. Tenant access still requires a D-28 grant and carries its restrictions. |
| Optional qualified operator reviewer | Review the exact library candidate, evidence and synthetic fixtures. |
| Designated business owner and company Admin | Record dated company facts and defaults. Draft, submit or withdraw their own pending company version. The owner can approve or return another author's version, read the company's contract and request amendments. |
| Closer | Approve or return another author's company version and reconcile posted periods. Drafting requires an Admin grant. |
| Preparer, Reviewer and Auditor | Use their existing transaction and evidence permissions. Reviewers recheck affected drafts. Auditors read evidence and history permitted by their role. |

Company and contract rows use dated evidence or agreements as their sources. Each change adds a revision.

| Setting | Source and selection date |
| --- | --- |
| Legal form, PKP, facility or special ruling, UMKM eligibility, fiscal year and reporting framework | Company records, official letters, declarations, scope and expiry. Resolve by the applicable legal event or reporting period. |
| Counterparty tax identity, withholding object, certificates, item units and tax treatment | Party or contract evidence and the applicable DJP reference release. Check certificate validity at the governing event. |
| Bank fees | Dated bank schedule by payment date. The statement and fee bearer are transaction evidence. |
| Payment terms, prices, discounts and reminders | Company or party agreement by invoice or contract date. Pin the applied terms and due date at issue. |
| Numbering, templates, accounts and mappings | Approved company settings. Select numbering at allocation, preview collisions and allocate atomically under P-01. Preserve existing identifiers. Coretax assigns official tax document identifiers. |
| Seats, prices, cycle, discount and grace | Contract or agreed amendment by renewal or amendment date. Pin contract terms on billing. Count active named memberships under D-34 and preserve D-27 entitlement checks. |
| Approval, period and support policies | Dated workflow decisions under D-18 and D-25–D-34. Existing permissions, security limits and tenant isolation remain enforced. |

## Calculator model and date bases

Use a small catalogue of versioned Rust methods for rational base × rate, bracket lookup, eligibility by cohort and year, calendar deadlines and specified rounding sequences. Validate positive denominators, field ranges, disjoint dimensions and complete bracket boundaries. Use checked wide intermediates and whole IDR outputs. Accept typed fields and reference data only. A new method needs its own implementation and fixtures. Until supported, route it to documented manual handling under P-03 where applicable.

Store inclusive start, exclusive end, date basis, scope, source, author, publication or recording time and predecessor. Resolve the release known at the time, then one applicable version for the evidenced scope and event date. Use Indonesian civil dates for legal boundaries and UTC instants for audit. Capture the tax point, advance, faktur creation, withholding trigger, payment, approval, filing and close independently. A replacement can retain the original economic treatment and use the newer submission format. Ambiguity or missing evidence goes to review.

Re-resolve drafts after a fact, date or rule changes and again at posting. Show the old and new results and send materially affected approvals back to review. Pin factual inputs, source, Indonesian labels, applied versions and results at issue, posting, billing or close. Backdated changes add comparisons against original snapshots. The Closer uses linked corrections, reversals or amendments under existing period controls.

## Operator publication

1. At **Pustaka aturan pajak** (`/admin/tax-rules`), select the family and choose **Buat versi**. Attach official evidence and enter typed values, supported method, scope, trigger and legal dates. Seal the candidate revision and bind its fixtures and review to its hash.
2. Run **Uji contoh** with independently sourced expectations, including a date boundary. Block failed cases, overlap, unexpected gaps and unresolved interpretation. **Bandingkan dampak** summarizes affected companies, drafts, periods, amount changes and unknowns. Detailed differences stay inside the company. Qualify forecasts with their draft or scheduled baseline and exclusions.
3. **Ajukan tinjauan** lets a qualified independent reviewer sign the exact sealed candidate. For solo publication, start the 24-hour cooling period at the last revision. Revisions invalidate checks or review bound to the previous candidate and restart cooling. Use step-up MFA and confirm the effective dates and expected predecessor before **Terbitkan**.
4. If a statutory deadline falls before cooling ends, use expedited publication with the deadline, reason and a next-working-day recheck recorded. Mandatory evidence, fixtures, impact preview and step-up still apply. Hold affected automation if validation or interpretation is unresolved and surface the Coretax/manual handling path.
5. Publish the release, audit and durable notification event atomically. Deliver **Aturan pajak berubah** in-app only, with date, source, affected records and the **Lihat perubahan** and **Tinjau draf** actions. Deduplicate deliveries and catch late-discovered impact. Use a superseding release and impact review for a wrong rule. See [Platform administration](/dev-docs/development/platform-administration#publish-a-rule-version).

## Company emergency version and reconciliation

Use `/settings/tax/local-rules` (**Aturan khusus perusahaan**) for a newly evidenced regulation that changes a supported parameter where official coverage has yet to reach that instrument, scope and date. An older open-ended rate leaves this gap open. Keep local coverage within the company and uncovered interval. Recheck at activation and posting. Send disputes about existing coverage to the operator. Record company-specific rulings as evidenced entitlements.

1. The owner or Admin drafts with reason, instrument, article, official URL or archived copy, scope, effective date, typed fields and boundary fixtures. Require a worked old/new preview showing affected drafts and posted periods. **Draf** becomes **Menunggu persetujuan** on submission.
2. A distinct active owner or Closer chooses **Kembalikan untuk diperbaiki** or uses step-up MFA for **Setujui versi**, which signs the exact revision. Authors may **Tarik pengajuan**. Changing a submitted version invalidates the review. When no distinct eligible approver exists, only the designated owner may use **Sahkan sendiri sebagai pemilik** after the same checks and a recorded explanation. Audit the exception and notify the owner in-app. Document approval stays subject to its own permission.
3. An approved version is **Terjadwal** until the legal date and **Berlaku** once effective. For an elapsed date it takes effect immediately. Show **Menggunakan aturan khusus perusahaan** with version and source in the document and its calculation history. Audit all transitions.
4. A covering official release supersedes the overlapping scope and dates automatically, including scheduled overlap. Mark **Digantikan oleh aturan resmi**, recheck drafts and keep the badge on original snapshots. Under `/settings/tax/reconciliation` list posted differences as **Perlu rekonsiliasi**. The Closer uses **Selesaikan rekonsiliasi** to record the disposition, evidence and linked correction. A dispute cannot extend local precedence.

## D1 implementation sketch

Use D1 STRICT tables and plain SQL with P-01/P-02/P-03 batch and tenant guards.

| Records | Keys and invariants |
| --- | --- |
| `rule_family`, `rule_version` | Stable family code, immutable revision and typed parameters, calculator ID/version, date basis, source hash and reference version. Archive original source content by hash. |
| `rule_release`, `release_interval`, `release_event`, `library_head` | Immutable sealed release with parent, content hash, author and hash-bound test or reviewer attestations. Store each changed family's full timeline with nonoverlapping disjoint scope buckets. Allow a new release to split an interval and reuse unchanged versions. Guard published predecessor and expected head against concurrent forks. |
| `reference_row`, `holiday_day`, `rule_case` | Versioned form/namespace and literal code keys, calendar coverage year plus date and day type, and fixtures with inputs, expected and observed results, provenance and engine build. |
| Company facts, local rules and subscription revisions | Dated typed append-only revisions with reason, source, predecessor and composite company keys. Preserve approval/revision, local gap and entitlement checks, restricted platform terms and D-30 audit mirrors. |
| `calculation`, `calculation_rule`, journal and document links | Immutable company-scoped source and fact snapshots with legal dates and a pinned version per calculation role. Use company-scoped links for posted lines and tax documents. Save external figures and variances separately. |
| Audit, impact and outbox | Share action IDs for customer-safe audit mirrors. Deduplicate impacts by release, company, affected revision and action. Deduplicate deliveries and enforce tenant access for detail. |

Use one primary D1 batch at release to guard the expected head, sealed hash, tests and the applicable reviewer, cooling or expedited path. At posting, guard expected source and fact revisions, current resolved dependencies, local coverage, membership, subscription, period, approval, uniqueness and journal balance in the same batch. Reload on conflict and route material differences to review. Abort updates and deletes of immutable history and inserts into sealed sets.

## Caching

Cache immutable payloads in Workers by release, version, hash and calculator version. UI reads may briefly cache the head. Check the authoritative primary head on posting, approval and export. Prewarm on publication. Keep company and library checks in one transactional database initially. Sharding needs an acknowledged release fence per shard before moving those guards across databases.

## Golden cases

- P-03 positive single line at Rp10m yields DPP Rp9,166,667 and VAT Rp1,100,000. Rp12m yields Rp11m and Rp1.32m. Keep multi-line, negative and discounted exports gated pending fixtures.
- December supply with January approval accrues once. An otherwise eligible December input invoice can be claimed in March and fails the window in April. Test each effective date at ±1 day, bracket and threshold at ±Rp1, unknown NPWP, old versus new CV, certificate expiry and missing future KMK.
- Test a December obligation with a January deadline, a weekend and joint-leave combination, and a deadline with no permitted roll. Check retired codes in historical exports and leading zeros on import.
- Reproduce the original and comparison for a backdated publication into a closed period. Test stale approval, concurrent post and publish, local gap with an older open-ended rate, a covered instrument, tenant isolation, partial official supersession and reconciliation.
- Test solo cooling reset, expedited deadline and recheck, version-bound review and in-app deduplication. Cover a renewal, historical invoice and collision-free numbering. Run shared regressions on every release.

## Regulation monitoring runbook

1. Assign an operator to check JDIH Kemenkeu and DJP PER/KMK on working days, the monthly KUP rates before rollover, and the annual SKB calendar and amendments. Follow changes to Coretax forms and IAI standards. Check commencement, transition, affected objects and exemptions.
2. Save issuer, instrument, article, URL, retrieved copy and hash, issue and legal dates, scope and Indonesian change note. A feed can open a candidate for verification.
3. For **Impor referensi DJP** (`/admin/tax-rules/imports`), validate official file, allowed columns, size, distinct rows, form/revision, cross-table references and a known-good export. Parse as data and reject unknown layouts. Diff additions, changes and retirements before publication. At **Kalender pajak** (`/admin/tax-rules/calendar`), validate the decree, covered years, day types and cross-year fixtures.
4. Follow the publication steps. For an urgent or incorrect rule, assign an incident owner, preserve original snapshots, communicate affected manual steps through the app and track the correcting release and follow-up review.
