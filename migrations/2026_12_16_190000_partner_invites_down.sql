DROP INDEX IF EXISTS leads_inviter_idx;
ALTER TABLE leads DROP COLUMN client_id;
ALTER TABLE leads DROP COLUMN inviter_id;
ALTER TABLE leads DROP COLUMN invite_link_id;
DROP TABLE partner_invite_events;
DROP TABLE partner_invite_links;
