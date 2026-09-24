CREATE TABLE bot_sessions (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    phone VARCHAR(20) UNIQUE NOT NULL,
    document_number VARCHAR(18),
    operator_id uuid NULL,
    current_step VARCHAR(40) CHECK (current_step IN (
        'IDLE',
        'AWAITING_LINK',
        'AWAITING_PERSON_TYPE',
        'AWAITING_NAME',
        'AWAITING_TRADE_NAME',
        'AWAITING_CLIENT_CNPJ',
        'AWAITING_RESPONSIBLE_NAME',
        'AWAITING_RESPONSIBLE_CPF',
        'AWAITING_RESPONSIBLE_PHONE',
        'AWAITING_RESPONSIBLE_EMAIL',
        'AWAITING_PRODUCT',
        'AWAITING_ASSET_TYPE',
        'AWAITING_LICENSE_PLATE',
        'AWAITING_AMOUNT',
        'AWAITING_DOWN_PAYMENT',
        'CONFIRMATION',
        'OPERATOR_SELECT',
        'OPERATOR_DECISION'
    )),
    temp_data JSONB,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_bot_sessions_current_step ON bot_sessions (current_step);
CREATE INDEX idx_bot_sessions_operator ON bot_sessions (operator_id);
CREATE INDEX idx_bot_sessions_expires_at ON bot_sessions (expires_at);