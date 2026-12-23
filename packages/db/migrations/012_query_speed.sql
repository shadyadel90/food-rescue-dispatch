-- Lists and totals used to read every offer of an area and open its whole state to filter it.
-- Three facts they filter by now stand in columns that Postgres fills in from the state, so they cannot disagree with it.
ALTER TABLE offers
  -- A message that turned out to be a question is kept as an expired offer with nothing in it. No list or total counts it.
  ADD COLUMN counted boolean NOT NULL GENERATED ALWAYS AS (NOT coalesce(status = 'EXPIRED' AND state -> 'lines' = '[]' AND state -> 'draftLines' = '[]', false)) STORED,
  ADD COLUMN approved boolean NOT NULL GENERATED ALWAYS AS (state ->> 'approval' IS NOT NULL) STORED,
  ADD COLUMN volunteer_id text GENERATED ALWAYS AS (state -> 'claim' ->> 'volunteerId') STORED;

DROP INDEX offers_queue;
-- Newest first, page by page. The included columns are what row security and the totals look at, so totals never touch the table.
CREATE INDEX offers_newest ON offers (tenant_id, region_id, created_at DESC, id DESC) INCLUDE (country_code, org_path, status, counted);
-- The few that still need somebody. The list of closed states is CLOSED in packages/domain. A test compares the two.
CREATE INDEX offers_open ON offers (tenant_id, region_id, created_at DESC, id DESC) WHERE status NOT IN ('BLOCKED', 'DECLINED', 'RECEIVED', 'REJECTED', 'EXPIRED', 'CANCELLED');
CREATE INDEX offers_volunteer ON offers (volunteer_id, created_at DESC, id DESC) WHERE volunteer_id IS NOT NULL;
