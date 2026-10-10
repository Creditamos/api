UPDATE client_subclasses
SET allowed_person_types = ARRAY['CORPORATE']::text[]
WHERE code = '1.10';
