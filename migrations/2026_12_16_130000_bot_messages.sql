-- F09: cada mensagem recebida e enviada pelo bot, como prova da indicação.
-- partner_term_id liga a mensagem à indicação (o termo do parceiro abre cada
-- indicação e depois fica ligado à proposta).
CREATE TABLE bot_messages (
    id UUID PRIMARY KEY,
    phone VARCHAR(20) NOT NULL,
    direction VARCHAR(3) NOT NULL CHECK (direction IN ('IN', 'OUT')),
    text TEXT NOT NULL,
    partner_term_id UUID REFERENCES partner_term_acceptances (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_bot_messages_partner_term ON bot_messages (partner_term_id, created_at);
CREATE INDEX idx_bot_messages_phone ON bot_messages (phone, created_at);
