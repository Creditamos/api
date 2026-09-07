CREATE TABLE admin_sessions (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    admin_user_id UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    token_hash CHAR(64) UNIQUE NOT NULL,
    ip_address VARCHAR(45),
    user_agent VARCHAR(512),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    revoked_at TIMESTAMPTZ
);

CREATE INDEX idx_admin_sessions_admin_user_id ON admin_sessions (admin_user_id);
CREATE INDEX idx_admin_sessions_expires_at ON admin_sessions (expires_at);
