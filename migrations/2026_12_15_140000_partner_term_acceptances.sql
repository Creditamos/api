-- F08: aceite do termo do parceiro a cada indicação, assinado numa página
-- (como o do cliente). Guarda data, hora, telefone, IP, navegador, versão do
-- termo e a assinatura usada, e fica ligado à proposta criada no fim.
CREATE TABLE partner_term_acceptances (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    token VARCHAR(64) NOT NULL UNIQUE,
    partner_id UUID NOT NULL REFERENCES clients(id),
    phone VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),
    expires_at TIMESTAMPTZ NOT NULL,
    decided_at TIMESTAMPTZ,
    term_version VARCHAR(40),
    signature_key VARCHAR(255),
    signature_source VARCHAR(10) CHECK (signature_source IN ('new', 'saved')),
    ip VARCHAR(64),
    user_agent VARCHAR(300),
    proposal_id UUID REFERENCES credit_proposals(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_partner_term_acceptances_partner_id ON partner_term_acceptances (partner_id);
CREATE INDEX idx_partner_term_acceptances_proposal_id ON partner_term_acceptances (proposal_id);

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
        'OPERATOR_DECISION'
    ));
