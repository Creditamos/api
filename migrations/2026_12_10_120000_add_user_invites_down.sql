-- Convites ainda não aceitos não têm senha e não cabem no NOT NULL de volta.
DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE password_hash IS NULL);
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE password_hash IS NULL);
DELETE FROM users WHERE password_hash IS NULL;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS uq_users_invite_token_hash,
  DROP COLUMN IF EXISTS invite_token_hash,
  DROP COLUMN IF EXISTS invite_expires_at,
  DROP COLUMN IF EXISTS invited_at;

ALTER TABLE users ALTER COLUMN password_hash SET NOT NULL;
