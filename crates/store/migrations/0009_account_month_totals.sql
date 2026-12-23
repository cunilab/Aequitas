-- Posted debits and credits of each account by calendar month, so a report never sums years of lines.
-- Derived from posted lines, never authoritative (D-15). A posted line never changes, a reversal is one
-- more post, and a lock or a reopen moves no amount, so the trigger is the only writer.
--
-- Rebuild: run the INSERT OR REPLACE at the end of this file again. It recomputes every row that has
-- posted lines.

CREATE TABLE account_month_totals (
  company_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  ym INTEGER NOT NULL,              -- year * 100 + month of entry_date
  -- shortcut: an account's month above 9223372036854775807 rupiah stops the post with server_error
  -- (the sum turns into REAL, which STRICT refuses). Widen to text sums if a company ever nears it.
  debit_idr INTEGER NOT NULL CHECK (debit_idr >= 0),
  credit_idr INTEGER NOT NULL CHECK (credit_idr >= 0),
  last_seq INTEGER NOT NULL,        -- newest ledger_seq included: the version of the row
  PRIMARY KEY (company_id, account_id, ym),
  FOREIGN KEY (company_id, account_id) REFERENCES accounts (company_id, id)
) STRICT, WITHOUT ROWID;

-- Inside the post's own batch: a post that fails later rolls its totals back with everything else.
CREATE TRIGGER journal_entries_month_totals AFTER UPDATE OF status ON journal_entries
WHEN OLD.status = 'draft' AND NEW.status = 'posted'
BEGIN
  INSERT INTO account_month_totals (company_id, account_id, ym, debit_idr, credit_idr, last_seq)
  SELECT NEW.company_id, l.account_id, NEW.period_year * 100 + NEW.period_month,
         sum(l.debit_idr), sum(l.credit_idr), NEW.ledger_seq
  FROM journal_lines l
  WHERE l.company_id = NEW.company_id AND l.journal_entry_id = NEW.id
  GROUP BY l.account_id
  ON CONFLICT (company_id, account_id, ym) DO UPDATE SET
    debit_idr = debit_idr + excluded.debit_idr, credit_idr = credit_idr + excluded.credit_idr,
    last_seq = excluded.last_seq;
END;

-- Backfill, after the trigger. It recomputes whole rows rather than adding to them, so a journal the
-- running Worker posts between these statements is counted once, whichever statement it lands between.
INSERT OR REPLACE INTO account_month_totals (company_id, account_id, ym, debit_idr, credit_idr, last_seq)
SELECT e.company_id, l.account_id, e.period_year * 100 + e.period_month,
       sum(l.debit_idr), sum(l.credit_idr), max(e.ledger_seq)
FROM journal_entries e
JOIN journal_lines l ON l.company_id = e.company_id AND l.journal_entry_id = e.id
WHERE e.status = 'posted'
GROUP BY 1, 2, 3;
