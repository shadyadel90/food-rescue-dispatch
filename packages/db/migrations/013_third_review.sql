-- What the third AI review found in the database.
CREATE OR REPLACE FUNCTION audit_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := nullif(current_setting('app.user_id', true), '')::uuid; my_role text; act text; d jsonb; a jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END; b jsonb := to_jsonb(NEW);
BEGIN
  SELECT p.role INTO my_role FROM people p WHERE p.id = me;
  IF my_role IS NULL THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'people' THEN
    d := jsonb_build_object('person', NEW.id);
    IF TG_OP = 'INSERT' THEN act := 'person_added'; d := d || jsonb_build_object('role', b -> 'role', 'branch', b -> 'org_path');
    ELSIF a -> 'closed_at' <> b -> 'closed_at' THEN act := CASE WHEN b ->> 'closed_at' IS NULL THEN 'account_opened' ELSE 'account_closed' END;
    ELSIF a -> 'anonymized_at' <> b -> 'anonymized_at' THEN act := 'person_removed';
    ELSIF a -> 'password_hash' <> b -> 'password_hash' THEN act := 'password_set';
    ELSE act := 'person_changed'; END IF;
    -- One request can close, promote and move someone. The entry says all of it, whatever it is called.
    IF TG_OP = 'UPDATE' THEN d := d || jsonb_build_object('changed', (SELECT coalesce(jsonb_object_agg(k, jsonb_build_array(a -> k, b -> k)), '{}') FROM unnest(ARRAY['role', 'org_path']) k WHERE a -> k <> b -> k), 'fields', (SELECT coalesce(jsonb_agg(k), '[]') FROM unnest(ARRAY['display_name', 'login', 'phone_e164']) k WHERE a -> k <> b -> k)); END IF;
  ELSIF TG_TABLE_NAME = 'org_nodes' THEN act := 'branch_added'; d := jsonb_build_object('branch', b -> 'path');
  ELSE
    act := CASE WHEN TG_OP = 'INSERT' THEN 'party_added' ELSE 'party_changed' END;
    d := jsonb_build_object('party', b -> 'id', 'branch', b -> 'org_path') || CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('changed', (SELECT coalesce(jsonb_object_agg(k, jsonb_build_array(a -> k, b -> k)), '{}') FROM unnest(ARRAY['nonprofit', 'closes_local']) k WHERE a -> k <> b -> k), 'fields', (SELECT coalesce(jsonb_agg(k), '[]') FROM unnest(ARRAY['name', 'lat', 'lng']) k WHERE a -> k <> b -> k)) ELSE '{}' END;
  END IF;
  PERFORM audit_append((b ->> 'tenant_id')::uuid, (b ->> 'region_id')::uuid, b ->> 'country_code', act, 'human', my_role, me, NULL, d);
  RETURN NULL;
END $$;

-- A message whose reader failed used to vanish like one that was never an offer. Now only the second kind is left out.
DROP INDEX offers_newest;
ALTER TABLE offers DROP COLUMN counted;
ALTER TABLE offers ADD COLUMN counted boolean NOT NULL GENERATED ALWAYS AS (state -> 'notOffer' IS NULL) STORED;
CREATE INDEX offers_newest ON offers (tenant_id, region_id, created_at DESC, id DESC) INCLUDE (country_code, org_path, status, counted);
