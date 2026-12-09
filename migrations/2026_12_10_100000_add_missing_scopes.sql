-- P41: novos scopes para rotas que não tinham permissão própria (leads,
-- exclusão de propostas e gestão do WhatsApp). SUPER_ADMIN e ADMIN recebem
-- todos, mantendo o comportamento atual desses perfis.
INSERT INTO scopes (name, description) VALUES
  ('leads:read', 'Permite read em leads'),
  ('leads:update', 'Permite update em leads'),
  ('proposals:delete', 'Permite delete em proposals'),
  ('whatsapp:manage', 'Permite manage em whatsapp')
ON CONFLICT (name) DO NOTHING;

INSERT INTO role_scopes (role_id, scope_id)
SELECT r.id, s.id
FROM roles r
CROSS JOIN scopes s
WHERE r.name IN ('SUPER_ADMIN', 'ADMIN')
  AND s.name IN ('leads:read', 'leads:update', 'proposals:delete', 'whatsapp:manage')
ON CONFLICT (role_id, scope_id) DO NOTHING;
