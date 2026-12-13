import test from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { JOURNAL_TABLE } from "../badges/journal-write.ts"

// The YepWatch api connects as yepwatch_runtime, which writes only the tables granted in its migrations. A badge
// write to an ungranted table is refused (4011) and swallowed, so a missing grant loses every YepWatch badge silently.
const migrations = fileURLToPath(new URL("./migrations/", import.meta.url))
const docsGrants = fileURLToPath(
	new URL("../../../../docs/implementation/yepwatch-badge-journal-grants.sql", import.meta.url),
)
const grants = (sql: string) =>
	[
		...sql.matchAll(/GRANT\s+([A-Z, ]+?)\s+ON TABLE\s+([\w., \n]+?)\s+TO\s+yepwatch_runtime/gi),
	].flatMap((m) =>
		m[2].split(",").map((table) => ({ table: table.trim(), privileges: m[1].toUpperCase() })),
	)

test("the api's badge journal and share visit tables are granted DML to yepwatch_runtime in a migration and the grants file", () => {
	const fromMigrations = readdirSync(migrations)
		.filter((f) => f.endsWith(".sql"))
		.flatMap((f) => grants(readFileSync(migrations + f, "utf8")))
	for (const table of [`doc.${JOURNAL_TABLE}`, "doc.user_share_visit"])
		for (const granted of [fromMigrations, grants(readFileSync(docsGrants, "utf8"))])
			assert.ok(
				granted.some((g) => g.table === table && g.privileges.includes("DML")),
				`grant DML on ${table} to yepwatch_runtime`,
			)
})
