-- The operator audit pages newest first by (at, id) and hides failed sign-ins unless asked, so a
-- flood of them is not read to reach the other rows. Adds indexes only and changes no rows.
CREATE INDEX platform_audit_order ON platform_audit (at, id);
CREATE INDEX platform_audit_actions ON platform_audit (at, id) WHERE action <> 'login_failed';
