-- The service now takes every kind of food. The second lock learns which facts each kind needs.
-- It keeps its own copy of the few official numbers that can clear food with no review. The rule code reads them from the packs, and never from here.

CREATE TABLE food_kinds (item text PRIMARY KEY, kind text NOT NULL);
INSERT INTO food_kinds
  SELECT i, k FROM (VALUES
    ('dry_bakery', ARRAY['fino_roll', 'flatbread', 'loaf', 'bread_roll', 'bagel', 'plain_croissant', 'biscuit', 'plain_pate', 'scone']),
    ('prepared', ARRAY['cream_cake', 'filled_pastry', 'cooked_meal', 'sandwich', 'cut_produce']),
    ('produce', ARRAY['fruit', 'vegetables']), ('dairy', ARRAY['milk', 'dairy']), ('eggs', ARRAY['eggs']),
    ('raw_animal', ARRAY['raw_meat', 'raw_poultry', 'minced_meat', 'raw_fish']),
    ('shelf', ARRAY['packaged_food', 'drinks']), ('frozen', ARRAY['frozen_food']), ('other', ARRAY['other'])
  ) AS m(k, items), unnest(items) AS i;
GRANT SELECT ON food_kinds TO frd_rules;

/* True only where an official number in this country is met. NULL and false both mean that a dispatcher has to have reviewed the food. */
CREATE FUNCTION clears_by_rule(country text, kind text, l jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN country = 'EG' THEN false
    WHEN kind = 'produce' THEN country <> 'US'
    WHEN kind = 'shelf' THEN l -> 'packaged' = 'true'::jsonb AND jsonb_typeof(l -> 'printedDate') = 'object'
    WHEN country = 'GB' AND kind IN ('prepared', 'dairy') THEN l ->> 'keptAs' = 'chilled' AND (l ->> 'tempC')::numeric <= 8 AND (l ->> 'minutesOut')::numeric < 240 AND jsonb_typeof(l -> 'printedDate') = 'object'
    WHEN country = 'US' AND kind IN ('prepared', 'dairy', 'raw_animal') AND l ->> 'keptAs' = 'chilled' THEN (l ->> 'tempC')::numeric <= 5 AND (l ->> 'minutesOut')::numeric < 60 AND jsonb_typeof(l -> 'printedDate') = 'object'
    WHEN country = 'US' AND kind = 'prepared' AND l ->> 'keptAs' = 'hot' THEN (l ->> 'tempC')::numeric >= 57.2 AND (l ->> 'minutesOut')::numeric < 60
    WHEN country = 'US' AND kind = 'eggs' THEN l ->> 'keptAs' = 'chilled' AND (l ->> 'tempC')::numeric <= 7 AND (l ->> 'minutesOut')::numeric < 60 AND jsonb_typeof(l -> 'printedDate') = 'object'
    ELSE false
  END $$;

CREATE OR REPLACE FUNCTION guard_rule_result() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l jsonb; k text;
BEGIN
  IF NEW.decision = 'ALLOW' THEN
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.report -> 'lines') r WHERE r ->> 'decision' = 'ALLOW') THEN RAISE EXCEPTION 'ALLOW without an allowed line' USING ERRCODE = 'check_violation'; END IF;
    FOR l IN SELECT f FROM jsonb_array_elements(NEW.facts) f JOIN jsonb_array_elements(NEW.report -> 'lines') r ON r ->> 'lineId' = f ->> 'lineId' WHERE r ->> 'decision' = 'ALLOW' LOOP
      IF (l -> 'spoilage' = '[]'::jsonb AND jsonb_typeof(l -> 'allergens') = 'array' AND l -> 'servedBefore' = 'false'::jsonb AND l -> 'homeMade' = 'false'::jsonb
          AND l -> 'packagingDamaged' = 'false'::jsonb AND l -> 'leftUnattended' = 'false'::jsonb AND jsonb_typeof(l -> 'quantity') = 'number' AND (l ->> 'quantity')::numeric > 0) IS NOT TRUE THEN
        RAISE EXCEPTION 'line % does not have the facts an ALLOW needs', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
      SELECT kind INTO k FROM food_kinds WHERE item = l ->> 'itemCode';
      IF k IS NULL THEN RAISE EXCEPTION 'line % is not a food this service knows', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
      -- Bread that is filled or needs a fridge is prepared food. Facts that are missing count as that too.
      IF k = 'dry_bakery' AND (l -> 'fillings' = '[]'::jsonb AND l -> 'needsChilling' = 'false'::jsonb) IS NOT TRUE THEN k := 'prepared'; END IF;
      IF k = 'dry_bakery' THEN
        IF (jsonb_typeof(l -> 'bakedAt') = 'string') IS NOT TRUE THEN RAISE EXCEPTION 'line % does not have the facts an ALLOW needs', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
        CONTINUE;
      END IF;
      IF k NOT IN ('produce', 'shelf') AND (l ->> 'keptAs' IN ('room', 'chilled', 'frozen', 'hot') AND jsonb_typeof(l -> 'tempC') = 'number' AND jsonb_typeof(l -> 'tempAt') = 'string' AND jsonb_typeof(l -> 'minutesOut') = 'number') IS NOT TRUE THEN
        RAISE EXCEPTION 'line % has no temperature', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
      IF clears_by_rule(NEW.country_code, k, l) IS NOT TRUE AND (l -> 'review' -> 'ok' = 'true'::jsonb AND jsonb_typeof(l -> 'review' -> 'by') = 'string') IS NOT TRUE THEN
        RAISE EXCEPTION 'line % needs a review that nobody has made', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
