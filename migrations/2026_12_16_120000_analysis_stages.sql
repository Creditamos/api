-- F16: etapas da análise (contrato enviado e crédito liberado) e avisos.
-- Os status novos não precisam de constraint: credit_proposals.status é texto.

ALTER TABLE credit_proposals ADD COLUMN approved_amount NUMERIC(15, 2);
ALTER TABLE credit_proposals ADD COLUMN pending_documents VARCHAR(1000);

-- Bot do operador: pede a lista de documentos e o valor aprovado.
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
        'AWAITING_TERM_ACCEPTANCE',
        'AWAITING_PARTNER_TERM',
        'CONFIRMATION',
        'OPERATOR_SELECT',
        'OPERATOR_DECISION',
        'OPERATOR_REJECT_REASON',
        'OPERATOR_DOCUMENTS',
        'OPERATOR_APPROVED_AMOUNT'
    ));
