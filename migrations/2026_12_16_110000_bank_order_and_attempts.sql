-- F17: ordem de preferencia dos bancos em cada linha de produto.
ALTER TABLE products ADD COLUMN line_priority INTEGER;
CREATE UNIQUE INDEX uq_products_line_priority ON products (subclass_id, line_priority)
    WHERE line_priority IS NOT NULL;

-- A ordem inicial segue a data de cadastro dos produtos de cada linha.
UPDATE products p
SET line_priority = ranked.position
FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY subclass_id ORDER BY created_at, code) AS position
    FROM products
    WHERE subclass_id IS NOT NULL
) ranked
WHERE p.id = ranked.id;

-- F17: a indicacao guarda a linha de produto. O banco e o produto do banco
-- sao escolhidos depois do aceite do cliente.
ALTER TABLE credit_proposals ADD COLUMN product_subclass_id UUID REFERENCES product_subclasses(id);

UPDATE credit_proposals cp
SET product_subclass_id = p.subclass_id
FROM products p
WHERE p.id = cp.product_id AND p.subclass_id IS NOT NULL;

-- F17: cada banco que recebeu a proposta, em ordem.
CREATE TABLE proposal_bank_attempts (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    proposal_id UUID NOT NULL REFERENCES credit_proposals(id) ON DELETE CASCADE,
    supplier_id UUID NOT NULL REFERENCES suppliers(id),
    product_id UUID NOT NULL REFERENCES products(id),
    operator_id UUID REFERENCES operators(id) ON DELETE SET NULL,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    decided_at TIMESTAMPTZ,
    decision VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    reason VARCHAR(30),
    reason_note VARCHAR(500),
    manual BOOLEAN NOT NULL DEFAULT FALSE,
    actor VARCHAR(255),
    CONSTRAINT proposal_bank_attempts_decision_check
        CHECK (decision IN ('PENDING', 'APPROVED', 'REJECTED', 'NO_RESPONSE', 'REPLACED', 'CLOSED')),
    CONSTRAINT proposal_bank_attempts_reason_check
        CHECK (reason IS NULL OR reason IN ('SCORE', 'INCOME', 'DOCUMENTS', 'BANK_POLICY', 'OTHER'))
);

CREATE INDEX idx_proposal_bank_attempts_proposal_id ON proposal_bank_attempts (proposal_id);
CREATE UNIQUE INDEX uq_proposal_bank_attempts_pending ON proposal_bank_attempts (proposal_id)
    WHERE decision = 'PENDING';

-- Propostas que ja estao com um banco entram como a primeira tentativa.
INSERT INTO proposal_bank_attempts (proposal_id, supplier_id, product_id, operator_id, sent_at, decided_at, decision)
SELECT cp.id, COALESCE(cp.supplier_id, p.supplier_id), cp.product_id, cp.operator_id,
       COALESCE(cp.accepted_at, cp.created_at),
       CASE WHEN cp.status IN ('APPROVED', 'REJECTED', 'CANCELLED') THEN cp.updated_at END,
       CASE cp.status
           WHEN 'APPROVED' THEN 'APPROVED'
           WHEN 'REJECTED' THEN 'REJECTED'
           WHEN 'CANCELLED' THEN 'CLOSED'
           ELSE 'PENDING'
       END
FROM credit_proposals cp
JOIN products p ON p.id = cp.product_id
WHERE cp.status IN ('AWAITING_OPERATOR', 'PENDING_INFO', 'REVIEW', 'APPROVED', 'REJECTED', 'CANCELLED')
  AND cp.accepted_at IS NOT NULL;

-- F17: o operador informa o motivo ao recusar.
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
        'OPERATOR_REJECT_REASON'
    ));
