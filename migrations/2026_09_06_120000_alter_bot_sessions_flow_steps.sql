ALTER TABLE bot_sessions
    ALTER COLUMN current_step TYPE VARCHAR(40);

ALTER TABLE bot_sessions
    DROP CONSTRAINT IF EXISTS bot_sessions_current_step_check;

ALTER TABLE bot_sessions
    ADD CONSTRAINT bot_sessions_current_step_check
    CHECK (current_step IN (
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
    ));

ALTER TABLE bot_sessions
    ADD COLUMN IF NOT EXISTS temp_data JSONB;

CREATE INDEX IF NOT EXISTS idx_bot_sessions_expires_at ON bot_sessions (expires_at);
