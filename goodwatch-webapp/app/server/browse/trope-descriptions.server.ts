// GoodWatch's own trope intros (`server-data/trope-descriptions.json.gz`): a TV Tropes page id to our text, in the
// four-mark format of domain/tropes/markup.ts, paragraphs split by blank lines. Written offline from each trope's TV
// Tropes paragraphs in new words (goodwatch-flows/scripts/trope_rewrite.py) and checked against them for copying.
//
// The file is a few megabytes, so it lives beside the server, never in a bundle: read and unzipped once per process on
// the first trope page or sitemap build that asks. An unreadable file means no own intros: every trope page falls back
// to TV Tropes' text with `noindex`, which is safe, and the next page tries the file again.
import { readFile } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"
import { gunzip } from "node:zlib"

const FILE = path.join(process.cwd(), "server-data", "trope-descriptions.json.gz")
const unzip = promisify(gunzip)

let loading: Promise<ReadonlyMap<string, string>> | null = null
let loaded = false

async function read(): Promise<ReadonlyMap<string, string>> {
	try {
		const json = (await unzip(await readFile(FILE))).toString("utf8")
		const entries = Object.entries(JSON.parse(json) as Record<string, unknown>)
		const map = new Map(entries.filter((e): e is [string, string] => typeof e[1] === "string"))
		loaded = true
		return map
	} catch (error) {
		console.error("Trope descriptions unavailable", error)
		// The next page asks again.
		loading = null
		return new Map()
	}
}

/** Our own intros by TV Tropes page id; empty while the file can't be read. */
export const ownTropeDescriptions = (): Promise<ReadonlyMap<string, string>> => (loading ??= read())

/** Whether the intros were read: a page built without them isn't stored in the shared cache. */
export const ownTropeDescriptionsLoaded = () => loaded
