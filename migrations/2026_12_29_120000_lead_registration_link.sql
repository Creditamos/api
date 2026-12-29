-- F59/F60: o contato do Link 1 aprovado sem CPF recebe o Link 2 pelo WhatsApp
-- e o parceiro só é criado quando o Link 2 volta preenchido
ALTER TABLE leads
    ADD COLUMN registration_token VARCHAR(64),
    ADD COLUMN registration_approval JSONB,
    ADD COLUMN registration_sent_at TIMESTAMPTZ,
    ADD COLUMN registration_completed_at TIMESTAMPTZ;

CREATE UNIQUE INDEX uq_leads_registration_token ON leads (registration_token)
    WHERE registration_token IS NOT NULL;
