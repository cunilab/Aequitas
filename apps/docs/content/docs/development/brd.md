---
title: Business Requirements (BRD)
description: Source document, imported as-is.
---

# CUNILAB ECOSYSTEM · COMMERCIAL STRATEGY, GOVERNANCE & EXTERNAL HANDOFF Aequitas — Business Requirements Document (BRD) 

Status: Founder Review  |  Date Verified: 3 December 2026  |  Market Focus: Indonesia (First) 

Foundational Operating Principle — Standalone by Configuration, Interoperable by Exact Output Files: Aequitas operates with zero live external API integrations. It does not connect live to DJP Coretax, third-party tax-channel providers (PJAP), Open Banking aggregators, payment gateways, or external HR/ERP systems. Instead, every rule, tax code, account mapping, and bank template is controlled directly by the company through in-app configuration and settings. Whenever data must be submitted to an external portal (such as DJP Coretax or corporate internet banking), Aequitas generates the exact validated export files and schedules that the external system requires, and records the returned official reference numbers manually or via file upload. 

## 1. Executive Business Case & Problem Statement 

Growing Indonesian private companies (Perseroan Terbatas / PT and CV) face an acute software divide once more than one person touches finance. Free and entry-level UMKM apps assume a single operator, permitting unreviewed General Journal postings to receivables or payables and silent backdated edits that corrupt prior tax periods. Conversely, mid-market ERPs enforce internal controls but burden service companies with multi-million-rupiah monthly fees, implementation retainers, and complex warehouse modules they do not need. 

Three market realities in late 2026 create a decisive commercial opening for Aequitas: 

1. Per-Seat Pricing Penalizes Internal Control: Leading Indonesian cloud accounting vendors charge per additional back-office seat or lock approval workflows behind higher tiers [1] [2]. Companies that separate drafting ( Preparer ), approval ( Reviewer ), period closing ( Closer ), and external review ( Auditor ) pay more simply for practicing proper governance. 

2. Coretax Demands Exact Structured XML Files, Not Mandatory Paid APIs: Under PMK 81/2024 and PER-11/PJ/2025 (as amended by PER-12/PJ/2026 ), DJP's Coretax portal replaced legacy CSV/PDF uploads with strict XML import schemas for e-Faktur, e-Bupot, and SPT Tahunan Badan annexes [3] [4]. DJP explicitly publishes official XML templates so internal accounting systems can generate ready-to-upload XML files directly—meaning companies do not need expensive PJAP API subscriptions if their ledger exports clean, pre-validated Coretax files [5]. 

3. Integration Fatigue, Privacy Risk, & Lock-In Anxiety: Live bank-screen scrapers, thirdparty aggregators, and opaque sync webhooks frequently break, expose sensitive financial credentials, and trigger heavier regulatory obligations under Indonesia's Personal Data Protection rules ( PP 33/2026 ) and financial aggregation rules ( POJK 4/2025 ) [6]. Finance directors and tax consultants want a self-contained, deterministic system of record they fully control. 

Aequitas Business Requirements Document (BRD) · Founder Review 

Page 1 of 9 

## 2. Indonesian Market Positioning & Competitive Benchmark 

