-- Signing out raises session_no and changes nothing else. That is not something an admin did, so it stays out of their trail.
DROP TRIGGER audit_admin ON people;
CREATE TRIGGER audit_admin AFTER INSERT ON people FOR EACH ROW EXECUTE FUNCTION audit_admin();
CREATE TRIGGER audit_admin_change AFTER UPDATE ON people FOR EACH ROW
  WHEN (OLD.session_no = NEW.session_no OR to_jsonb(OLD) - 'session_no' <> to_jsonb(NEW) - 'session_no') EXECUTE FUNCTION audit_admin();
