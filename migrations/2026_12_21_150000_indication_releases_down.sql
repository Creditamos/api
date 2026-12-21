DELETE FROM role_scopes WHERE scope_id IN (SELECT id FROM scopes WHERE name = 'clients:release');

DELETE FROM scopes WHERE name = 'clients:release';

DROP TABLE indication_releases;
