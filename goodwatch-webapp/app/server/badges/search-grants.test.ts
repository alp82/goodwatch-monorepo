import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const root = new URL("../../../../", import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), "utf8")

// The search roles connect as goodwatch_search with per-table DML (goodwatch-search/README.md). The journal swallows
// a refused insert, so a missing grant loses every MCP write's badge activity silently (2026-12-13).
test("every table the badge journal writes is granted to the search roles", () => {
	const journal = read("goodwatch-webapp/app/server/badges/journal.server.ts")
	const tables = [...journal.matchAll(/insertRows\(\s*"(\w+)"/g)].map((m) => m[1])
	assert.ok(tables.length > 0)
	const grants = [
		"docs/implementation/mcp-write-tools-grants.sql",
		"docs/implementation/mcp-features-grants.sql",
		"docs/implementation/community-badges-grants.sql",
	]
		.map(read)
		.join("\n")
	for (const table of tables) assert.match(grants, new RegExp(`doc\\.${table}\\b`), table)
})