Aequitas deliberately bypasses solo cash-basis micro-enterprises (already served at Rp0 by Bank Indonesia's SIAPIK and free UMKM cashbooks) and targets formal tax-filing Indonesian corporate entities (Wajib Pajak Badan) in non-inventory sectors: professional services, agencies, software/IT, consulting, outsourcing, property management, construction services, and logistics. 

|Market Tier|Incumbent<br>Benchmarks|Verified Late-2026<br>Pricing|Commercial Gap Exploited by<br>Aequitas|
|---|---|---|---|
|Micro / Solo|SIAPIK, Kledo Free,<br>BukuWarung|Rp0 / month|Single-user bookkeeping; lacks maker-<br>checker roles, immutable audit trails,<br>and Coretax corporate XML packs.|
|Entry UMKM<br>Cloud|Kledo Paid,<br>Beecloud|~Rp130,900 –<br>Rp249,900 / mo (annual)<br>[7]|Entry plans cap seats (1 user on base<br>tiers) and focus on simple retail stock<br>rather than strict audit-grade journal<br>controls.|
|Established SME<br>Cloud|Accurate Online,<br>Mekari Jurnal|Accurate:<br>Rp333,000/mo(1 user)<br>+ Rp22,200/extra user<br>[1]<br>Jurnal:Rp399,000 –<br>Rp899,000/mo(3–5<br>users, excl. PPN)[2]|Per-user and module add-on creep;<br>live tax filing often pushed to paid<br>PJAP add-ons; junior staff frequently<br>corrupt AR/AP via unguarded General<br>Journals.|
|Mid-Market ERP|Odoo Enterprise,<br>HashMicro, SAP B1|Rp2,000,000+ / mo +<br>paid partner setup[8]|Heavy implementation cost and<br>manufacturing/supply-chain bloat<br>unnecessary for 5–75 person service<br>PTs.|



### 2.1 Strategic Go-To-Market Wedge 

- Flat Team Governance Without Seat Penalties: Multi-user maker-checker controls come standard in every workspace rather than being metered per employee. 

- Zero-Cost External Konsultan Pajak & Auditor Seats: Licensed tax consultants and public accountants (KJA / KAP) receive unlimited free, strictly read-only Auditor logins—turning external advisors who serve dozens of corporate clients into Aequitas's highest-trust distribution channel. 

- Zero External Integration Overhead: Because Aequitas requires zero bank API approvals or PJAP licensing contracts, a new PT or CV can configure its workspace, enter cut-off Opening Balances (Saldo Awal), and run controlled books on Day 1. 

Aequitas Business Requirements Document (BRD) · Founder Review 

Page 2 of 9 

## 3. Standalone Configuration & Settings Model (Zero Code / Zero API Dependency) 

To operate completely independently of external systems while adapting cleanly when company policies or Indonesian regulations evolve, Aequitas exposes six self-service configuration areas managed by the Admin role (with effective dates and mandatory audit reasons): 

|Configuration Domain|User-Configurable Settings Inside Aequitas|Business Value|
|---|---|---|
|1. Company &<br>Statutory Profile|Legal name, legal form (PT,CV,Firma, etc.),<br>16-digit<br>NPWP , 22-digit head-office & branch<br>NITKU , fiscal year start month, reporting<br>framework (<br>SAK EPor<br>SAK EMKM ), dated<br>PKP status (SPPKP effective date and first collection masa), Coretax<br>foreign-language/currency permit reference, and<br>audited<br>Solo Operatortoggle.|Adapts to non-PKP startups,<br>newly confirmed PKPs, and multi-<br>branch NITKU structures without<br>developer intervention.|
|2. Tax Rules &<br>Reference Codes|Effective-dated tax formulas (e.g.,<br>PMK<br>131/2024<br>11/12base and<br>12%rate),<br>selectable DJP reference tables (<br>Kode<br>Transaksisuch as<br>04 ,<br>Kode Cap<br>Fasilitas ,<br>Satuan Ukur , and PPh Pasal<br>21/23/4(2)<br>Kode Objek Pajak+ tariff rates),<br>and Input-VAT creditability rules.|When DJP updates a tariff or adds<br>a new transaction/facility code,<br>the<br>Adminupdates settings<br>without waiting on vendor API<br>patches.|
|3. Chart of Accounts &<br>Fiscal Mapping|Hierarchical Indonesian account codes & names<br>(<br>name_id ), optional English IFRS display<br>names (<br>name_en ), AR/AP sub-ledger control<br>flags, CoretaxSPT Tahunan Badan Lampiran 1<br>sector account codes, and default fiscal<br>correction tags (Positif,Negatif,Final/Non-<br>Objek).|Produces commercial statements,<br>English management packs, and<br>year-end corporate tax<br>reconciliations from a single<br>configured CoA.|
|4. Bank Accounts &<br>CSV Import Profiles|Company cash/bank ledger mapping plus<br>configurable CSV column-mapping presets<br>(date format, description/reference column,<br>signed vs. split debit/credit columns,<br>decimal/thousand separators) for any<br>Indonesian bank's downloaded statement.|Supports KlikBCA Bisnis, Mandiri<br>Kopra, BRI Qlola, BNI Direct, BSI,<br>or regional banks manually—zero<br>Open Banking API risk.|
|5. Numbering,<br>Templates, & Holiday<br>Calendar|Custom document numbering prefixes (Invoices,<br>Bills, Vouchers, Journals), saved monthly<br>recurring journal templates (depreciation, rent<br>amortization), and configurable Indonesian<br>public holiday /Cuti Bersamadates.|Automates routine monthly<br>accruals and shifts internal tax-<br>preparation reminders accurately<br>when decrees change.|
|6. Counterparty Master<br>Profiles|Customer and vendor records storing legal tax<br>name, 16-digit<br>NPWPor<br>NIK , 22-digit<br>NITKU , default payment terms, and default<br>withholding tax object code—snapshotted onto<br>each posted document.|Prevents Coretax XML upload<br>rejections caused by missing<br>counterparty<br>NPWPor<br>NITKU<br>digits[3].|



Aequitas Business Requirements Document (BRD) · Founder Review 

Page 3 of 9 

## 4. External System Handoff Matrix ("Provide Everything Target Systems Need") 

Although Aequitas never transmits data automatically to outside servers, finance teams must regularly submit tax filings to DJP Coretax, execute batch payments in Corporate E-Banking, and deliver audit files to External Advisors. Aequitas acts as a strict preparation and validation engine that outputs the exact file structures those systems accept and captures their official confirmation references afterward [3] [4] [5]: 

|Target External<br>System|What the External System<br>Requires|Outbound Deliverable<br>Generated by Aequitas|Manual Confirmation<br>Recorded Back in<br>Aequitas|
|---|---|---|---|
|DJP Coretax —<br>e-Faktur<br>(Output VAT &<br>Returns)|TaxInvoiceBulkXML file<br>(or DJP Excel Converter<br>workbook with<br>Faktur&<br>DetailFaktursheets): 16-<br>digit<br>NPWP /<br>NIK , 22-digit<br>NITKU ,<br>Kode Transaksi ,<br>Kode Cap Fasilitas ,<br>Satuan Ukur ,<br>Harga<br>Jual ,<br>DPP Nilai Lain ,<br>PPN(dot decimal)[4].|Pre-validatedCoretax<br>e-<br>Faktur<br>.xml(ready for<br>Impor Data ) ANDDJP<br>Converter-compatible<br>.xlsx ; flags missing<br>counterparty<br>NPWP /<br>NITKU<br>before export.|Staff updates status<br>(<br>issued_in_coretax<br>/<br>approved ) and<br>pastes or uploads a<br>CSV/Excel list of<br>Coretax-assigned<br>Nomor Seri Faktur<br>Pajak .|
|DJP Coretax —<br>e-Bupot Unifikasi<br>(PPh 23, 4(2), 15,<br>26)|Coretax XML upload for<br>BPPU ,<br>BPNR , and<br>Penyetoran Sendiri<br>containing counterparty<br>NPWP ,<br>NITKU ,<br>Kode<br>Objek Pajak , gross<br>DPP ,<br>tariff rate, and tax withheld[3]<br>[5].|DirectCoretax<br>BPPU /<br>BPNR<br>.xmland Converter-ready<br>.xlsxcompiled from<br>posted Vendor Bills/Payments<br>carrying withholding lines.|Staff records the Coretax<br>Nomor Bukti<br>Potong , signing date,<br>and monthly remittance<br>NTPNon the tax<br>document register.|
|DJP Coretax —<br>e-Bupot PPh<br>21/26<br>(Monthly & Annual<br>Payroll)|Coretax XML upload for<br>monthly<br>BPMP/<br>BP21/<br>BP26and annual<br>BPA1<br>withholding slips[3] [5].|StructuredPPh 21 Summary<br>Schedule (<br>.xlsx/<br>.csv )<br>& configured XML export<br>reconciling payroll vouchers<br>against<br>Utang PPh 21 .|Staff enters external<br>payroll/Coretax<br>PPh<br>21amounts on payroll<br>vouchers and records<br>issued<br>No. Bupot&<br>NTPN .|
|DJP Coretax —<br>SPT Masa PPN&<br>SPT Tahunan<br>PPh Badan|Formulir Induk ,<br>Lampiran 1commercial-to-<br>fiscal CoA mapping, plus XML-<br>importable corporate annexes:<br>Lampiran 9<br>(Depreciation/Amortization)<br>and<br>Lampiran 11A<br>(Promotion, Entertainment, &<br>Bad Debt nominative lists)[3]<br>[5].|1)<br>Lampiran 1Fiscal<br>Reconciliation Workbook<br>(<br>.xlsx /<br>.pdf )grouped by<br>Coretax sector codes.<br>2)Coretax Annex<br>.xml/<br>.xlsxPacksfor tagged<br>promotion, entertainment,<br>bad-debt, and depreciation<br>lines.|Closer posts reconciled VAT settlement after the filed SPT and receipt match the proposal under P-03, records applicable NTPN, and logs annual BPE (Bukti Penerimaan Elektronik) filing metadata in period<br>notes.|



