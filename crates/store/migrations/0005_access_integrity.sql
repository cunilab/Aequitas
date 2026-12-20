-- Existing memberships are untouched. Enforce the seat cap on every future claim.
CREATE TRIGGER memberships_seats_before_insert
BEFORE INSERT ON memberships
WHEN NEW.status = 'active'
  AND (SELECT COUNT(*) FROM memberships WHERE company_id = NEW.company_id AND status = 'active')
    >= (SELECT seat_limit FROM companies WHERE id = NEW.company_id)
BEGIN SELECT RAISE(ABORT, 'company seats full'); END;

CREATE TRIGGER memberships_seats_before_update
BEFORE UPDATE OF status, company_id ON memberships
WHEN NEW.status = 'active' AND (OLD.status <> 'active' OR OLD.company_id <> NEW.company_id)
  AND (SELECT COUNT(*) FROM memberships WHERE company_id = NEW.company_id AND status = 'active')
    >= (SELECT seat_limit FROM companies WHERE id = NEW.company_id)
BEGIN SELECT RAISE(ABORT, 'company seats full'); END;

DROP INDEX customer_audit_company_at;
CREATE INDEX customer_audit_company_at_id ON customer_audit (company_id, at, id);
