-- F24: cotação do Seguro Saúde (PDF) anexada pelo operador no painel.
-- O arquivo é privado (proposals/ não sai em /uploads), só pela rota da API.
ALTER TABLE credit_proposals ADD COLUMN quote_document_key VARCHAR(500);
ALTER TABLE credit_proposals ADD COLUMN quote_document_name VARCHAR(255);
ALTER TABLE credit_proposals ADD COLUMN quote_document_at TIMESTAMPTZ;
