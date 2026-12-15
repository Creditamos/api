-- F23: linhas de produto (subclasses de produto, ex. CDC e Refinanciamento
-- Veículo) que cada parceiro pode indicar. O banco não entra aqui, ele é
-- escolhido depois do aceite do cliente (F17).
CREATE TABLE client_product_lines (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    product_subclass_id UUID NOT NULL REFERENCES product_subclasses(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_client_product_lines UNIQUE (client_id, product_subclass_id)
);

CREATE INDEX idx_client_product_lines_client_id ON client_product_lines (client_id);

-- Os parceiros que já existem continuam indicando o que o bot oferece hoje:
-- CDC (1.1) e Refinanciamento Veículo (1.7).
INSERT INTO client_product_lines (client_id, product_subclass_id)
SELECT c.id, ps.id
FROM clients c
LEFT JOIN client_classes cc ON cc.id = c.class_id
LEFT JOIN client_subclasses cs ON cs.id = c.subclass_id
CROSS JOIN product_subclasses ps
WHERE (cc.code = '2' OR cs.code = '1.11')
  AND ps.code IN ('1.1', '1.7')
ON CONFLICT DO NOTHING;
