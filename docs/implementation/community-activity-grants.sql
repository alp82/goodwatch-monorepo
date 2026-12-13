-- Community activity events: MCP create_list and list edits on the search roles record a share card made public in
-- doc.member_event (server/share-lists/store.server.ts -> server/community/activity-store.server.ts). Without this
-- grant the insert fails with MissingPrivilegeException (4011); recordEvents swallows it, so the event is lost silently.
-- Apply as an administrator after creating doc.member_event and before deploying search roles with this code.
GRANT DML ON TABLE doc.member_event TO goodwatch_search;
