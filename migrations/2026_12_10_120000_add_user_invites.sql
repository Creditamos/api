-- P29: convite de usuário por e-mail. O convidado entra como usuário sem senha
-- (password_hash nulo) e com um token de uso único. Ao aceitar o convite ele
-- define nome e senha. Só o hash SHA-256 do token fica no banco.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

ALTER TABLE users
  ADD COLUMN invite_token_hash varchar(64),
  ADD COLUMN invite_expires_at timestamptz,
  ADD COLUMN invited_at timestamptz,
  ADD CONSTRAINT uq_users_invite_token_hash UNIQUE (invite_token_hash);
