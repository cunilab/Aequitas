---
title: "Accounting & Tax Research"
description: "Plain-language research on Indonesian VAT, withholding, SAK and record keeping for Aequitas, with sources and confidence levels."
---

# Accounting & Tax Research (for the Aequitas owner)

Research date: **4 December 2026**. Scope: ordinary Indonesian domestic business transactions. This is a product-design review, not approval to file a particular taxpayer's return.

**Confidence:** Confirmed = read in a primary source; Likely = partial evidence or an interpretation needing confirmation; Unverified = no adequate authoritative evidence found. A confirmed rule does not mean every customer qualifies for it. References below use regulation articles; accounting standards use paragraphs.

## Read this first

- Keep separate dates for the business transaction, tax becoming due, the date printed on the tax document, upload/approval, and the return containing it. One timestamp cannot represent them all. See A, B and D.
- A sale can exist before its tax document. Delaying the document must not hide the sale or an existing tax liability. See D.
- VAT collected from customers is generally money owed to the government, not revenue. Purchase VAT is not automatically recoverable. See C and D.
- The ordinary VAT formula is **12% × 11/12 × the selling price**. Do not reduce revenue to the smaller tax base. See A.
- A successful XML import is not proof of an issued tax invoice, a filed return, or payment to the government. See B.
- Some existing PT/CV/firma taxpayers retain transitional access to the 0.5% final-tax regime. A blanket exclusion is wrong. See E.
- EMKM is a simpler reporting framework, not an option every company may choose. EP needs more than two extra report screens. See F.
- D1 is an approved engineering choice, but Indonesian retention and hosting compliance remain open. “No tax API” does not mean “no processors” or “air-gapped.” See G and H.

## Glossary

| Term | Plain meaning | Example |
|---|---|---|
| PKP | A business formally registered to collect VAT. | Store its registration and effective period. |
| DPP | The amount used as the tax calculation base. | Ordinary Rp12 million sale: DPP Rp11 million. |
| PPN | Indonesian value-added tax, or VAT. | That sale has Rp1.32 million VAT. |
| Faktur pajak | The statutory VAT document. A commercial invoice is a different document. | Coretax approves a seller's e-Faktur. |
| PPN Keluaran | Output VAT on sales. | VAT the seller owes for a taxable sale. |
| PPN Masukan | Input VAT on purchases. | Supplier VAT that may offset output VAT. |
| SPT Masa | A tax return for a tax period, usually a month. | SPT Masa PPN reports monthly VAT. |
| Bukti potong | Evidence that another party withheld income tax. | Customer pays less cash and supplies a tax slip. |
| Accrual | Recognizing income or expense when earned/incurred, even before cash moves. | December work creates December revenue. |
| SAK EMKM | A simplified Indonesian accounting framework for eligible small entities. | Financial position, profit/loss and notes. |
| SAK EP | The Indonesian private-entity accounting framework. | Includes cash-flow and equity reporting. |
| Double entry | Every entry has equal total debits and credits. | Debit customer receivable; credit revenue. |
| Debit / credit | The left and right sides of an entry; neither means “good” or “bad.” | Debit increases a receivable; credit increases revenue. |
| Period close | A control that stops routine changes to a completed reporting period. | December is locked after review. |
| Reversal | A new opposite entry that cancels an earlier entry's accounting effect. | The original remains visible in the audit trail. |

Examples are illustrative. The rules and limits follow.

## Findings A..I

### A. VAT basics

**Answer**

A taxable-goods/services business exceeding **Rp4.8 billion annual gross turnover** generally must register as PKP. Smaller businesses can opt in. The threshold is not the same test as eligibility for 0.5% income tax. PMK 164/2023 requires reporting the business by the end of the financial year in which the limit is exceeded; ordinary mandatory VAT obligations start in the next financial year's first tax period. Early election and voluntary registration use the applicable notified masa. Late or official registration requires review of earlier supplies and affected returns. D-17 records the SPPKP effective date and first collection masa separately.

