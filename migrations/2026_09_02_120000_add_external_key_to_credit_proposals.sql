ALTER TABLE credit_proposals
    ADD COLUMN external_key VARCHAR(64),
    ADD CONSTRAINT uq_credit_proposals_external_key UNIQUE (external_key);
