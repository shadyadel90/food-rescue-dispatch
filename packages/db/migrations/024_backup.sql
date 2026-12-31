-- 023 let an owner that is no superuser read the tables that its functions need. Two were left out, because no function reads them.
-- A backup reads every table, and Postgres would leave their rows out without a word.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['llm_costs', 'media_objects'] LOOP
    EXECUTE format('CREATE POLICY owner_reads ON %I FOR SELECT TO CURRENT_USER USING (true)', t); END LOOP;
END $$;
