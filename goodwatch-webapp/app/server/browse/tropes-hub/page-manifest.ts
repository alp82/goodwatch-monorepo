// Run from goodwatch-webapp to produce the offline input for Windmill's trope_index_pages variable.
import { readFileSync } from "node:fs"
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	process.stdout.write(`${gzipSync(JSON.stringify(await pageManifest())).toString("base64")}\n`)
}
