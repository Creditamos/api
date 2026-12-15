UPDATE bot_sessions SET current_step = 'IDLE', temp_data = NULL
    WHERE current_step IN ('AWAITING_VEHICLE_PAID', 'AWAITING_VEHICLE_OWNER', 'AWAITING_VEHICLE_MODEL', 'AWAITING_VEHICLE_YEAR', 'AWAITING_VEHICLE_VALUE');

ALTER TABLE bot_sessions DROP CONSTRAINT bot_sessions_current_step_check;

ALTER TABLE bot_sessions ADD CONSTRAINT bot_sessions_current_step_check
    CHECK (current_step IN (
        'IDLE',
        'AWAITING_LINK',
        'AWAITING_PRODUCT',
        'AWAITING_PERSON_TYPE',
        'AWAITING_NAME',
        'AWAITING_TRADE_NAME',
        'AWAITING_CLIENT_CNPJ',
        'AWAITING_COMPANY_CONFIRMATION',
        'AWAITING_RESPONSIBLE_NAME',
        'AWAITING_RESPONSIBLE_CPF',
        'AWAITING_BIRTH_DATE',
        'AWAITING_RESPONSIBLE_PHONE',
        'AWAITING_RESPONSIBLE_EMAIL',
        'AWAITING_ASSET_TYPE',
        'AWAITING_LICENSE_PLATE',
        'AWAITING_AMOUNT',
        'AWAITING_DOWN_PAYMENT',
        'AWAITING_BANK_CODE',
        'AWAITING_AGENCY',
        'AWAITING_ACCOUNT',
        'AWAITING_TERM_ACCEPTANCE',
        'AWAITING_PARTNER_TERM',
        'CONFIRMATION',
        'OPERATOR_SELECT',
        'OPERATOR_DECISION',
        'OPERATOR_REJECT_REASON',
        'OPERATOR_DOCUMENTS',
        'OPERATOR_APPROVED_AMOUNT'
    ));

ALTER TABLE credit_proposals DROP COLUMN vehicle_value;

ALTER TABLE credit_proposals DROP COLUMN vehicle_year;

ALTER TABLE credit_proposals DROP COLUMN vehicle_model;

ALTER TABLE credit_proposals DROP COLUMN vehicle_owner;

ALTER TABLE credit_proposals DROP COLUMN vehicle_paid_off;
