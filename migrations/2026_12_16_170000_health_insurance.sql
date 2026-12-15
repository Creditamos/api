-- F24 (D15): Seguro Saúde. Perguntas por produto num passo só do bot
-- (AWAITING_QUESTIONNAIRE), e as respostas do Seguro Saúde ficam na proposta.
ALTER TABLE credit_proposals ADD COLUMN health_quote JSONB;

-- Linha do Seguro Saúde (classe 2, Seguros), se ainda não existir.
INSERT INTO product_classes (code, name)
    SELECT '2', 'Seguros'
    WHERE NOT EXISTS (SELECT 1 FROM product_classes WHERE code = '2');

INSERT INTO product_subclasses (class_id, code, name)
    SELECT id, '2.1', 'Seguro Saúde' FROM product_classes WHERE code = '2'
    AND NOT EXISTS (SELECT 1 FROM product_subclasses WHERE code = '2.1');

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
        'OPERATOR_SELECT',
        'OPERATOR_DECISION',
        'OPERATOR_REJECT_REASON',
        'OPERATOR_DOCUMENTS',
        'OPERATOR_APPROVED_AMOUNT'
    ));
