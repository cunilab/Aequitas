---
title: "UI Mockup & Screen Specification"
description: Source document, imported as-is.
---

The Admin role in this imported mockup is manager in the [access architecture](/dev-docs/development/auth-architecture) (2026-12-09).

CUNILAB ECOSYSTEM · INTERACTIVE WORKSPACE UI BLUEPRINT 

# Aequitas UI Mockup & Screen Specification 

Date: 4 December 2026  |  Fixture: PT Nusantara Solusi Persada (December 2026)  |  Mode: Standalone Accounting Mockup 

Purpose of This Document: Documents the layout structure, interactive workflows, role enforcement rules, and pre-seeded December 2026 accounting data used in the interactive Aequitas workspace mockup so founders, reviewers, and frontend engineers can inspect every screen state on paper. 

## 1. Workspace Shell, Theme Palette, & Bilingual Controls 

The interactive workspace arranges a persistent governance top bar, a collapsible left navigation rail, a main content canvas, and a slide-over entry inspection drawer. All monetary figures format in exact whole Rupiah without floating-point conversion: Indonesian locale ( id ) uses dot thousands separators ( Rp12.188.000 ) and English locale ( en ) uses comma separators ( IDR 12,188,000 ). 

Obsidian #111B19 (Dark surface & text) Emerald #28483E (Primary action & headers) 

Antique Gold #C6AA73 (Accents, borders & highlights) 

Parchment #E9D9B7 (Light chrome & badges) 

### 1.1 Top Bar Controls & Live Role Behavior 

|Control|Available Options|Interactive Behavior in Mockup|
|---|---|---|
|Active Role Switcher|Preparer ,<br>Reviewer ,<br>Closer ,<br>Admin ,<br>Auditor|Updates active actor identity and enforces<br>permissions live:<br>Auditorblocks all writes;<br>Preparerand<br>Admincannot post;<br>Closerhandles VAT settlement and period<br>lock/reopen;<br>Reviewerposts eligible drafts.|
|Solo Operator Toggle|OFF(default) /<br>ON|When<br>OFF , blocks a<br>Reviewerfrom<br>posting a draft they created themselves<br>(<br>posted_by≠drafted_by ). When<br>ON ,<br>permits self-posting and appends an audit<br>event with<br>self_posted = true .|
|Locale Switcher|ID(<br>Rp12.188.000 ) /<br>EN(<br>IDR<br>12,188,000 )|Switches UI labels, memos, account names,<br>and Rupiah grouping separators while noting<br>that statutory ledger books follow Bahasa<br>Indonesia under<br>UU KUP Pasal 28 .|
|Theme Switcher|Obsidian(Dark) /<br>Parchment<br>(Light)|Toggles between the dark Obsidian/Emerald<br>workspace and the warm Parchment/light<br>surface theme.|



Aequitas UI Mockup & Screen Specification 

Page 1 of 3 

## 2. Six Primary Navigation Views & Slide-Over Drawer 

|Navigation View|Screen Contents & User Actions|
|---|---|
|1. Ringkasan /<br>Overview|Displays four KPI cards (Kas<br>1-1010 ,Piutang usaha<br>1-1020 ,Laba Tahun Berjalan,<br>andTotal Aset = Liabilitas + Ekuitas), horizontal balance-sheet composition bars, and<br>theDraft Approval Queuewith one-clickInspectandPost Entryactions.|
|2. Jurnal & Transaksi<br>(Tabula)|Provides aNew Entry Draft BuildersupportingManual JournalandPKP Sales Invoice<br>(PMK 131)modes with live<br>11/12DPP and<br>12%PPN calculation, Coretax status<br>selector (<br>draft_local ,<br>issued_in_coretax ,<br>approved ), multi-line debit/credit<br>rows, live balance check, and theEntries RegisterwithPostandReverse Entry<br>actions.|
|3. Buku Besar &<br>Neraca Saldo|Renders the liveTrial Balance (Libra)(omitting zero-balance accounts and displaying<br>Lampiran 1codes) plus the filterableDetailed General Ledger (Codex)searchable by<br>party, reference, or memo with click-to-inspect rows.|
|4. Laporan<br>Keuangan (Veritas)|Displays theIncome StatementandStatement of Financial Positionwith a toggle<br>between<br>SAK EMKM (3)and<br>SAK EP (5)and an interactivePrior Saldo Laba<br>toggle (<br>0vs.<br>Rp1.500.000 ) to demonstrate multi-year retained-earnings vs. current-<br>year profit separation.|
|5. Tutup Buku &<br>Pajak Coretax|Provides theCloserperiod lock/reopen button for<br>2026-12 , a non-postingBank<br>Reconciliation Worksheetreconciling statement balance (<br>Rp12.584.000 ) less<br>outstanding VAT payment (<br>Rp396.000 ) to adjusted cash (<br>Rp12.188.000 ), and a<br>copyableCoretax<br>TaxInvoiceBulkXMLpreview.|
|6. Jejak Audit<br>(Vestigium)|Filterable append-only audit feed (<br>POST ,<br>REVERSE ,<br>LOCK / REOPEN ,<br>SOLO_OPERATOR ) showing sequence number, actor, role, reason, before/after state<br>summary,<br>self_postedbadge, and linked<br>prev →<br>sha256hashes.|
|Entry Inspection<br>Drawer|Slide-over panel opened from any entry or ledger row showing counterparty name, 16-<br>digit<br>NPWP , 22-digit<br>NITKU , drafter/poster timestamps,<br>PMK 131/2024tax<br>metadata, and individual debit/credit lines.|



