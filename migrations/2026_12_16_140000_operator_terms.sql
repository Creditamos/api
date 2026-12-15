-- F21 (D13): o operador assina o termo de confidencialidade a cada proposta
-- que assume, antes de ver os dados do cliente. A assinatura fica salva no
-- cadastro do operador e pode ser reaproveitada nas próximas propostas.
ALTER TABLE operators ADD COLUMN signature_key VARCHAR(255);

ALTER TABLE operators ADD COLUMN signature_updated_at TIMESTAMPTZ;

-- REVOKED: a proposta passou para outro operador antes da assinatura.
CREATE TABLE operator_term_acceptances (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    token VARCHAR(64) NOT NULL UNIQUE,
    operator_id UUID NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
    proposal_id UUID NOT NULL REFERENCES credit_proposals(id) ON DELETE CASCADE,
    phone VARCHAR(20),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED')),
    expires_at TIMESTAMPTZ NOT NULL,
    decided_at TIMESTAMPTZ,
    term_version VARCHAR(40),
    signature_key VARCHAR(255),
    signature_source VARCHAR(10) CHECK (signature_source IN ('new', 'saved')),
    ip VARCHAR(64),
    user_agent VARCHAR(300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_operator_term_acceptances_proposal_id ON operator_term_acceptances (proposal_id);

CREATE INDEX idx_operator_term_acceptances_operator_id ON operator_term_acceptances (operator_id);
