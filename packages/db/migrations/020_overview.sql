-- Counts for the whole organisation, over its areas and countries. Row security stays as it is: the counts come out of one function,
-- which asks who is signed in, returns fixed columns, and holds no way back from a number to an offer or a person.

-- A practice area is never in the counts. No login of the API can set this.
ALTER TABLE org_nodes ADD COLUMN practice boolean NOT NULL DEFAULT false;

-- Who may see the counts. It is a right on an account and not a role. given_by is empty when the owner of the database gave it.
-- No login of the API can read or write the table. They can only call what is below.
CREATE TABLE overseers (person_id uuid PRIMARY KEY REFERENCES people, given_by uuid REFERENCES people, at timestamptz NOT NULL DEFAULT now());
ALTER TABLE overseers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON overseers FROM PUBLIC;

-- The organisation of the person signed in, if they have the right and an account that is open. Otherwise NULL.
CREATE FUNCTION overview_org() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p.tenant_id FROM people p JOIN overseers v ON v.person_id = p.id
  WHERE p.id = nullif(current_setting('app.user_id', true), '')::uuid AND in_scope(p.tenant_id, p.region_id, p.country_code) AND p.role <> 'applicant' AND p.closed_at IS NULL AND p.anonymized_at IS NULL
$$;

-- Offers that were made on these days, by the days of each city. `late` compares with what the timer waits for, and adds no limit of its own.
-- Refused: stopped by the rules, turned down by the places, or refused at the door. People served is empty where nobody wrote a number.
CREATE FUNCTION overview_counts(from_day date, to_day date, late timestamptz) RETURNS TABLE (country text, area text, source text, destination text, offers integer, delivered integer, refused integer, served integer, waiting integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH places AS MATERIALIZED (
    SELECT r.tenant_id, r.id, r.country_code, r.name, from_day::timestamp AT TIME ZONE r.time_zone AS since, (to_day + 1)::timestamp AT TIME ZONE r.time_zone AS until FROM regions r WHERE r.tenant_id = (SELECT overview_org())),
  made AS (
    SELECT o.region_id, o.country_code, o.org_path, o.source_id, o.destination_id, count(*) AS n, count(*) FILTER (WHERE o.status = 'RECEIVED') AS got,
      count(*) FILTER (WHERE o.status IN ('BLOCKED', 'DECLINED', 'REJECTED')) AS turned, sum(v.people) AS people
    FROM places r JOIN offers o ON o.tenant_id = r.tenant_id AND o.region_id = r.id AND o.country_code = r.country_code AND o.created_at >= r.since AND o.created_at < r.until AND o.counted
      LEFT JOIN LATERAL (SELECT x.people FROM served x WHERE x.offer_id = o.id AND o.status = 'RECEIVED' ORDER BY x.id DESC LIMIT 1) v ON true
    GROUP BY 1, 2, 3, 4, 5),
  -- Asked apart, because only the few open offers have to be opened for it.
  stuck AS (
    SELECT o.region_id, o.country_code, o.org_path, o.source_id, o.destination_id, count(*) AS n
    FROM places r JOIN offers o ON o.tenant_id = r.tenant_id AND o.region_id = r.id AND o.country_code = r.country_code AND o.created_at >= r.since AND o.created_at < r.until AND o.counted
    WHERE o.status NOT IN ('BLOCKED', 'DECLINED', 'RECEIVED', 'REJECTED', 'EXPIRED', 'CANCELLED') AND (o.due_at <= late OR o.state -> 'receiptOverdue' = 'true')
    GROUP BY 1, 2, 3, 4, 5)
  SELECT m.country_code, coalesce(a.code, r.name), s.name, d.name, m.n::integer, m.got::integer, m.turned::integer, m.people::integer, coalesce(w.n, 0)::integer
  FROM made m JOIN places r ON r.id = m.region_id AND r.country_code = m.country_code
    LEFT JOIN org_nodes a ON a.tenant_id = r.tenant_id AND a.path = m.org_path LEFT JOIN parties s ON s.id = m.source_id LEFT JOIN parties d ON d.id = m.destination_id
    LEFT JOIN stuck w ON w.region_id = m.region_id AND w.country_code = m.country_code AND w.org_path = m.org_path AND w.source_id IS NOT DISTINCT FROM m.source_id AND w.destination_id IS NOT DISTINCT FROM m.destination_id
  WHERE NOT EXISTS (SELECT 1 FROM org_nodes p WHERE p.tenant_id = r.tenant_id AND p.practice AND p.path @> m.org_path)
  ORDER BY 1, 2, 3, 4
$$;

-- Gives the right to somebody of the same organisation, or takes it back. Only for somebody who has it. False means that there is no such account.
CREATE FUNCTION set_overview(who uuid, allowed boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE org uuid := overview_org(); me uuid := nullif(current_setting('app.user_id', true), '')::uuid; p people; mine people;
BEGIN
  IF org IS NULL THEN RAISE EXCEPTION 'only somebody with the overview gives it' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO p FROM people x WHERE x.id = who AND x.tenant_id = org AND x.role <> 'applicant' AND x.closed_at IS NULL AND x.anonymized_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  IF allowed IS TRUE THEN INSERT INTO overseers VALUES (who, me, now()) ON CONFLICT DO NOTHING; ELSE DELETE FROM overseers v WHERE v.person_id = who; END IF;
  IF FOUND THEN
    SELECT * INTO mine FROM people x WHERE x.id = me;
    PERFORM audit_append(p.tenant_id, p.region_id, p.country_code, CASE WHEN allowed IS TRUE THEN 'overview_given' ELSE 'overview_taken' END, 'human', mine.role, me, NULL, jsonb_build_object('person', who, 'branch', p.org_path));
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION overview_org, overview_counts, set_overview FROM PUBLIC;
GRANT EXECUTE ON FUNCTION overview_org, overview_counts, set_overview TO frd_app;

-- An admin can set the password of anybody in their area, and could then sign in as them. So a password from somebody else ends the right,
-- unless that somebody has it too. Otherwise an admin of one area could take it.
CREATE FUNCTION overview_password() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me uuid := nullif(current_setting('app.user_id', true), '')::uuid;
BEGIN
  IF me IS NULL OR me = NEW.id OR overview_org() IS NOT NULL THEN RETURN NULL; END IF;
  DELETE FROM overseers v WHERE v.person_id = NEW.id;
  IF FOUND THEN PERFORM audit_append(NEW.tenant_id, NEW.region_id, NEW.country_code, 'overview_taken', 'human', (SELECT x.role FROM people x WHERE x.id = me), me, NULL, jsonb_build_object('person', NEW.id, 'branch', NEW.org_path)); END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER overview_password AFTER UPDATE ON people FOR EACH ROW WHEN (OLD.password_hash IS DISTINCT FROM NEW.password_hash) EXECUTE FUNCTION overview_password();
