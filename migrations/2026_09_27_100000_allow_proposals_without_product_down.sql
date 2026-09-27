UPDATE bot_sessions
SET current_step = 'AWAITING_RESPONSIBLE_EMAIL'
WHERE current_step = 'AWAITING_ASSET_TYPE';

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
        'AWAITING_PRODUCT',
        'AWAITING_ASSET_TYPE',
        'AWAITING_LICENSE_PLATE',
        'AWAITING_AMOUNT',
        'AWAITING_DOWN_PAYMENT',
        'CONFIRMATION',
        'OPERATOR_SELECT',
        'OPERATOR_DECISION'
    ));

-- Recupera um produto do mesmo supplier para as propostas criadas pelo bot.
UPDATE credit_proposals
SET product_id = (
    SELECT products.id
    FROM products
    WHERE products.supplier_id = credit_proposals.supplier_id
    ORDER BY products.code ASC
    LIMIT 1
)
WHERE product_id IS NULL
  AND supplier_id IS NOT NULL;

DROP INDEX IF EXISTS idx_credit_proposals_supplier_id;
ALTER TABLE credit_proposals DROP COLUMN supplier_id;

ALTER TABLE credit_proposals ALTER COLUMN product_id SET NOT NULL;
