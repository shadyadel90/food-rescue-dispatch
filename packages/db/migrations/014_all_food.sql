-- The service takes more than baked goods, and each kind of food has its own hardest facts.
-- The numbers here are the loosest of any country: 8 degrees or less in a fridge, 60 or more when hot. The rules hold each country to its own.
-- An item this list does not know is refused, so a new kind of food needs a new migration as well as a new rule.
CREATE FUNCTION food_type(item text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN item IN ('fino_roll', 'flatbread', 'loaf', 'bread_roll', 'bagel', 'plain_croissant', 'biscuit', 'plain_pate', 'scone') THEN 'bakery'
    WHEN item IN ('cooked_meal', 'rice_dish', 'soup') THEN 'cooked'
    WHEN item IN ('vegetables', 'fruit') THEN 'produce'
    WHEN item = 'cut_produce' THEN 'cut_produce'
    WHEN item IN ('milk', 'yogurt', 'cheese') THEN 'dairy'
    WHEN item IN ('tinned_food', 'dry_food') THEN 'packaged'
  END
$$;
CREATE FUNCTION has_allow_facts(l jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  WITH f AS (SELECT food_type(l ->> 'itemCode') AS kind, CASE WHEN jsonb_typeof(l -> 'temperatureC') = 'number' THEN (l ->> 'temperatureC')::numeric END AS degrees)
  SELECT coalesce(
    l -> 'spoilage' = '[]'::jsonb AND jsonb_typeof(l -> 'allergens') = 'array' AND l -> 'packagingDamaged' = 'false'::jsonb AND l -> 'leftUnattended' = 'false'::jsonb
    AND jsonb_typeof(l -> 'quantity') = 'number' AND (l ->> 'quantity')::numeric > 0
    AND (kind = 'produce' OR l -> 'homeMade' = 'false'::jsonb) AND (kind IN ('produce', 'packaged') OR l -> 'servedBefore' = 'false'::jsonb)
    AND CASE kind
      WHEN 'bakery' THEN l -> 'fillings' = '[]'::jsonb AND l -> 'needsChilling' = 'false'::jsonb AND jsonb_typeof(l -> 'bakedAt') = 'string'
      WHEN 'cooked' THEN jsonb_typeof(l -> 'bakedAt') = 'string' AND (l ->> 'storage' = 'room' OR (l ->> 'storage' = 'fridge' AND degrees <= 8) OR (l ->> 'storage' = 'hot' AND degrees >= 60))
      WHEN 'produce' THEN true
      WHEN 'cut_produce' THEN l ->> 'storage' = 'fridge' AND degrees <= 8
      WHEN 'dairy' THEN l ->> 'storage' = 'fridge' AND degrees <= 8 AND l -> 'pasteurised' = 'true'::jsonb AND l -> 'packaged' = 'true'::jsonb AND l -> 'printedDate' ->> 'date' IS NOT NULL
      WHEN 'packaged' THEN l -> 'packaged' = 'true'::jsonb AND l -> 'printedDate' ->> 'date' IS NOT NULL
      ELSE false END, false) FROM f
$$;
CREATE OR REPLACE FUNCTION guard_rule_result() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE l jsonb;
BEGIN
  IF NEW.decision = 'ALLOW' THEN
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.report -> 'lines') r WHERE r ->> 'decision' = 'ALLOW') THEN RAISE EXCEPTION 'ALLOW without an allowed line' USING ERRCODE = 'check_violation'; END IF;
    FOR l IN SELECT f FROM jsonb_array_elements(NEW.facts) f JOIN jsonb_array_elements(NEW.report -> 'lines') r ON r ->> 'lineId' = f ->> 'lineId' WHERE r ->> 'decision' = 'ALLOW' LOOP
      IF has_allow_facts(l) IS NOT TRUE THEN RAISE EXCEPTION 'line % does not have the facts an ALLOW needs', l ->> 'lineId' USING ERRCODE = 'check_violation'; END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
