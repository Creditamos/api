DROP INDEX IF EXISTS uq_leads_registration_token;

ALTER TABLE leads
    DROP COLUMN registration_token,
    DROP COLUMN registration_approval,
    DROP COLUMN registration_sent_at,
    DROP COLUMN registration_completed_at;
