CREATE TABLE clients (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    code VARCHAR(20) NOT NULL,
    headquarters_id UUID REFERENCES clients(id),
    master_agent_id UUID REFERENCES clients(id),
    class_id UUID REFERENCES client_classes(id),
    subclass_id UUID REFERENCES client_subclasses(id),
    group_id UUID REFERENCES client_groups(id),
    subgroup_id UUID REFERENCES client_subgroups(id),
    person_type VARCHAR(20) CHECK (person_type IN ('INDIVIDUAL', 'CORPORATE')),
    document_number VARCHAR(18) NOT NULL,
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    email VARCHAR(255),
    bank_code VARCHAR(10),
    agency VARCHAR(10),
    account VARCHAR(20),
    account_digit VARCHAR(2),
    account_type VARCHAR(10) CHECK (account_type IN ('CHECKING', 'SAVINGS')),
    front_document_url VARCHAR(1024),
    back_document_url VARCHAR(1024),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_clients_code UNIQUE (code),
    CONSTRAINT uq_clients_document_number UNIQUE (document_number)
);

CREATE INDEX idx_clients_phone ON clients (phone);
CREATE INDEX idx_clients_email ON clients (email);
CREATE INDEX idx_clients_headquarters_id ON clients (headquarters_id);
CREATE INDEX idx_clients_master_agent_id ON clients (master_agent_id);
CREATE INDEX idx_clients_class_id ON clients (class_id);
CREATE INDEX idx_clients_subclass_id ON clients (subclass_id);
CREATE INDEX idx_clients_group_id ON clients (group_id);
CREATE INDEX idx_clients_subgroup_id ON clients (subgroup_id);