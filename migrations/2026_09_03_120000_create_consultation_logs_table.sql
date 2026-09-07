CREATE TABLE consultation_logs (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    phone VARCHAR(20),
    document_number VARCHAR(18),
    outcome VARCHAR(12) CHECK (outcome IN ('GRANTED', 'DENIED', 'NOT_FOUND', 'INVALID', 'REST_LOOKUP')),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_consultation_logs_phone ON consultation_logs (phone);
CREATE INDEX idx_consultation_logs_document_number ON consultation_logs (document_number);
CREATE INDEX idx_consultation_logs_outcome ON consultation_logs (outcome);
CREATE INDEX idx_consultation_logs_created_at ON consultation_logs (created_at);
