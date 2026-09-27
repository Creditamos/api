-- O bot de WhatsApp deixou de perguntar o produto ao parceiro. A proposta passa
-- a ser criada sem `product_id`, e o roteamento para o operador regional passa
-- a usar `supplier_id` diretamente em `credit_proposals`.
ALTER TABLE credit_proposals ALTER COLUMN product_id DROP NOT NULL;

ALTER TABLE credit_proposals
    ADD COLUMN supplier_id UUID NULL REFERENCES suppliers(id);

CREATE INDEX idx_credit_proposals_supplier_id ON credit_proposals (supplier_id);

-- Backfill: propostas existentes herdam o supplier do produto vinculado.
UPDATE credit_proposals
SET supplier_id = products.supplier_id
FROM products
WHERE credit_proposals.product_id = products.id
  AND credit_proposals.supplier_id IS NULL;

-- O passo AWAITING_PRODUCT saiu do fluxo do bot.
ALTER TABLE bot_sessions DROP CONSTRAINT bot_sessions_current_step_check;

ALTER TABLE bot_sessions ADD CONSTRAINT bot_sessions_current_step_check
    CHECK (current_step IN (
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
        'AWAITING_ASSET_TYPE',
        'AWAITING_LICENSE_PLATE',
        'AWAITING_AMOUNT',
        'AWAITING_DOWN_PAYMENT',
        'CONFIRMATION',
        'OPERATOR_SELECT',
        'OPERATOR_DECISION'
    ));

-- Sessões presas no passo removido voltam para o início do cadastro.
UPDATE bot_sessions
SET current_step = 'AWAITING_RESPONSIBLE_EMAIL'
WHERE current_step = 'AWAITING_PRODUCT';
