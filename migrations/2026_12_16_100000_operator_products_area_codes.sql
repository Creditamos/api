-- F05: produtos do banco que cada operador atende.
CREATE TABLE operator_products (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    operator_id UUID NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_operator_products UNIQUE (operator_id, product_id)
);

CREATE INDEX idx_operator_products_product_id ON operator_products (product_id);

-- F06: DDDs que cada operador atende.
CREATE TABLE operator_area_codes (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    operator_id UUID NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
    area_code CHAR(2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_operator_area_codes UNIQUE (operator_id, area_code),
    CONSTRAINT operator_area_codes_area_code_check CHECK (area_code ~ '^[1-9][1-9]$')
);

CREATE INDEX idx_operator_area_codes_area_code ON operator_area_codes (area_code);

-- D01: no maximo um operador padrao por banco.
ALTER TABLE operators ADD COLUMN is_default BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX uq_operators_default_per_supplier ON operators (supplier_id) WHERE is_default;

-- F07 (D02): quando o operador recebeu a ultima proposta, para o rodizio no empate.
ALTER TABLE operators ADD COLUMN last_assigned_at TIMESTAMPTZ;

-- Os operadores que ja existem continuam atendendo todos os produtos do banco deles.
INSERT INTO operator_products (operator_id, product_id)
SELECT o.id, p.id
FROM operators o
JOIN products p ON p.supplier_id = o.supplier_id
ON CONFLICT DO NOTHING;

-- Ate os DDDs serem cadastrados, cada banco segue com o operador que recebe
-- hoje como padrao: o primeiro ativo com regiao preenchida, ou o primeiro
-- ativo, pelo codigo.
UPDATE operators o
SET is_default = TRUE
FROM (
    SELECT DISTINCT ON (supplier_id) id
    FROM operators
    WHERE is_active
    ORDER BY supplier_id, (region IS NULL OR region = ''), code
) picked
WHERE o.id = picked.id;
