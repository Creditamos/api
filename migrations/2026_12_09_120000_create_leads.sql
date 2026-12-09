-- Contatos e cadastros enviados pelos formulários da landing (L17–L20).
CREATE TABLE leads (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    kind VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'NEW',
    person_type VARCHAR(20),
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(20) NOT NULL,
    document_number VARCHAR(20),
    message TEXT,
    fields JSONB NOT NULL DEFAULT '[]'::jsonb,
    documents JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_page VARCHAR(200),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_leads_kind CHECK (kind IN ('CONTACT', 'PARTNER', 'DEALER', 'FLEET', 'ASSOCIATION', 'FINANCING')),
    CONSTRAINT chk_leads_status CHECK (status IN ('NEW', 'IN_PROGRESS', 'DONE', 'DISCARDED')),
    CONSTRAINT chk_leads_person_type CHECK (person_type IS NULL OR person_type IN ('INDIVIDUAL', 'CORPORATE'))
);

CREATE INDEX idx_leads_kind ON leads (kind);
CREATE INDEX idx_leads_status ON leads (status);
CREATE INDEX idx_leads_created_at ON leads (created_at DESC);
