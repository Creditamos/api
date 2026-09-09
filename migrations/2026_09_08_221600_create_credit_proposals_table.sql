CREATE TABLE credit_proposals (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    client_id UUID NOT NULL REFERENCES clients(id),
    product_id UUID NOT NULL REFERENCES products(id),
    operator_id UUID REFERENCES operators(id),
    requested_amount DECIMAL(15,2) NOT NULL,
    pre_approved_limit DECIMAL(15,2),
    external_key VARCHAR(64),
    status VARCHAR(50) DEFAULT 'PENDING',
    CONSTRAINT uq_credit_proposals_external_key UNIQUE (external_key),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_credit_proposals_client_id ON credit_proposals (client_id);
CREATE INDEX idx_credit_proposals_product_id ON credit_proposals (product_id);
CREATE INDEX idx_credit_proposals_operator_id ON credit_proposals (operator_id);
CREATE INDEX idx_credit_proposals_status ON credit_proposals (status);