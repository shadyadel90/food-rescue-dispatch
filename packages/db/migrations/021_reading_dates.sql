-- What a reader made of a message is kept for 30 days. The facts that people confirmed, the results of the rules and the history stay.

ALTER TABLE extractions ADD COLUMN delete_after timestamptz;
UPDATE extractions SET delete_after = created_at + interval '30 days';
ALTER TABLE extractions ALTER COLUMN delete_after SET DEFAULT now() + interval '30 days', ALTER COLUMN delete_after SET NOT NULL,
  ADD CONSTRAINT kept_30_days CHECK (delete_after <= created_at + interval '30 days');
CREATE INDEX extractions_delete_after ON extractions (delete_after);

-- The one way to delete a reading. It takes nothing from the caller, and goes by the clock of the database.
CREATE FUNCTION delete_old_readings() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer;
BEGIN
  DELETE FROM extractions WHERE delete_after <= now();
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
REVOKE ALL ON FUNCTION delete_old_readings FROM PUBLIC;
GRANT EXECUTE ON FUNCTION delete_old_readings TO frd_timer;
