-- The API reads this to know that the database has every migration it was built with.
GRANT SELECT ON schema_migrations TO frd_app;