Aequitas Business Requirements Document (BRD) · Founder Review 

Page 4 of 9 

|Target External<br>System|What the External System<br>Requires|Outbound Deliverable<br>Generated by Aequitas|Manual Confirmation<br>Recorded Back in<br>Aequitas|
|---|---|---|---|
|Corporate<br>Internet Banking<br>(BCA, Mandiri,<br>BRI, BNI)|Structured beneficiary<br>payment instructions<br>(outbound) and downloadable<br>CSV account mutation<br>statements (inbound).|Approved Payable & Payroll<br>Remittance Schedule<br>(<br>.csv/<br>.xlsx )listing<br>vendor bank details, invoice<br>refs, and net payout amounts.|Staff uploads<br>downloaded bank<br>.csv mutasiinto the<br>Bank Reconciliation<br>Worksheet and records<br>payment voucher bank<br>refs.|
|External<br>Auditors,<br>Konsultan Pajak,<br>& Banks|Complete, verifiable statutory<br>financial statements, general<br>ledger detail, aging schedules,<br>and tamper-evident audit trail.|One-Click Audit & Statutory<br>Pack (<br>.pdf ,<br>.xlsx ,<br>.csv ,<br>.json )in<br>Indonesian, English, or<br>Bilingual mode + free read-<br>only<br>Auditorlogin.|External<br>auditor/consultant<br>supplies year-end<br>adjusting journal<br>recommendations for<br>Preparer/<br>Reviewerposting.|



