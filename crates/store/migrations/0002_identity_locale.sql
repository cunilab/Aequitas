-- Preferred UI language for the person. Plain text, not encrypted.
-- id is Indonesian. en is English. Existing rows stay Indonesian.

ALTER TABLE identities ADD COLUMN locale TEXT NOT NULL DEFAULT 'id' CHECK (locale IN ('id', 'en'));
