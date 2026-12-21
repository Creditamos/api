-- F55: o gestor libera um parceiro para indicar um CPF ou CNPJ já cadastrado.
-- Cada liberação vale para uma indicação.
CREATE TABLE indication_releases (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    partner_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    transferred BOOLEAN NOT NULL DEFAULT FALSE,
    previous_agent_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    released_by UUID REFERENCES users(id) ON DELETE SET NULL,
    proposal_id UUID REFERENCES credit_proposals(id) ON DELETE SET NULL,
    used_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX uq_indication_releases_open
    ON indication_releases (client_id, partner_id)
    WHERE used_at IS NULL AND cancelled_at IS NULL;

CREATE INDEX idx_indication_releases_partner_id ON indication_releases (partner_id);

INSERT INTO scopes (name, description) VALUES
  ('clients:release', 'Permite release em clients')
ON CONFLICT (name) DO NOTHING;

INSERT INTO role_scopes (role_id, scope_id)
SELECT r.id, s.id
FROM roles r
CROSS JOIN scopes s
WHERE r.name IN ('SUPER_ADMIN', 'ADMIN') AND s.name = 'clients:release'
ON CONFLICT (role_id, scope_id) DO NOTHING;
