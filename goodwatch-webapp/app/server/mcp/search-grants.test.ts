import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

// The search roles serve /mcp as goodwatch_search, which has DML only on the tables granted in these files
// (goodwatch-search/README.md). A write to any other table fails with MissingPrivilegeException (4011), and several
// writers swallow it, so a missing grant loses data silently (2026-12-13: the badge journal, episode scores and the
// profile tropes snapshot).
const root = fileURLToPath(new URL("../../../../", import.meta.url))
const app = path.join(root, "goodwatch-webapp/app")
const GRANTS = [
	"mcp-write-tools-grants.sql",
	"mcp-features-grants.sql",
	"community-badges-grants.sql",
	"mcp-episode-taste-grants.sql",
	"community-activity-grants.sql",
]
/** Written by code the MCP modules import but never run on an MCP request. Each needs a reason. */
const NOT_RUN_BY_MCP: Record<string, string> = {
	search_control: "search runtime tables, granted separately (README)",
	search_history: "search runtime tables, granted separately (README)",
	search_interpretations: "search runtime tables, granted separately (README)",
	search_spending: "search runtime tables, granted separately (README)",
	user_list_exposure: "only getDiscoverResults and Watch next log exposures; MCP calls neither",
	user_watch_history: "account deletion only (deleteTrackingData)",
	catalog_correction: "staff correction review, Discord and web only",
	catalog_correction_event: "staff correction review, Discord and web only",
	feedback_report: "feedback reports, web and Discord only",
	user_avatar: "avatar upload on the site; Similar taste only reads avatars",
	user_follow: "follow buttons on the site; Similar taste only reads follows",
	user_block: "block buttons on the site",
	user_inbox:
		"Inbox lines come from follows and badge counts on the page role; MCP is read-only for community",
	user_weekly_pick: "Weekly delivery and account deletion on the page role only",
	user_weekly_premiere: "Weekly delivery and account deletion on the page role only",
	user_weekly_email: "account deletion only (deleteInbox)",
	user_handle: "handle claim on the site; MCP lists read handles",
	user_profile: "profile settings on the site; MCP lists read profiles",
	talk_post:
		"Talk writes on the site, imports on the page role and Discord staff buttons; no MCP community writes (T15)",
	talk_review:
		"Talk writes on the site, imports on the page role and Discord staff buttons; no MCP community writes (T15)",
	badge_activity_reaction: "web activity reactions and account deletion only, no MCP reactions",
	talk_reaction: "reactions on the site and account deletion; no MCP community writes (T15)",
	talk_hidden: "Hide for me on the site and account deletion; no MCP community writes (T15)",
	talk_first_review:
		"first review chips, claimed where talk_review goes live: the site, imports on the page role, a staff Release; no MCP community writes (T15)",
	auth_user: "sign-in tables; the profile header reads the join date on the page role only",
	auth_user_email: "sign-in tables; the profile header reads the join date on the page role only",
	auth_oauth_client: "sign-in tables; the profile header reads the join date on the page role only",
	auth_capacity: "sign-in tables; the profile header reads the join date on the page role only",
	user_share_visit: "share visits, linked at sign-up on the page role",
}
// The badge journal is installed by the server entry, not imported by the MCP modules.
const STARTS = [
	"server/mcp/write-tools.server.ts",
	"server/mcp/tools.server.ts",
	"server/badges/journal.server.ts",
]
const WRITES = [
	/INSERT INTO\s+(?:doc\.)?"?(\w+)/gi,
	/UPDATE\s+(?:doc\.)?"?(\w+)"?\s+SET\b/gi,
	/DELETE FROM\s+(?:doc\.)?"?(\w+)/gi,
	/insertRows\(\s*["'`](\w+)["'`]/g,
	/\btable:\s*["'`](\w+)["'`]\s*,/g,
]

function resolve(from: string, spec: string) {
	const base = spec.startsWith("~/")
		? path.join(app, spec.slice(2))
		: spec.startsWith(".")
			? path.resolve(path.dirname(from), spec)
			: null
	if (!base) return null
	for (const file of [base, base + ".ts", base + ".tsx", path.join(base, "index.ts")])
		if (existsSync(file) && statSync(file).isFile()) return file
	return null
}
function writtenTables() {
	const seen = new Set<string>()
	const tables = new Map<string, string>()
	const stack = STARTS.map((f) => path.join(app, f))
	while (stack.length) {
		const file = stack.pop()!
		if (seen.has(file) || /\.test\.tsx?$/.test(file)) continue
		seen.add(file)
		const source = readFileSync(file, "utf8")
		for (const m of source.matchAll(/(?:from\s+|import\s*\(\s*)["'`]([^"'`]+)["'`]/g)) {
			const next = resolve(file, m[1])
			if (next) stack.push(next)
		}
		for (const pattern of WRITES)
			for (const m of source.matchAll(pattern))
				if (!tables.has(m[1].toLowerCase()))
					tables.set(m[1].toLowerCase(), path.relative(app, file))
	}
	return tables
}

test("every table MCP code writes is granted to the search roles or explained", () => {
	const grants = GRANTS.map((f) =>
		readFileSync(path.join(root, "docs/implementation", f), "utf8"),
	).join("\n")
	const tables = writtenTables()
	for (const table of [
		"user_badge_activity",
		"user_episode_score",
		"profile_tropes_snapshot",
		"user_score",
		"member_event",
	])
		assert.ok(tables.has(table), `the walk should reach ${table}`)
	const missing = [...tables]
		.filter(([table]) => !NOT_RUN_BY_MCP[table] && !new RegExp(`doc\\.${table}\\b`).test(grants))
		.map(([table, file]) => `${table} (${file})`)
	assert.deepEqual(
		missing,
		[],
		"grant these to goodwatch_search, or explain why MCP never runs the write",
	)
})

test("owner achievement reads stay inside the search role's doc DQL grant", () => {
	const source = readFileSync(path.join(app, "server/mcp/achievements.ts"), "utf8")
	const grants = readFileSync(
		path.join(root, "goodwatch-webapp/scripts/mcp-features/scoped-grants.py"),
		"utf8",
	)
	assert.match(grants, /GRANT DQL ON SCHEMA doc TO goodwatch_search/)
	assert.deepEqual([...source.matchAll(/FROM doc\.(\w+)/g)].map((m) => m[1]).sort(), [
		"user_badge",
		"user_badge_step",
		"user_setting",
	])
})

test("following activity reads stay inside the search role's doc DQL grant", () => {
	const grants = readFileSync(
		path.join(root, "goodwatch-webapp/scripts/mcp-features/scoped-grants.py"),
		"utf8",
	)
	assert.match(grants, /GRANT DQL ON SCHEMA doc TO goodwatch_search/)
	const read = (file: string) => readFileSync(path.join(app, file), "utf8")
	const source = [
		"server/mcp/following-activity.server.ts",
		"server/community/followed-profiles.server.ts",
	]
		.map(read)
		.join("\n")
	assert.deepEqual([...source.matchAll(/\bFROM (\S+)/g)].map((m) => m[1]).sort(), [
		"doc.member_event",
		"doc.user_profile",
		"doc.user_score",
		"doc.user_setting",
	])
	assert.match(read("server/community/follow.server.ts"), /FROM doc\.user_follow WHERE follower_id/)
	assert.match(
		read("server/community/block.server.ts"),
		/FROM doc\.user_block WHERE blocker_id = \? OR/,
	)
})