## 5. Revenue Model, Packaging, & Unit Economics 

Eliminating third-party API pass-through costs (no Open Banking per-call fees, no PJAP per-invoice tolls, and no per-MAU SaaS authentication fees) gives Aequitas exceptional pricing power and software gross margins above 92%. Even SaaS subscription billing can operate via clean manual invoice + Virtual Account / QRIS verification in Phase 1 before automating billing later. 

|Plan Tier|Target Customer|Annual Billing|Monthly Billing|Included Scope|
|---|---|---|---|---|
|30-Day Full Trial|ProspectivePT/CV<br>evaluating one full<br>monthly close|Rp0|Rp0|Full 30-day sandbox<br>covering cut-offSaldo<br>Awal, transactions, bank<br>CSV recon, and period<br>close.|
|Ordo Core<br>(Non-PKP)|Multi-staff Non-PKP<br>servicePT/CV|Rp199,000 / mo|Rp249,000 / mo|Up to 5 internal staff +<br>unlimited free<br>Auditorseats; full<br>double-entry cycle; CSV<br>Bank Recon; SAK EP &<br>SAK EMKM packs<br>(<br>id /<br>en ).|
|Veritas PKP<br>(Flagship Tier)|VAT-registered (PKP)<br>service & projectPT<br>/CV|Rp349,000 / mo|Rp429,000 / mo|Up to 15 internal staff +<br>unlimited free<br>Auditorseats;<br>configurable tax rules;<br>Input-VAT holding; full<br>Coretax XML & Excel<br>Export Suite;Lampiran<br>1fiscal worksheet.|



