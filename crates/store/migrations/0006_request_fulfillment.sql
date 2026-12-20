-- A delivery claim expires if a Worker stops before reporting the result.
ALTER TABLE login_requests ADD COLUMN fulfillment_claim TEXT;
ALTER TABLE login_requests ADD COLUMN fulfillment_claimed_at TEXT;
