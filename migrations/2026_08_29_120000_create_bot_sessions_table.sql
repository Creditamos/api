CREATE TABLE bot_sessions (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    phone VARCHAR(20) UNIQUE NOT NULL,
    document_number VARCHAR(18),
    current_step VARCHAR(20) CHECK (current_step IN ('IDLE', 'WAITING_DOCUMENT', 'WAITING_AMOUNT')),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_bot_sessions_phone ON bot_sessions (phone);
CREATE INDEX idx_bot_sessions_current_step ON bot_sessions (current_step);
