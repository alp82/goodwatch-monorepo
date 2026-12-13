-- Apply explicitly before deploying the api that journals badge events. The API never runs DDL.
-- The badge journal table already exists (community badges); the api only inserts into it (DML, no DQL).
GRANT DML ON TABLE doc.user_badge_activity TO yepwatch_runtime;
