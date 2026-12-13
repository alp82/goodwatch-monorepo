-- Badge journal: MCP writes on the search roles record member activity in doc.user_badge_activity
-- (server/badges/journal.server.ts, installed by installBadgeJournal). Without this grant every journal
-- insert there failed with MissingPrivilegeException (4011) and the write itself still succeeded.
-- Apply as an administrator before deploying search roles that journal.
GRANT DML ON TABLE doc.user_badge_activity TO goodwatch_search;
