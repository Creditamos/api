-- Assinatura desenhada pelo cliente na página de aceite (L22).
-- clients.signature_key: última assinatura do cliente, reaproveitada nos próximos aceites.
-- credit_proposals.acceptance_signature_key: a imagem usada naquele aceite.
ALTER TABLE clients ADD COLUMN signature_key VARCHAR(255);
ALTER TABLE clients ADD COLUMN signature_updated_at TIMESTAMPTZ;
ALTER TABLE credit_proposals ADD COLUMN acceptance_signature_key VARCHAR(255);
