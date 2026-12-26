-- Tries to sign in, counted before the password is checked. The key is a hash that the API makes, so no login stands here:
-- people type a password into the wrong field. No login of the database can read the table. They can only call what is below.
CREATE TABLE sign_in_tries (key bytea PRIMARY KEY CHECK (length(key) = 32), n integer NOT NULL, until timestamptz NOT NULL);
CREATE INDEX sign_in_tries_until ON sign_in_tries (until);
ALTER TABLE sign_in_tries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sign_in_tries FROM PUBLIC;

-- Takes one try, or says that none is left. Requests that arrive together wait for each other on the row, so no two take the same try.
-- A refused request does not make the wait longer.
CREATE FUNCTION take_sign_in_try(k bytea, at timestamptz, most integer, wait interval) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM sign_in_tries WHERE key IN (SELECT key FROM sign_in_tries WHERE until <= at AND key <> k ORDER BY until LIMIT 100 FOR UPDATE SKIP LOCKED);
  INSERT INTO sign_in_tries AS t VALUES (k, 1, at + wait)
  ON CONFLICT (key) DO UPDATE SET n = CASE WHEN t.until <= at THEN 1 ELSE t.n + 1 END, until = at + wait WHERE t.until <= at OR t.n < most;
  RETURN FOUND;
END $$;
-- The right password clears the count. A try whose password was never checked is given back.
CREATE FUNCTION end_sign_in_try(k bytea, signed_in boolean) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DELETE FROM sign_in_tries WHERE key = k AND (signed_in OR n <= 1);
  UPDATE sign_in_tries SET n = n - 1 WHERE key = k AND NOT signed_in;
$$;
REVOKE ALL ON FUNCTION take_sign_in_try, end_sign_in_try FROM PUBLIC;
GRANT EXECUTE ON FUNCTION take_sign_in_try, end_sign_in_try TO frd_app;
