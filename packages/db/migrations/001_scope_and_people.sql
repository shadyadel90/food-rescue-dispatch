CREATE EXTENSION IF NOT EXISTS ltree;

-- Three login roles, none of which owns a table or can bypass row security.
--   frd_app    the API acting for a signed-in person
--   frd_rules  the only role that may record a rule result
--   frd_ai     the model path: it may add an extraction or a cost row, and nothing else
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frd_app') THEN CREATE ROLE frd_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frd_rules') THEN CREATE ROLE frd_rules LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frd_ai') THEN CREATE ROLE frd_ai LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF;
END $$;

-- Who is asking. Set for one transaction. When it is not set, every comparison is NULL and no row is visible.
CREATE FUNCTION in_scope(t uuid, r uuid, c text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT t = nullif(current_setting('app.tenant_id', true), '')::uuid
     AND r = nullif(current_setting('app.region_id', true), '')::uuid
     AND c = nullif(current_setting('app.country_code', true), '')
$$;
CREATE FUNCTION in_org(p ltree) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.org_path', true), '')::ltree @> p
$$;

CREATE TABLE tenants (
  id uuid PRIMARY KEY, name text NOT NULL
);
CREATE TABLE regions (
  id uuid NOT NULL, tenant_id uuid NOT NULL REFERENCES tenants, country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  name text NOT NULL, time_zone text NOT NULL, locale text NOT NULL,
  residency text NOT NULL CHECK (residency IN ('eu-central', 'me-central', 'us-east')),
  PRIMARY KEY (tenant_id, id, country_code)
);
-- Country, region, city and branch as one path, such as eg.alexandria.sidi_gaber.
CREATE TABLE org_nodes (
  tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, path ltree NOT NULL, name text NOT NULL,
  PRIMARY KEY (tenant_id, path), FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE TABLE people (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, org_path ltree NOT NULL,
  role text NOT NULL CHECK (role IN ('donor', 'dispatcher', 'volunteer', 'charity', 'admin')),
  login text, display_name text NOT NULL, phone_e164 text CHECK (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'), password_hash text, anonymized_at timestamptz,
  UNIQUE (tenant_id, login), FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE TABLE parties (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, org_path ltree NOT NULL,
  kind text NOT NULL CHECK (kind IN ('donor', 'receiver')), name text NOT NULL,
  lat double precision NOT NULL, lng double precision NOT NULL,
  cell_scheme text NOT NULL DEFAULT 'fixed' CHECK (cell_scheme IN ('fixed', 'h3')), cell text NOT NULL, cell_resolution smallint NOT NULL DEFAULT 0,
  nonprofit boolean, closes_local time, currency text CHECK (currency ~ '^[A-Z]{3}$'),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE INDEX parties_cell ON parties (tenant_id, region_id, cell_scheme, cell);

-- People are anonymised, never deleted, so the food trail still has its events.
CREATE FUNCTION anonymize_person(p uuid) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  UPDATE people SET login = NULL, display_name = 'Removed person', phone_e164 = NULL, password_hash = NULL, anonymized_at = now() WHERE id = p AND anonymized_at IS NULL;
  RETURN FOUND;
END $$;