Aequitas Business Requirements Document (BRD) · Founder Review 

Page 5 of 9 

|Plan Tier|Target Customer|Annual Billing|Monthly Billing|Included Scope|
|---|---|---|---|---|
|Partner|Konsultan Pajak&|20% Partner Discount|Wholesale|Multi-entity workspace|
|Practice|KJAfirms (5+ client<br>entities)|||switcher, reusable firm<br>CoA & tax-rule<br>templates, and<br>standardized audit<br>export packs.|



Commercial Comparison: A 5-person PKP finance team plus an external tax consultant pays Rp349,000/month flat on Veritas PKP—compared to Rp421,800/month on Accurate Online (Rp333,000 base + 4 extra back-office users at Rp22,200 each) [1] or Rp674,250– Rp899,000/month on Mekari Jurnal Plus (excl. PPN) [2]. With near-zero marginal cloud infrastructure cost per company (<Rp2,500/month), baseline infrastructure breaks even at fewer than 5 paying companies. 

## 6. Traceable Business Requirements 

|ID|Category|Business Requirement|Acceptance KPI / Gate|
|---|---|---|---|
|BR-01|Standalone<br>Boundary|Operate 100% independently with zero runtime<br>dependencies on external third-party APIs,<br>webhooks, Open Banking feeds, or PJAP channels.|Zero external API calls<br>required across all core<br>& tax workflows.|
|BR-02|Self-Service<br>Config|Provide administrative UI settings for company tax<br>identity, effective-dated tax rules/tariffs, DJP<br>reference codes, CoA mappings, bank CSV column<br>presets, and holidays.|Admin can add a new<br>tax tariff or bank CSV<br>preset in <5 minutes<br>without code changes.|
|BR-03|Role Governance|Enforce multi-role maker-checker controls<br>(<br>Preparer ,<br>Reviewer ,<br>Closer ,<br>Admin ) with<br>flat team pricing and an audited<br>Solo Operator<br>exception.|100% of posted entries<br>record immutable<br>preparer and poster<br>attribution.|
|BR-04|Advisor Channel|Include unlimited Rp0, strictly read-only<br>Auditor<br>memberships per company for external tax<br>consultants and public accountants.|≥30% of paid<br>workspaces invite an<br>external advisor within<br>60 days.|
|BR-05|Mid-Year<br>Migration|Support existing companies via a Cut-Off Opening<br>Balance (Saldo Awal) workflow reconciling itemized<br>open AR invoices and AP bills to the General Ledger.|MigratingPT/CV<br>completes cut-off setup<br>in <2 hours with exact<br>Trial Balance tie-out.|
|BR-06|Ledger Integrity|Block raw Manual Journals from hitting AR/AP<br>control accounts and forbid editing or deleting any<br>posted transaction (corrections require linked<br>reversals).|Zero drift between<br>General Ledger AR/AP<br>and Aging Schedules<br>across 100% of tenants.|



Aequitas Business Requirements Document (BRD) · Founder Review 

Page 6 of 9 

