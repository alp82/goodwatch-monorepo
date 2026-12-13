-- Badge journal from the YepWatch api: room decisions, history taps and native decisions record badge events in
-- doc.user_badge_activity through the room connection (yepwatch_runtime; app/server/yepwatch/proposal-release-main.ts,
-- badges/journal-write.ts). Without this grant every insert is refused (4011) and swallowed, so YepWatch badges are
-- never earned. DML only: the api inserts with ON CONFLICT DO NOTHING and never reads member activity.
-- Apply as an administrator before deploying the api that journals. Same grant as
-- app/server/yepwatch/migrations/20261213-badge-journal.sql.
GRANT DML ON TABLE doc.user_badge_activity TO yepwatch_runtime;
GRANT DML ON TABLE doc.user_share_visit TO yepwatch_runtime;
