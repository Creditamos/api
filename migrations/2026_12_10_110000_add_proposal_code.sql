-- P48: código curto e único por proposta. Antes o painel mostrava o começo do
-- UUID v7, que é igual para propostas criadas no mesmo intervalo de horas.
-- As propostas existentes são numeradas pela ordem de criação.
ALTER TABLE credit_proposals ADD COLUMN code integer;

WITH numbered AS (
  SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM credit_proposals
)
UPDATE credit_proposals p SET code = numbered.n FROM numbered WHERE p.id = numbered.id;

CREATE SEQUENCE credit_proposals_code_seq OWNED BY credit_proposals.code;
SELECT setval('credit_proposals_code_seq', COALESCE((SELECT max(code) FROM credit_proposals), 0) + 1, false);

ALTER TABLE credit_proposals
  ALTER COLUMN code SET DEFAULT nextval('credit_proposals_code_seq'),
  ALTER COLUMN code SET NOT NULL,
  ADD CONSTRAINT uq_credit_proposals_code UNIQUE (code);