|ID|Category|Business Requirement|Acceptance KPI / Gate|
|---|---|---|---|
|BR-07|Coretax Output<br>Readiness|Generate pre-validated Coretax<br>.xmland DJP<br>Converter-compatible<br>.xlsxfiles fore-Faktur,e-<br>Bupot Unifikasi,PPh 21, andSPT Tahunanannexes<br>(<br>Lampiran 1 ,<br>9 ,<br>11A ).|Exported XML files pass<br>Coretax<br>Impor Data<br>schema validation<br>without manual XML<br>editing.|
|BR-08|Inbound<br>Reference<br>Capture|Provide manual entry and bulk CSV/Excel reference<br>matching to record external confirmation numbers<br>(<br>No. Faktur ,<br>No. Bupot ,<br>NTPN ,<br>BPE , bank<br>refs) onto source records.|100% of posted PKP<br>VAT entries trace to a<br>recorded Coretax<br>reference number.|
|BR-09|Reporting &<br>Bilingualism|Render live SAK EP (5-statement) and SAK EMKM<br>(3-statement) packs with automatic multi-yearSaldo<br>Labaroll-forward in Indonesian, English, or Bilingual<br>layouts.|Statutory books remain<br>id+ whole<br>IDRper<br>UU KUP Pasal 28<br>unless permitted.|
|BR-10|10-Year<br>Retention & Exit<br>Freedom|Preserve tamper-evident posted books and audit<br>chains for ≥10 years while allowing full one-click<br>export of all company records in open<br>CSV/XLSX/JSON/PDF formats.|Full compliance with<br>UU<br>KUP Pasal 28and<br>zero customer data lock-<br>in.|



## 7. Regulatory, Liability, & Data Privacy Compliance 

- Clear Regulatory Positioning (Not a PJAP or PAJK): Because Aequitas neither transmits tax filings directly to DJP nor aggregates bank credentials/feeds, it operates strictly as standalone corporate bookkeeping and file-preparation software—outside PJAP licensing mandates and OJK Financial Services Aggregator regulations ( POJK No. 4 Tahun 2025 ) [6]. Terms of Service and export screens state clearly that final verification, electronic signing, and submission inside Coretax or bank portals remain the taxpayer's statutory responsibility. 

- UU PDP ( UU No. 27/2022 ) & PP No. 33 Tahun 2026 Readiness (Effective 16 January 

- 2027): Customer companies act as Personal Data Controllers (Pengendali Data Pribadi) and Aequitas acts as Personal Data Processor (Prosesor Data Pribadi) for counterparty/employee NIK , NPWP , and payroll withholding figures [6] [9]. Air-gapped operation eliminates third-party 

