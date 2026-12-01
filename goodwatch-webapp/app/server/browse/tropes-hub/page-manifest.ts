// Run from goodwatch-webapp to write the Windmill job's page list (goodwatch-flows/windmill/f/sync/copy/trope_index_pages.py).
import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { gunzipSync, gzipSync } from "node:zlib"
import "../../title-filter/test-alias.ts"
import { pageDirectoryHash } from "./page-directory.ts"

const { TROPES } = await import("../../../domain/tropes/catalog.ts")
const { writtenTropes } = await import("../../../domain/tropes/uncatalogued.ts")
const { VERSION, parseTropeIndex } = await import("./index-format.ts")

export async function pageManifest() {
	const profiles = JSON.parse(
		gunzipSync(readFileSync("server-data/trope-profiles.json.gz")).toString("utf8"),
	)
	const { header } = await parseTropeIndex(
		gunzipSync(readFileSync("server-data/trope-index.jsonl.gz")).toString("utf8"),
	)
	const ids = [...new Set([...TROPES, ...writtenTropes(profiles)].map(({ id }) => id))].sort()
	return {
		version: VERSION,
		ids,
		directory: pageDirectoryHash(ids),
		baseline: { titles: header.titles, tropes: header.tropes },
		entities: JSON.parse(readFileSync("app/server/profile/html-entities.json", "utf8")),
	}
}

/** The generated module the Windmill job imports: regenerate it with this file when the page directory changes. */
export async function pageModule(): Promise<string> {
	const blob = gzipSync(JSON.stringify(await pageManifest()), { level: 9 }).toString("base64")
	const lines = blob.match(/.{1,100}/g) ?? []
	return [
		"# Generated: cd goodwatch-webapp && node app/server/browse/tropes-hub/page-manifest.ts",
		"PAGES = (",
		...lines.map((line) => `    "${line}"`),
		")",
		"",
	].join("\n")
}

export const PAGES_FILE = new URL(
	"../../../../../goodwatch-flows/windmill/f/sync/copy/trope_index_pages.py",
	import.meta.url,
)

if (process.argv[1] === fileURLToPath(import.meta.url))
	writeFileSync(PAGES_FILE, await pageModule())
