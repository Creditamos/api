CREATE TABLE bot_sessions (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    phone VARCHAR(20) UNIQUE NOT NULL,
    document_number VARCHAR(18),
    operator_id uuid NULL,
    current_step VARCHAR(40) CHECK (current_step IN (
        'IDLE',
        'WAITING_DOCUMENT',
        'PARTNER_CHOOSING_ACTION',
        'AWAITING_INDICATION_CPF',
        'AWAITING_INDICATION_NAME',
        'AWAITING_INDICATION_PHONE',
        'NEW_USER_CHOOSING_OPTION',
        'CLIENT_REGISTERING_NAME',
        'CLIENT_REGISTERING_PHONE',
        'CLIENT_REGISTERING_EMAIL',
        'CLIENT_REGISTERING_COMPANY',
        'WAITING_AMOUNT'
    )),
    temp_data JSONB,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_bot_sessions_current_step ON bot_sessions (current_step);
CREATE INDEX idx_bot_sessions_operator ON bot_sessions (operator_id);
CREATE INDEX idx_bot_sessions_expires_at ON bot_sessions (expires_at);