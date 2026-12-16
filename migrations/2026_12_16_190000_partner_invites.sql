-- F30 e F31: link de convite de cada parceiro e o da Creditamos (partner_id nulo).
-- Renovar o link revoga o anterior, que continua contando acessos como expirado.
CREATE TABLE partner_invite_links (
  id UUID PRIMARY KEY,
  partner_id UUID REFERENCES clients(id) ON DELETE CASCADE,
  token VARCHAR(40) NOT NULL UNIQUE,
  status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED')),
  created_by VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TIMESTAMPTZ
);
CREATE INDEX partner_invite_links_partner_idx ON partner_invite_links (partner_id);
CREATE UNIQUE INDEX partner_invite_links_active_idx ON partner_invite_links (COALESCE(partner_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE status = 'ACTIVE';

-- Cada abertura da página do convite e cada cadastro enviado por ele.
CREATE TABLE partner_invite_events (
  id UUID PRIMARY KEY,
  link_id UUID NOT NULL REFERENCES partner_invite_links(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL CHECK (type IN ('OPEN', 'EXPIRED_OPEN', 'SIGNUP')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX partner_invite_events_link_idx ON partner_invite_events (link_id, type);

-- O contato guarda o link, quem convidou e o cliente criado na aprovação.
ALTER TABLE leads ADD COLUMN invite_link_id UUID REFERENCES partner_invite_links(id) ON DELETE SET NULL;
ALTER TABLE leads ADD COLUMN inviter_id UUID REFERENCES clients(id) ON DELETE SET NULL;
ALTER TABLE leads ADD COLUMN client_id UUID REFERENCES clients(id) ON DELETE SET NULL;
CREATE INDEX leads_inviter_idx ON leads (inviter_id);
