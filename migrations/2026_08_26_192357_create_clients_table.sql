CREATE TABLE clients (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    headquarters_id UUID REFERENCES clients(id),
    master_agent_id UUID REFERENCES clients(id),
    category VARCHAR(50) NOT NULL,
    subcategory VARCHAR(50),
    person_type VARCHAR(20) CHECK (person_type IN ('INDIVIDUAL', 'CORPORATE')),
    document_number VARCHAR(18) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    bank_code VARCHAR(10),
    agency VARCHAR(10),
    account VARCHAR(20),
    account_digit VARCHAR(2),
    account_type VARCHAR(10) CHECK (account_type IN ('CHECKING', 'SAVINGS')),
    front_document_url VARCHAR(1024),
    back_document_url VARCHAR(1024),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_clients_document_number ON clients (document_number);
CREATE INDEX idx_clients_phone ON clients (phone);
CREATE INDEX idx_clients_headquarters_id ON clients (headquarters_id);
CREATE INDEX idx_clients_master_agent_id ON clients (master_agent_id);
