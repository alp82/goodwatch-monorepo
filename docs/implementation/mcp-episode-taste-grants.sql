-- MCP writes on the search roles (goodwatch_search) that were refused with MissingPrivilegeException (4011):
-- episode and season scores (mcp/writes.server.ts > show-tracking.server.ts > episode-scores.server.ts), and the
-- profile tropes snapshot the taste rebuild writes after a score (taste/member.server.ts > profile/tropes.server.ts).
-- Apply as an administrator; found and granted on 2026-12-13.
GRANT DML ON TABLE doc.user_episode_score, doc.profile_tropes_snapshot TO goodwatch_search;
