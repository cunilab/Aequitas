-- The open-session lists read a company's contexts and each session's sign-in row. Index both lookups.
CREATE INDEX session_contexts_company ON session_contexts (company_id);
CREATE INDEX sign_in_events_session ON sign_in_events (session_id);
