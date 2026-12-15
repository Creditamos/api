-- F14 (D07): trilha própria do Refinanciamento, só para veículos quitados.
-- A proposta guarda as respostas novas: quitado, titularidade, marca e
-- modelo, ano de fabricação e valor estimado do veículo (o valor pedido
-- continua em requested_amount).
ALTER TABLE credit_proposals ADD COLUMN vehicle_paid_off BOOLEAN;

ALTER TABLE credit_proposals ADD COLUMN vehicle_owner VARCHAR(20)
    CHECK (vehicle_owner IN ('CLIENT', 'RELATIVE'));

ALTER TABLE credit_proposals ADD COLUMN vehicle_model VARCHAR(120);

ALTER TABLE credit_proposals ADD COLUMN vehicle_year SMALLINT;

ALTER TABLE credit_proposals ADD COLUMN vehicle_value NUMERIC(15, 2);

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
