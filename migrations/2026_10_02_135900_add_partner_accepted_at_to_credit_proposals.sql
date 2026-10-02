-- Adiciona a coluna partner_accepted_at que faltou na migration de parceiros
ALTER TABLE credit_proposals ADD COLUMN partner_accepted_at TIMESTAMPTZ;