- sub-processor data leakage. Aequitas provides mandatory Processor Agreement clauses, Record of Processing Activities ( RoPA per PP 33/2026 Pasal 74 ), immediate Processor-to-Controller incident reporting ( Pasal 118 , supporting the Controller's 3 × 24 hour notification rule under Pasal 114 ), and explicit alignment between personal data erasure requests and the mandatory 

- 10-year tax retention exemption under UU KUP Pasal 28 [10]. 

Aequitas Business Requirements Document (BRD) · Founder Review 

Page 7 of 9 

## 8. Business Risks & Mitigation Controls 

|Business Risk|Severity|Mitigation Strategy|
|---|---|---|
|DJP Revises Coretax<br>XML Schema Versions|High|Monitor DJP's officialTemplate XML dan Konverterpage[3];<br>decouple XML export templates and reference code tables in<br>configuration so new schema versions ship rapidly alongside Excel<br>Converter fallback exports.|
|User Error During<br>Manual Coretax Number<br>Entry|Medium|Support bulk upload of Coretax's exported monitoring sheet to<br>match serials by invoice number/NPWP/amount automatically, plus<br>strict format & 1-Rupiah VAT tolerance checks before posting.|
|Onboarding Friction<br>Without Automated<br>Migration APIs|Medium|Provide clean Excel/CSV import templates for Chart of Accounts,<br>Parties, and Cut-Off Opening Balances (Saldo Awal), paired with<br>guided onboarding throughKJA/Konsultan Pajakpartners.|
|Inventory / Retail Scope<br>Creep in Early Sales|High|Maintain strict Phase 1–2 ICP discipline around service, agency,<br>technology, and projectPT/CVcompanies; decline SKU<br>retail/manufacturing prospects until core ledger adoption matures.|



## 9. Commercial Rollout Milestones & Year-1 KPIs 

North Star Metric: Monthly Locked Company Periods ( Sigillum Closes per Month)—measuring active companies that complete their full monthly transaction, manual bank CSV reconciliation, tax file export, and period-lock cycle inside Aequitas. 

|Milestone|Target<br>Window|Commercial & Product Scope|Success Gate|
|---|---|---|---|
|M1 — Design Partner<br>Alpha|Months 1–3|Standalone Core Ledger, Settings<br>Engine, Cut-OffSaldo Awal,<br>Sales/Bills/Cash/Journals, Bank CSV<br>Recon, SAK EP & EMKM packs.|10 servicePTdesign<br>partners close 2<br>consecutive live months<br>cleanly.|
|M2 — Commercial<br>Core Launch|Months 4–6|30-day self-serve trial,Ordo Corebilling,<br>PP 33/2026DPA compliance pack,<br>full open-format data export, free<br>Auditorportal.|50 paying companies;<br>≥15% trial-to-paid<br>conversion; ≥30%<br>advisor invite rate.|
|M3 — Coretax File<br>Suite (Veritas PKP)|Months 7–9|Configurable VAT/PPh rules, Input-VAT<br>holding, Coretax<br>e-Faktur&<br>e-<br>BupotXML + Converter Excel exports,<br>reference matcher.|150 paying companies<br>(≥40% onVeritas PKP);<br>monthly logo churn<br><2.0%.|
|M4 — Tax Season &<br>Partner Scale|Months 10–12|CoretaxSPT Tahunan Badan<br>Lampiran 1 ,<br>9 , &<br>11A<br>XML/workbook suite +Partner Practice<br>multi-client portal forKJAfirms.|250 paying companies<br>(~Rp960M ARR); Net<br>Revenue Retention<br>>105%.|



Aequitas Business Requirements Document (BRD) · Founder Review 

Page 8 of 9 

## 10. Verified Market & Regulatory References 

1. Accurate Online Official Pricing & Add-On Schedule (Rp333,000/mo base for 1 user; Rp22,200/mo per extra back-office user, checked Dec 2026): https://accurate.id/harga/ 

2. Mekari Jurnal Official Subscription Tiers (Essentials Rp399,000/mo; Plus Rp899,000/mo list, checked Dec 2026): https://www.jurnal.id/id/harga/ 

3. Direktorat Jenderal Pajak (DJP) — Template XML dan Konverter Excel ke XML Coretax (updated 20 November 2026): https://www.pajak.go.id/id/kenali-coretax/spt-tahunan/template-xml 

4. DJP Coretaxpedia — Step by Step Impor XML Faktur Pajak Keluaran (updated 27 November 2026): https://pajak.go.id/id/coretaxpedia/step-by-step-xml 

5. DJP Official Guide — Memilih File Impor Data XML Coretax untuk Pengembangan Sistem Akuntansi Wajib Pajak: https://www.pajak.go.id/media/memilih-file-xml-untuk-download-139d <u>9d3d</u> 

6. Overview of PP Nomor 33 Tahun 2026 (Implementing Regulation of UU No. 27/2022 on Personal Data Protection & Financial Platform Intersections, Sep 2026): https://depositobpr.id/bl <u>og/pp-33-2026-aturan-turunan-uu-pelindungan-data-pribadi</u> 

7. Indonesian Cloud Accounting Software Pricing Comparison Benchmark (Oct 2026): https://www. <u>tanyasparta.com/blog/harga-software-akuntansi</u> 

8. ERP vs. Indonesian Cloud Accounting Pricing & Coretax XML Comparison (Nov 2026): https://w <u>ww.saka-erp.id/odoo-vs-mekari</u> 

9. Compliance Timeline & Processor Obligations Ahead of 16 January 2027 under UU 27/2022 and PP 33/2026 (Nov 2026): https://mekari.com/blog/pp-33-2026-data-pribadi-karyawan-payroll/ 

10. DJP — Kewajiban Pembukuan bagi Wajib Pajak & Retensi 10 Tahun ( UU KUP Pasal 28 , Nov 2026): https://www.pajak.go.id/id/edukasi-pajak/sumber-belajar-pajak/kewajiban-pembukuan- <u>bagi-wajib-pajak-20261027</u> 

Aequitas Business Requirements Document (BRD) · Founder Review 

Page 9 of 9 

