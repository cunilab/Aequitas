---
title: Data classification
description: Which stored fields are plain, masked, hashed, or encrypted in the application.
---

A pull request that adds, removes, renames, or changes the meaning of a stored column updates this page in the same pull request. A column that is not on this page is a bug. The check is review, not a generator. History snapshots follow the same list: if this page says a field is not copied, the migration does not copy it.

Aequitas stores accounting data in Cloudflare D1. D1 encrypts the database at rest with AES-256-GCM. Cloudflare holds those keys. That protects a lost disk. It does not hide a column from a person who can query the database, and it does not decide who is allowed to see a field. Application encryption is a second lock, used only where this page says so.

The API decides. A page may hide a value. The page is not the control.

## Classes

- **Business record.** Company name, company address, company NPWP, NITKU, invoices, journals, and the notes to the financial statements (`statement_notes`). Stored as normal columns. Reports and tax exports read them directly. A note is free text a person writes, so it may hold personal data: it is copied to its history and audit rows and never to a log.
- **Personal data.** A natural person's name, email, phone, address, individual NPWP, and NIK if a form ever collects it. Stored as normal columns so an invoice and a login lookup work. Masked in support, in logs, and in any export that is not the owner's full export or the document that must print the value.
- **Preference.** `identities.locale` is `id` or `en`, default `id`. It is the person's display language. It is plain text, not encrypted, and it is not a secret.
- **Payment identifier.** A bank account number. Encrypted in the application with AES-256-GCM before it is written. The screen shows the last four digits from a separate column. Support never sees the full value.
- **Secret.** A password, a session token, or an invitation token. Only a hash is stored. The password is PBKDF2-HMAC-SHA256 at 100,000 iterations through WebCrypto, then HMAC-SHA256 with `AEQUITAS_PASSWORD_PEPPER` from Cloudflare Secrets Store. The row stores `algorithm` and `params_version`. 100,000 is below OWASP's 600,000. There is no second sign-in step. The pepper only stops offline guessing from a database copy. The failure counter, the 12-character minimum, the single session with its sign-in notice, and the audit trail are the other controls. They are not a claim that the hash meets that sheet. After the API Worker moves to Workers Paid, the next successful login rehashes that password to argon2id (`m=19456`, `t=2`, `p=1`) and retires the old row. Session and invitation tokens are SHA-256 only.
- **Not in this release.** No authenticator secret and no recovery code. `DATA_KEK` does not wrap either. If a second factor is added later, its secret is encrypted before it is stored, and this page is updated in that pull request.

## Keys

A bank account number is encrypted before it is written. The screen reads the last four digits from a separate column. The next read re-wraps the data key. This picture is that rule. The access migration and the API handlers do not store this envelope yet. `apps/api/wrangler.jsonc` binds `PASSWORD_PEPPER` and `RESEND_API_KEY` only.

```mermaid
flowchart TD
  accTitle: Bank account number envelope
  number["Bank account number"] --> enc["AES-256-GCM with a random data key"]
  kek["DATA_KEK"] --> wrap["Wrap the data key"]
  enc --> stored["Ciphertext, nonce, wrapped key, kek_version"]
  wrap --> stored
  last4["Last four digits, separate column"] --> screen["Screen shows those four digits"]
  stored --> read["Next read"]
  read --> rewrap["Re-wrap the data key with the current DATA_KEK"]
```

Source: `apps/dev-docs/content/docs/development/data-classification.md`, `apps/dev-docs/content/docs/development/auth-architecture.md`

The data key for each encrypted value is random. `DATA_KEK` wraps that data key. `AEQUITAS_PASSWORD_PEPPER` is a separate 32-byte key and is not the data key. Both live in Cloudflare Secrets Store `default_secrets_store`, and the values are not in git. The API Worker binding names stay `PASSWORD_PEPPER` and `RESEND_API_KEY`. `AEQUITAS_PASSWORD_PEPPER` and `AEQUITAS_RESEND_API_KEY` are the store secret names. Both exist, scope `workers`, active. Mail is sent from `Aequitas <noreply@andresholivin.tech>`. The domain `andresholivin.tech` is verified at Resend. The owner copies each value into a password manager before it is saved, with the store id, the secret name, the version, and the date. Cloudflare will not show the value again.

Do not overwrite `DATA_KEK` or `AEQUITAS_PASSWORD_PEPPER` in place. Add a new versioned secret, and keep the old one bound until every row has moved. `DATA_KEK` re-wraps bank-number data keys on the next read. The pepper version is the one stored on the credential. `AEQUITAS_RESEND_API_KEY` may be replaced in place after a new Resend key is confirmed. Losing `DATA_KEK` makes bank numbers unreadable. Losing `AEQUITAS_PASSWORD_PEPPER` makes every current password check fail. There is no second copy in the database.

## What must stay out of history and logs

History snapshots copy business records and personal data that the product already shows. They do not copy a password hash, a token, or a full bank account number. Logs do not contain NPWP, NIK, a bank number, a token, or a pepper. A support view masks tax identifiers and bank numbers, and it writes the audit receipt before it returns a row.

## What this page does not claim

It does not claim that the books are stored in Indonesia. It does not claim that platform encryption by itself meets a specific regulation. It does not claim a legal conclusion on cross-border transfer. Those points stay with counsel.
