-- F52: no Refinanciamento, o bot pede a foto ou o PDF do documento do veículo
-- (passo AWAITING_VEHICLE_DOCUMENT), e os arquivos ficam na proposta.
ALTER TABLE credit_proposals ADD COLUMN vehicle_documents JSONB;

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
        'AWAITING_VEHICLE_PAID',
        'AWAITING_VEHICLE_DOCUMENT',
        'AWAITING_VEHICLE_OWNER',
        'AWAITING_LICENSE_PLATE',
        'AWAITING_VEHICLE_MODEL',
        'AWAITING_VEHICLE_YEAR',
        'AWAITING_VEHICLE_VALUE',
        'AWAITING_AMOUNT',
        'AWAITING_DOWN_PAYMENT',
        'AWAITING_QUESTIONNAIRE',
        'AWAITING_BANK_CODE',
        'AWAITING_AGENCY',
        'AWAITING_ACCOUNT',
        'AWAITING_TERM_ACCEPTANCE',
        'AWAITING_PARTNER_TERM',
        'CONFIRMATION',
        'AWAITING_CORRECTION_FIELD',
        'OPERATOR_SELECT',
        'OPERATOR_DECISION',
        'OPERATOR_REJECT_REASON',
        'OPERATOR_DOCUMENTS',
        'OPERATOR_APPROVED_AMOUNT'
    ));

-- F54: tentativa de indicar um CPF ou CNPJ já cadastrado.
ALTER TABLE consultation_logs DROP CONSTRAINT consultation_logs_outcome_check;

ALTER TABLE consultation_logs ADD CONSTRAINT consultation_logs_outcome_check
    CHECK (outcome IN ('GRANTED', 'DENIED', 'NOT_FOUND', 'INVALID', 'REST_LOOKUP', 'DUPLICATE'));
