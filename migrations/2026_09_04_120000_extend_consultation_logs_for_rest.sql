ALTER TABLE consultation_logs
    ALTER COLUMN phone DROP NOT NULL;

ALTER TABLE consultation_logs
    DROP CONSTRAINT consultation_logs_outcome_check;

ALTER TABLE consultation_logs
    ADD CONSTRAINT consultation_logs_outcome_check
    CHECK (outcome IN ('GRANTED', 'DENIED', 'NOT_FOUND', 'INVALID', 'REST_LOOKUP'));
