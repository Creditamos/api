CREATE TABLE proposal_events (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    proposal_id UUID NOT NULL REFERENCES credit_proposals(id) ON DELETE CASCADE,
    type VARCHAR(40) NOT NULL,
    payload JSONB,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_proposal_events_proposal_id ON proposal_events (proposal_id);
CREATE INDEX idx_proposal_events_type ON proposal_events (type);