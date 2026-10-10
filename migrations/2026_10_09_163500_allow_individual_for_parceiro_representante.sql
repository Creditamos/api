UPDATE client_subclasses
SET allowed_person_types = ARRAY['INDIVIDUAL', 'CORPORATE']::text[]
WHERE code = '1.10';