**Source + confidence:** Confirmed — PMK 68/2010 Art. 1 as amended by PMK 197/2013, as explained by [DJP's PKP announcement][s1]; PMK 164/2023 Arts. 17–21, [official text][s2]. Specialist industries need separate checks.

Ordinary non-luxury supplies use 12% of an 11/12 base from 1 January 2025. Luxury and separately regulated bases are different. The Rp10 million example produces Rp1.1 million VAT before considering document rounding. The commercial price remains Rp10 million.

**Source + confidence:** Confirmed — PMK 131/2024 Arts. 2–6, [DJP text][s3]. Its Art. 4 excludes separately regulated bases; PMK 11/2025 Art. 2 explicitly distinguishes them, [DJP text][s4]. The [official amendment history][s33] identifies PMK 53/2025 as a later amendment to PMK 11; no replacement of the ordinary formula was identified in this review.

For goods, delivery can mean handover to the customer/carrier or the relevant recognition/invoicing event; immovable property has its own rule. For services, recognition of the fee as receivable/revenue or commercial invoicing matters; a contract date is a fallback if that event is unknown. Advance payment can bring VAT forward.

**Source + confidence:** Confirmed — PP 44/2022 Art. 23(1)–(5), [official text][s5].

Faktur timing generally follows supply, earlier payment, or stage payment. An eligible monthly combined faktur is a special case. Late creation can attract a separate **1% DPP fine**. Article 59 treats a faktur made more than three months after it was required as unmade. The buyer cannot credit that VAT.

**Source + confidence:** Confirmed — UU PPN Art. 13(1a), UU KUP Art. 14(1)(d), (4), [DJP consolidated laws][s6]; PP 44/2022 Art. 26 and PER-11/PJ/2025 Arts. 31–32, 58–59, [invoice rules][s7]. These are not general grace periods.

**Impact on specs:** `prd.md:309–313`: keep dated PKP evidence, but add turnover monitoring and late-registration handling. `blocker-proposals.md:181–183`: document delay must not defer the underlying output-VAT obligation.

### B. Coretax e-Faktur lifecycle

**Answer**

| Step | Meaning and actor |
|---|---|
| Draft | Seller/preparer creates data; no official faktur yet. |
| Import | Operator imports XML into Coretax. |
| Submit / sign | Authorized signer submits the imported records. |
| Approval | DJP accepts the e-Faktur and assigns its serial. |
| Rejection | Submission failed; correct and retry. |
| Cancellation | Seller cancels for a supported reason, including wrong buyer identity. |
| Replacement | Seller corrects an existing invoice; the original reporting period remains relevant. |

**Source + confidence:** Confirmed — PER-11/PJ/2025 Arts. 43–44, 48–50, [text][s7]; [DJP import/signing guide][s8]. Draft/import are operational stages, not statutory permission to defer tax.

Upload **and approval** are due by the 20th of the following month. Replacement/cancellation is available while the relevant return can still be filed/amended; affected seller and buyer returns need correction. There is no universal “30 days to cancel” rule here.

**Source + confidence:** Confirmed — PER-11/PJ/2025 Arts. 44, 50, [text][s7]; [Coretaxpedia][s9]. PER-12/PJ/2026, effective **1 October 2026**, changes return corrections and withholding administration; it does not replace these invoice articles. [Amendment, Arts. I–II][s10].

**Impact on specs / P-03 mismatches**

- `blocker-proposals.md:172`: “issued → approved” is ambiguous. Name DJP acceptance separately from internal review and the buyer's input-credit decision.
- `:173–174`: distinguish retrying a rejected submission from statutory replacement of an accepted faktur. Immutable local snapshots are a sound audit design; they are not Coretax's legal document categories.
- `:173`: one commercial source per tax document is a product restriction. Combined faktur, advances and staged invoices may require a different mapping or an explicit unsupported-case message.
- `:185`: invoice cancellation is not proof that a real sale disappeared. Conversely, an actually cancelled transaction may need a commercial adjustment. Do not apply one automatic “return VAT to holding” rule to both.
- `:175,183,187`: a locked ledger needs a visible tax exception and correction workflow. A Closer cannot change the statutory tax period by selecting an easier accounting date.
- Keep D-03 pending until exact externally observed statuses, correction links and buyer-side actions have signed-off examples.

### C. Input VAT and “held input VAT”

**Answer**

A normal input credit needs an eligible taxable business purchase and a valid document identifying the correct buyer. DJP acceptance is necessary for an ordinary e-Faktur, but does not establish business purpose or legal creditability.

Normally credit in the invoice month, or one of the **next three tax periods**, if statutory conditions are met and VAT has not already been expensed/capitalized. A December invoice can ordinarily be credited in December, January, February or March. Receipt/upload date does not restart that window.

**Source + confidence:** Confirmed — UU PPN Art. 9(2), (2b), (9), [DJP clarification of 20 February 2025][s11] and [consolidated VAT law][s12].

Non-creditable examples include purchases unrelated to business, defective required invoice details, and VAT attributable to exempt supplies. Mixed taxable/exempt activity needs allocation. Do not copy old blanket exclusions: Art. 9(8)(c), historically concerning sedan/station-wagon vehicles, is deleted in the text reviewed.

Excess eligible input VAT normally carries forward. Refund can generally be requested at year-end; qualifying categories have period-by-period routes. Refund is an application, not automatic cash.

**Source + confidence:** Confirmed — UU PPN Arts. 9(4), (4a), (4b), (5)–(6), (8), and 16B(3), [consolidated VAT law][s12]. Pre-registration and assessed VAT have special rules, not a blanket ban.

**Impact on specs:** `prd.md:355–365`, `blocker-proposals.md:182`: holding is a useful **temporary review queue**. Store invoice period, last ordinary credit period, reason, evidence, claimed period and reviewer. Separate “pending” from “known non-creditable”; resolve the latter to the appropriate cost/asset treatment instead of carrying an indefinite recoverable-tax asset. That classification is an accounting judgment needing approval.

### D. Accrual accounting versus tax timing

**Answer**

Under EMKM, revenue generally arises when the business has the right to payment and has supplied goods/services. VAT collected for the government is excluded from revenue. Advance cash before performance is generally a liability.

**Source + confidence:** Confirmed — SAK EMKM paras. 14.2–14.4, [IAI text][s13]. Its exceptions mean “always recognize on cash receipt” and “always wait for faktur” are both unsuitable rules.

For EP, goods recognition considers transfer of significant risks/rewards and other recognition conditions. Measurable service work is recognized by completion stage. Waiting until all work finishes can therefore also be wrong.

**Source + confidence:** Likely for detailed final wording — SAK EP paras. 23.10, 23.14–23.16 in [IAI's exposure draft][s14]. The final effective standard's chapter list was checked, but the final paid chapter text was not available. Do not label the draft as the final standard.

**Worked example: Rp10 million service completed on 20 December; faktur handled on 5 January**

Assume an ordinary taxable service, a PKP seller, earned/collectible compensation on 20 December, and no earlier advance.

| Date | Accounting event |
|---|---|
| 20 December | Debit receivable Rp11,100,000; credit revenue Rp10,000,000; credit output-VAT liability Rp1,100,000. |
| 5 January | Record the external document evidence; do not recognize the revenue or VAT a second time. |

This is a recommended accounting treatment derived from the recognition rules above and PP 44/2022 Art. 23(5), [source][s5]. **Confidence: Likely** for the precise journal pending the company's accountant's approval.

**Which VAT return? Distinguish two cases.**

1. **Faktur dated 20 December, uploaded/approved 5 January:** the invoice belongs to the **December** return. The January upload alone does not make it late.
2. **Faktur actually dated 5 January:** the underlying tax point remains December, but PER-11 Art. 60(1) assigns invoice reporting to its stated creation month. This is a **late-dated invoice**, not an ordinary January sale. A consultant must reconcile its January invoice reporting with the December liability and any corrective filing; do not silently report it twice.

**Source + confidence:** Confirmed rule distinction — PP 44/2022 Art. 23(5) [s5][s5]; PER-11/PJ/2025 Arts. 58, 60 [s7][s7]. **Unverified:** the exact Coretax correction steps for case 2. The prompt's word “issued” alone does not distinguish these cases.

When no faktur exists, Art. 60(1) supplies no invoice reporting date. Retain the liability on the tax-point reconciliation with an owner, deadline and documented filing or correction action. See the settlement controls in [P-03](/dev-docs/development/blocker-proposals#vat-settlement-and-spt-reconciliation).

### E. Withholding taxes and e-Bupot

**Answer**

Withholding means the payer retains part of a payment and pays it to the government for the recipient. For the recipient, ordinary creditable withholding usually settles part of the receivable; it does not reduce revenue.

| Tax | Common small-company case | Trigger / amount / evidence |
|---|---|---|
| PPh 23 | Domestic company buys an eligible service or rents equipment. | Generally 2% of the relevant gross amount; specified interest/royalties and other categories use 15%. Payment, availability for payment or due date matters. Do not universally wait for bank payment. |
| PPh 4(2), final | Office/land/building rent. | Example: 10% of gross rental under PP 34/2017; the base includes amounts paid or recognized as rental debt. Confirm the precise trigger under the implementing rule. Other final-tax objects have different rates and triggers. |
| PPh 21 | Employer pays employees. | Withhold for the relevant income period. For permanent employees, monthly TER normally applies outside the final tax period; the final period reconciles using annual Art. 17 rules. |
| Final 0.5% | Eligible small-business turnover. | Calculated for each monthly turnover period; self-paid or withheld in qualifying transactions with eligibility evidence. Final tax is not an ordinary creditable PPh 23 prepayment. |

**Source + confidence:** Confirmed for these general rules — UU PPh Arts. 23(1), 4(2), [consolidated laws][s6]; PP 34/2017 Arts. 2–4 [rental text][s15]; PMK 168/2023 Arts. 15, 20–22 [DJP text][s16]; PP 55/2022 Arts. 56, 62 as amended by PP 20/2026 [current amendment][s17]. Exact service classifications and final-tax trigger variants still require a rule catalogue.

PMK 168/2023's standard employee method applies from 1 January 2024. TER is a withholding calculation method, not a replacement annual income-tax system. Check employee category and final-period events, including leaving employment.

For ordinary monthly PPh 21/23/4(2), deposit by the **15th of the next month**; file by the **20th**. PPh 21/26 and Unifikasi are different returns. Validated self-payment of small-business final tax can itself satisfy monthly reporting. Payment/filing holidays roll to the next working day.

**Source + confidence:** Confirmed — PMK 81/2024 Arts. 94(2), 171(1)–(4), 100, 173, [DJP text][s18] and [holiday guidance][s19]. PMK 1/2026 is a later amendment, [text][s20]; its inspected changes concern restructuring/book values. Do not apply the old 10th-day payment deadline.

**Important 2026 change:** PP 20/2026 took effect on **22 April 2026**. New Art. 57 lists individuals, one-person companies and cooperatives, subject to exclusions and combined-turnover rules. **Art. II(1)(e) preserves remaining old eligibility periods for qualifying CV, firma, ordinary PT and village enterprises.** The PRD cannot exclude every PT/CV/firma merely from its legal form.

**Source + confidence:** Confirmed — PP 20/2026 Art. I amendments to Arts. 56–59 and Art. II, [text][s17]. Store the eligibility start/end, historic regime, turnover and evidence. Do not assume a software consultant's one-person company automatically qualifies.

**Is “draft → export → issue → post” valid?** As a preparation workflow, potentially. As the rule deciding when a real payment or withholding liability enters the books, **no**. XML and slip delays cannot move real events. Reconcile pending slips to recorded liabilities, then to deposit and filed-return receipts. The taxpayer's authorized signer issues e-Bupot; Aequitas records its evidence.

**Source + confidence:** Likely design conclusion from the trigger rules above. Confirmed administrative update — PER-12/PJ/2026 Art. I amendments to PER-11 Arts. 7 and 17 permit designated signers and revise reporting mechanics [s10][s10].

**Impact on specs:** `prd.md:374–381,408`, `blocker-proposals.md:192–194`, `brd.md:79`: separate economic posting, statutory withholding, slip issuance, deposit and return filing. Add the transitional eligibility exception. Slip delivery deadlines by document type remain a consultant checklist item; do not invent one global deadline.

### F. EMKM versus EP

**Answer**

| Framework | Who / effective date | Required reporting |
|---|---|---|
| EMKM | Entities meeting its small-entity/no-significant-public-accountability criteria; generally two consecutive years, or regulatory permission. Effective 1 January 2018. | Financial position; income statement; notes; comparative information. |
| EP | Private entities without public accountability producing general-purpose reports; regulator permission is needed for the specified public-accountability exception. Effective 1 January 2025; replaces ETAP. | Financial position; comprehensive income/profit-loss presentation; changes in equity; cash flows; notes. Presentation alternatives need checking. |

**Source + confidence:** Confirmed — SAK EMKM paras. 1.1–1.3 [scope][s21], 3.8–3.10 [statements][s22], 18.1 [effective date][s23]; IAI [EP adoption announcement][s24] and [effective chapter list, Chapters 1, 3–8][s25]. Likely pending final text for EP para. 3.17 presentation alternatives: [exposure draft][s14].

**Impact on specs:** EMKM first, EP later is sensible **for eligible customers**. `prd.md:251,263–265,742–746`, D-09 and `phase-matrix.md:16,38`: add framework eligibility and effective dates. `brd.md:142,180` and `ui-spec.md:46`: remove the implication both packs exist at launch. EP needs recognition, measurement, disclosures and transition work, not merely a five-report export button.

### G. Retention, location, language and currency

**Answer**

Keep books, records and underlying documents, including electronic processing results, for **10 years in Indonesia**. This covers more than journal rows: retain invoices, contracts, tax slips, returns and evidence needed to explain them. Books normally use Bahasa Indonesia, Rupiah, Latin letters and Arabic numerals. Authorized foreign-language/currency arrangements are exceptions.

**Source + confidence:** Confirmed — UU KUP Art. 28(4), (7), (8), (11), [DJP statutory text][s26]. Permanent no-delete storage is Aequitas policy, not a conclusion that the law requires every personal datum forever.

Private electronic systems may process/store data abroad, subject to oversight and access requirements. That general permission does not establish that overseas-only tax books satisfy KUP.

**Source + confidence:** Confirmed — PP 71/2019 Art. 21 [official text][s27]; **Likely** interpretation of its interaction with KUP, requiring counsel.

Cross-border personal-data transfer requires equivalent protection, otherwise adequate binding safeguards, otherwise consent under the statutory hierarchy.

**Source + confidence:** Confirmed — UU 27/2022 Art. 56 [official text][s28]. The existence of a cloud contract alone does not prove compliance.

**Impact on specs:** `prd.md:297–301`, `architecture.md:13,62`, `brd.md:153–157`: keep Indonesian retention explicit. Document D1's actual location/contractual guarantees, attachments, backups, accessible Indonesian copies, and restoration process before claiming compliance. No D1 account configuration or residency guarantee was inspected. A complete export may help, but whether it is sufficient needs a written opinion. Retention must also cover a customer's exit from the service.

### H. BRD legal-claim fact check

**Answer**

| BRD citation / claim | Finding | Source + confidence |
|---|---|---|
| PMK 81/2024; PER-11/PJ/2025; PER-12/PJ/2026, `brd.md:20` | All exist. Coretax XML is supported. “Replaced legacy CSV/PDF uploads” is too broad across every form and attachment. | Confirmed existence: PMK 81 Arts. 163–171 [s18][s18]; PER-11 and amendment [s7][s7] [s10][s10]. Official template list [s29][s29] confirms particular imports, not universal format replacement. |
| PMK 131/2024, `brd.md:60` | Exists; ordinary 11/12 treatment is real. Configuration cannot override statutory applicability. | Confirmed: Arts. 3–4 [s3][s3]. |
| POJK 4/2025, `brd.md:22,149` | Exists. Covers financial-service aggregation, broader than collecting bank credentials. “No bank feeds, therefore exempt” is not established. | Confirmed regulation, Likely product classification: Arts. 1–3 [OJK text][s30]. Obtain counsel's scope opinion. |
| Automatic PJAP exemption, `brd.md:149` | XML-only preparation is distinct from acting as a DJP submission channel. A statutory exemption was not verified. PER-5/PJ/2025 is the identified later PJAP instrument; official full-text retrieval failed. | Unverified exemption. [DJP's PJAP page][s31] was attempted but not successfully read; do not cite it as confirmed legal authority. Official taxpayer XML workflow [s8][s8] supports the narrower product boundary. |
| UU PDP 27/2022; processor role, `brd.md:151–155` | Exists and already applies. Customer-controlled payroll processing can make Aequitas a processor; its own purposes need a separate role assessment. Subprocessors require written controller approval. | Confirmed rules, Likely role assignment: Arts. 1, 51–52 [s28][s28]. |
| PP 33/2026; 16 January 2027; Arts. 74/114/118, `brd.md:151–155` | A non-government copy contains these references and a six-month commencement clause. No authenticated official text was obtained. Do not call these verified law or use them to postpone existing PDP duties. | Unverified official status; copy Arts. 74, 114, 118, 225 [s32][s32]. |
| RoPA and breach notification | Existing PDP law already requires processing records and controller breach notification within 3×24 hours. | Confirmed: UU 27/2022 Arts. 31, 46, 52 [s28][s28]. Exact processor escalation contract should be reviewed. |
| “10-year tax retention exemption,” `brd.md:157` | KUP imposes retention; it is not blanket exemption from privacy obligations. | Confirmed retention: KUP Art. 28(11) [s26][s26]. Broader exemption claim Unverified. |
| “Air-gapped” eliminates subprocessors, `brd.md:153–155` | Inconsistent with the specified hosted D1 architecture. No direct tax integration does not remove hosting providers. | Confirmed spec inconsistency; processor duties above remain relevant. |

**Impact on specs:** Replace categorical exemption/compliance promises with the narrower verified boundaries. D-03's tax sign-off does not substitute for privacy/OJK/PJAP counsel. Review all cited regulatory marketing language before publication.

### I. Rounding

**Answer**

Whole-Rupiah DPP/PPN figures use **half-up**: fractions below 0.50 round down; 0.50 and above round up.

**Source + confidence:** Confirmed — PER-11/PJ/2025 Art. 129(2)–(3) [s7][s7]. PER-12/PJ/2026 does not amend Art. 129.

**Unverified:** an authoritative instruction resolving every line-versus-header calculation stage, intermediate DPP rounding, discount allocation, and negative correction case in the current XML converter. Art. 129 alone does not establish those algorithms.

**Impact on specs:** `architecture.md:167` is right about positive-number half-up, but “line/header level matching DJP” is not proven. `prd.md:341–350`, D-08 and P-03 `:184`: replace “no direction was read” with the verified rule. Keep multi-line export blocked until official fixtures match. Do not claim arbitrary one-Rupiah tolerances prove document correctness; repeated per-line differences can accumulate. “HalfAwayFromZero” for negative values is also not established by this review.

## Spec changes recommended

Paths are relative to `apps/docs/content/docs/development/`; line numbers refer to the inspected branch.

| File:line | Change | Why | Confidence |
|---|---|---|---|
| `blocker-proposals.md:181,183,200–210` | Separate due output VAT from missing-document status; rewrite December example with two dates. | Prevent timing errors and double recognition. | Confirmed rules; journal implementation Likely. |
| `blocker-proposals.md:172–174` | Separate submission, DJP acceptance, internal review and credit eligibility. | They are different events. | Confirmed. |
| `blocker-proposals.md:173,185–186` | Distinguish retry, correction, cancellation, return and actual commercial reversal. | Different evidence and tax consequences. | Confirmed rules; detailed mappings pending. |
| `prd.md:355–365`; P-03 `:182` | Add credit-window tracking and nonrecoverability resolution. | Pending input VAT must not become a permanent asset. | Confirmed window; classification judgment. |
| `prd.md:374,408`; P-03 `:192–194` | Remove issuance as the economic posting gate. | Withholding can arise before payment/slip completion. | Confirmed trigger principle. |
| `prd.md:381`; `phase-matrix.md:39` | Include PP 20 transitional eligibility, not a PT/CV/firma blanket ban. | Art. II(1)(e) expressly preserves qualifying cases. | Confirmed. |
| `prd.md:309–313` | Add registration deadline and late-registration exceptions. | Registration date alone is insufficient. | Confirmed. |
| `prd.md:251,263–265`; D-09; `ui-spec.md:46` | Gate standards by eligibility and actual implemented scope. | A framework label is not compliance. | Confirmed scope; EP details partial. |
| `prd.md:297–301`; `architecture.md:13` | Specify Indonesian retention and complete source-document recovery. | D1 selection alone does not answer location law. | Confirmed requirement; hosting unresolved. |
| `brd.md:20,149–157` | Qualify format, licensing and privacy claims. | Several categorical claims lack primary support. | Mixed; see H. |
| `architecture.md:167`; `prd.md:341–350`; D-08 | Cite Art. 129; resolve rounding stage with fixtures. | Direction verified; stage not verified. | Mixed. |
| `architecture.md:183` | Do not automatically apply payment/filing holiday rollover to e-Faktur upload. | PMK 81 Arts. 100/173 cover specified payment/reporting deadlines, not proof of upload extension. | Confirmed scope; upload holiday extension Unverified. |
| `decision-register.md:12`, D-03 | Keep specialist gate; attach signed examples for each unresolved rule. | Owner approval was expressly conditional. | Confirmed repo status. |

The tax “verify” notes at P-03 lines 173, 179, 182–185, 194 and 200 are addressed above. Line 152's foreign-key verification is an engineering check, not a tax assumption.

## Still needs a licensed tax consultant

Send these questions with sample contracts and company registration details:

1. For our PKP service completed and earned on 20 December, what exact treatment is required if the faktur is missing at the payment/filing deadline, dated 20 December but approved 5 January, or genuinely dated 5 January? Show how to reconcile the Coretax draft and filed SPT, including digunggung supplies, carryforward credits, prior payments and manual items. Confirm the filing or correction steps and payment allocation across December and January to prevent duplicate payment.
2. Approve the output-liability and settlement journals and the evidence required for documented treatment of missing faktur. Which advance and staged-work cases move VAT ahead of revenue, what deadlines should be recorded for each open item, and who may authorize the resolution before payment and filing deadlines?
3. Which supplier evidence establishes ordinary input-credit eligibility, and how should expired, cancelled, mixed-use and irrecoverable VAT be handled? For Art. 9(9a), confirm eligibility, evidence, the affected pre-registration periods, and how to calculate and report the deemed credit of 80% of output VAT that should have been collected. Pre-registration purchases stay out of ordinary claims.
4. Provide accepted Coretax examples for rejection/retry, approval-deadline escalation, a replacement in the original period, cancellation when no supply occurred, cancellation for a wrong buyer, and an actual return. Include corrections to affected seller and buyer returns and removal of a previously reported return-note reduction when a replacement incorporates it. Confirm separate assessment and reconciliation of any 1% DPP fine.
5. Confirm our specific PPh 23/4(2)/21 objects, withholding trigger dates, e-Bupot issue/delivery deadlines, and deposit/reporting exceptions.
6. Does this company qualify under PP 20/2026, especially Art. II(1)(e), and on what exact end date does eligibility expire?
7. Approve current XML rounding fixtures: one line, multiple lines, discounts, half-Rupiah ties and corrections. Is there any specific holiday extension for e-Faktur upload?
8. With our accountant, confirm EMKM eligibility and obtain the final EP recognition, presentation and transition requirements.
9. With privacy/regulatory counsel, approve the D1 retention arrangement, Indonesian copies, subprocessors, exit exports and erasure policy; authenticate PP 33/2026 and assess PJAP/PAJK classification.
10. From this company’s SPPKP and notifications, confirm the exact effective date and first mandatory collection masa. If registration was late or by DJP (jabatan), identify the earlier taxable supplies and returns that need review, and the periods affected by Art. 9(9a).

## Sources

All successful sources below were opened/read on **4 December 2026**. Some DJP pages failed in the web reader but their primary text was retrieved directly over HTTPS. Effective/publication dates are given where material. This is a targeted amendment search, not certification that no other industry-specific rule exists.

- [S1: DJP PKP/PMK 164 explanation, 11 January 2024][s1].
- [S2: PMK 164/2023 official text, 29 December 2023][s2].
- [S3: PMK 131/2024, effective 1 January 2025][s3].
- [S4: PMK 11/2025, 4 February 2025; special-base text][s4].
- [S5: PP 44/2022, 2 December 2022][s5].
- [S6: DJP consolidated tax laws through UU 6/2023][s6].
- [S7: PER-11/PJ/2025, 22 May 2025][s7].
- [S8: Coretax XML import/signing guide, updated 27 November 2026][s8].
- [S9: Coretaxpedia on VAT upload/reporting, updated 17 September 2025][s9].
- [S10: PER-12/PJ/2026, effective 1 October 2026][s10].
- [S11: DJP input-credit clarification, February 2025][s11].
- [S12: DJP VAT law consolidation incorporating UU HPP][s12].
- [S13: IAI SAK EMKM revenue chapter, 2016 edition][s13].
- [S14: IAI EP exposure draft, 2020 — not final adopted text][s14].
- [S15: PP 34/2017 land/building rent][s15].
- [S16: PMK 168/2023 employee withholding][s16].
- [S17: PP 20/2026, effective 22 April 2026][s17].
- [S18: PMK 81/2024 Coretax administration][s18].
- [S19: DJP holiday deadline guidance][s19].
- [S20: PMK 1/2026 fourth amendment to PMK 81, 21 January 2026][s20].
- [S21: IAI EMKM scope][s21]; [S22: required statements][s22]; [S23: effective date][s23].
- [S24: IAI EP adoption announcement][s24]; [S25: effective 2025 chapter list][s25].
- [S26: KUP Art. 28 statutory text published by DJP][s26].
- [S27: PP 71/2019 official PDF][s27].
- [S28: UU 27/2022 official PDF, effective 17 October 2022][s28].
- [S29: DJP XML template catalogue; output-invoice converter listed as updated 23 January 2026][s29].
- [S30: OJK POJK 4/2025 official text][s30].
- [S32: Claimed PP 33/2026 copy on a non-government host — opened, authenticity unverified][s32].
- [S33: BPK PMK 81/2024 amendment history, including PMK 53/2025 and PMK 1/2026][s33].
- S31 is an unsuccessful primary retrieval, included only to document the PJAP evidence gap.

[s1]: https://pajak.go.id/id/siaran-pers/djp-perjelas-teknis-pengaturan-pajak-umkm
[s2]: https://www.peraturan.go.id/files/permenkeu-no-164-tahun-2023.pdf
[s3]: https://pajak.go.id/id/peraturan/ob1jjz41VB-131-tahun-2024
[s4]: https://pajak.go.id/id/peraturan/XJdYo843ga-11-tahun-2025
[s5]: https://pajak.go.id/en/regulations/ERlXzmG1Mz-44-tahun-2022
[s6]: https://www.pajak.go.id/sites/default/files/2023-05/SDSN%202023%207.1_0.pdf
[s7]: https://pajak.go.id/id/peraturan/v10R4cRjbl
[s8]: https://pajak.go.id/id/coretaxpedia/step-by-step-xml
[s9]: https://pajak.go.id/id/coretaxpedia/lapor-ppn-nihil
[s10]: https://pajak.go.id/en/regulations/yNdK4DJlB8-per-12-pj-2026
[s11]: https://pajak.go.id/id/siaran-pers/pengkreditan-pajak-masukan-pasca-implementasi-coretax
[s12]: https://www.pajak.go.id/sites/default/files/2021-12/SDSN%20UU%20PPN%20Indo-%20dengan%20tanda%20perubahan_UU%20HPP.pdf
[s13]: https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page43.html
[s14]: https://www.iaiglobal.or.id/v03/files/file_berita/1%20DE%20SAK%20ENTITAS%20PRIVAT.pdf
[s15]: https://pajak.go.id/id/peraturan/09lJ2gzlqL-34-tahun-2017
[s16]: https://pajak.go.id/id/peraturan/wj1rkowdL2-168-tahun-2023
[s17]: https://pajak.go.id/id/peraturan/2v3qBj01rD-20-tahun-2026
[s18]: https://pajak.go.id/id/peraturan/b3vJPtqPJ3
[s19]: https://pajak.go.id/id/coretaxpedia/jatuh-tempo-jatuh-pada-hari-libur
[s20]: https://pajak.go.id/id/peraturan/EdnJuygmd4
[s21]: https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page13.html
[s22]: https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page20.html
[s23]: https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page51.html
[s24]: https://web.iaiglobal.or.id/SAK-IAI/Produk%20SAK%20Entitas%20Privat%20Disahkan
[s25]: https://web.iaiglobal.or.id/SAK-EP-Efektif/SAK%20Entitas%20Privat%20Efektif%20Per%201%20Januari%202025
[s26]: https://pajak.go.id/id/peraturan/Ar1PnM0leX-28-tahun-2007
[s27]: https://peraturan.bpk.go.id/Download/112816/PP%20Nomor%2071%20Tahun%202019.pdf
[s28]: https://peraturan.bpk.go.id/Download/224884/UU%20Nomor%2027%20Tahun%202022.pdf
[s29]: https://www.pajak.go.id/id/kenali-coretax/spt-tahunan/template-xml
[s30]: https://www.ojk.go.id/id/regulasi/Documents/Pages/POJK-4-2025-Penyelenggara-Agregasi-Jasa-Keuangan/Salinan%20POJK%20Nomor%204%20Tahun%202025.pdf
[s31]: https://www.pajak.go.id/id/peraturan/penyedia-jasa-aplikasi-perpajakan-0
[s33]: https://peraturan.bpk.go.id/Details/306614/pmk-no-81-tahun-2024
[s32]: https://pemerintahdigital.id/assets/resources/PP33_2026-PeraturanPelaksanaanUU27_2022_PerlindunganDataPribadi.pdf