## 3. Pre-Seeded December 2026 Fixture & Chart of Accounts 

The mockup starts with eight pre-seeded entries in period 2026-12 : six posted entries (totaling Rp48.964.000 gross debits and credits) and two draft entries ( JE-2026-1207-DRF drafted by Siti Rahmawati (Preparer) and JE-2026-1208-DRF drafted by Budi Santoso (Reviewer) to test maker-checker separation). 

|Entry / Ref|Date|Status|Transaction Summary|Amount|
|---|---|---|---|---|
|JE-2026-|2026-12-|posted|Opening capital contribution: Dr Kas / Cr|Rp20.000.000|
|1201|01||Modal disetor||
|JE-2026-|2026-12-|posted|Sale (PMK 131): Dr Piutang Rp13.320.000 /|Rp13.320.000|
|1202|06||Cr Pendapatan Rp12.000.000, PPN Keluaran<br>Rp1.320.000||



Aequitas UI Mockup & Screen Specification 

Page 2 of 3 

|Entry / Ref|Date|Status|Transaction Summary|Amount|
|---|---|---|---|---|
|JE-2026-<br>1203|2026-12-<br>10|posted|Credit purchase: Dr Persediaan Rp6.000.000,<br>PPN Masukan Rp660.000 / Cr Utang usaha<br>Rp6.660.000|Rp6.660.000|
|JE-2026-<br>1204|2026-12-<br>15|posted|Service paid: Dr Beban jasa Rp2.400.000,<br>PPN Masukan Rp264.000 / Cr PPh 23<br>Rp48.000, Kas Rp2.616.000|Rp2.664.000|
|JE-2026-<br>1205|2026-12-<br>25|posted|Payroll: Dr Beban gaji Rp5.000.000 / Cr<br>Utang PPh 21 Rp200.000, Kas Rp4.800.000|Rp5.000.000|
|JE-2026-<br>1206|2026-12-<br>30|posted|VAT settlement: Dr PPN Keluaran<br>Rp1.320.000 / Cr PPN Masukan Rp924.000,<br>Kas Rp396.000|Rp1.320.000|
|JE-2026-<br>1207-DRF|2026-12-<br>31|draft|Draft PKP invoice (Preparer Siti;<br>draft_localblocks posting until issued in<br>Coretax)|Rp6.660.000|
|JE-2026-|2026-12-|draft|Draft bank admin fee (Reviewer Budi; tests|Rp50.000|
|1208-DRF|31||self-post block unless Solo Operator is ON)||



### 3.1 Seeded Trial Balance & Statement Tie-Out (After Six Posted Entries) 

- Trial Balance (equal columns): Rp38.908.000 Debit = Rp38.908.000 Credit (Kas Rp12.188.000 , Piutang usaha Rp13.320.000 , Persediaan Rp6.000.000 , Beban jasa Rp2.400.000 , Beban gaji Rp5.000.000 ; Utang usaha Rp6.660.000 , Utang PPh 23 Rp48.000 , 

- Utang PPh 21 Rp200.000 , Modal disetor Rp20.000.000 , Pendapatan Rp12.000.000 ). 

- Income Statement & Financial Position: Net profit (Laba tahun berjalan) = Rp4.600.000 ( Rp12.000.000 − Rp2.400.000 − Rp5.000.000 ). Total Assets = Rp31.508.000 = Liabilities ( Rp6.908.000 ) + Equity ( Rp24.600.000 ). 

## 4. Interactive Rules & Guardrails Enforced in the Mockup 

- Non-mutating reversals: Reversing a posted entry ( JE-XXXX-REV ) keeps the original entry in status = posted with reversedBy linked and appends a new entry with swapped debit and 

- credit lines; each entry can be reversed at most once. 

- Period lock enforcement: Locking 2026-12 as Closer prevents creating new drafts, posting entries, or posting reversals until reopened by a Closer . 

- Coretax TaxInvoiceBulk XML output: Generates XML containing seller TIN , 

- TaxInvoiceDate , TrxCode ( 04 ), BuyerTin , BuyerIdtku , selling price ( TaxBase ), 11/12 DPP 

- ( OtherTaxBase ), VATRate ( 12 ), and VAT for manual upload to DJP Coretax. 

Aequitas UI Mockup & Screen Specification 

Page 3 of 3 

