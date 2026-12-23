CREATE TABLE offers (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, org_path ltree NOT NULL,
  client_key text NOT NULL, status text NOT NULL, facts_version integer NOT NULL DEFAULT 0, row_version integer NOT NULL DEFAULT 1,
  state jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, client_key), UNIQUE (id, tenant_id, region_id, country_code),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE INDEX offers_queue ON offers (tenant_id, region_id, status, updated_at);

CREATE TABLE rule_results (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id uuid NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  facts_version integer NOT NULL, facts jsonb NOT NULL, decision text NOT NULL CHECK (decision IN ('ALLOW', 'HOLD', 'BLOCK')),
  report jsonb NOT NULL, pack_id text NOT NULL, pack_version text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (offer_id, facts_version), FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code)
);
CREATE TABLE approvals (
  offer_id uuid NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  facts_version integer NOT NULL, dispatcher_id uuid NOT NULL REFERENCES people, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (offer_id, facts_version), FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code)
);
CREATE TABLE offer_events (
  offer_id uuid NOT NULL, seq integer NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  at timestamptz NOT NULL, type text NOT NULL, from_status text NOT NULL, to_status text NOT NULL,
  actor_kind text NOT NULL CHECK (actor_kind IN ('human', 'system', 'model')), actor jsonb NOT NULL,
  attribution text NOT NULL CHECK (attribution IN ('HUMAN', 'SYSTEM', 'AI_AGENT', 'AI_AGENT_ASSISTED')), detail jsonb NOT NULL,
  PRIMARY KEY (offer_id, seq), FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code),
  -- A model can appear in the history only as a reader.
  CHECK (actor_kind <> 'model' OR type IN ('extraction_recorded', 'warning_raised'))
);
CREATE TABLE extractions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  offer_id uuid NOT NULL, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('mock', 'live', 'mixed', 'none')), prompt_version text NOT NULL, extraction jsonb, trace jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (offer_id, tenant_id, region_id, country_code) REFERENCES offers (id, tenant_id, region_id, country_code)
);
CREATE TABLE llm_costs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, day date NOT NULL,
  micro_usd bigint NOT NULL CHECK (micro_usd >= 0), simulated boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE INDEX llm_costs_day ON llm_costs (tenant_id, day);
CREATE TABLE media_objects (
  id uuid PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL, offer_id uuid,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'), bucket text NOT NULL, storage_key text NOT NULL, mime text NOT NULL, bytes integer NOT NULL CHECK (bytes > 0),
  state text NOT NULL DEFAULT 'QUARANTINED' CHECK (state IN ('QUARANTINED', 'CLEAN', 'REJECTED', 'DELETED')), blurhash text, delete_after date NOT NULL,
  UNIQUE (tenant_id, region_id, sha256), FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant_id uuid NOT NULL, region_id uuid NOT NULL, country_code text NOT NULL,
  queue text NOT NULL, collapse_key text NOT NULL, person_id uuid, body jsonb NOT NULL, state text NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING', 'SENT', 'SUPPRESSED', 'FAILED')),
  FOREIGN KEY (tenant_id, region_id, country_code) REFERENCES regions
);
