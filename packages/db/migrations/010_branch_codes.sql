-- A person signs in with the short name of their branch, such as alexandria, not with three ids.
ALTER TABLE org_nodes ADD COLUMN code text UNIQUE CHECK (code ~ '^[a-z0-9-]{2,40}$');

-- Nobody is signed in yet, so row security would show nothing. This answers for one exact name and cannot list them.
CREATE FUNCTION branch_for_sign_in(wanted text) RETURNS TABLE (tenant_id uuid, region_id uuid, country_code text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT n.tenant_id, n.region_id, n.country_code FROM org_nodes n WHERE n.code = wanted
$$;
REVOKE ALL ON FUNCTION branch_for_sign_in FROM PUBLIC;
GRANT EXECUTE ON FUNCTION branch_for_sign_in TO frd_app;
