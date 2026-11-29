// GoodWatch's written text for tropes outside the hand-written catalog: `server-data/trope-profiles.json.gz`, read once
// per process on first use and never bundled. A missing or unreadable file, or a trope without an entry, leaves the
// default profile (domain/tropes/uncatalogued.ts).
import { readFile } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"
import { gunzip } from "node:zlib"
import {
	type TropeEntry,
	type TropeProfile,
	type WrittenProfile,
	tropeProfile,
} from "~/domain/tropes/uncatalogued"

const FILE = path.join(process.cwd(), "server-data", "trope-profiles.json.gz")
const unzip = promisify(gunzip)

let loading: Promise<Map<string, WrittenProfile>> | null = null

async function read(): Promise<Map<string, WrittenProfile>> {
	try {
		const json = (await unzip(await readFile(FILE))).toString("utf8")
		return new Map(Object.entries(JSON.parse(json) as Record<string, WrittenProfile>))
	} catch (error) {
		console.error("Trope profiles unavailable", error)
		return new Map()
	}
}

/** What an uncatalogued trope's page says about it. */
export async function profileOf(entry: Pick<TropeEntry, "id" | "url">): Promise<TropeProfile> {
	loading ??= read()
	return tropeProfile(entry, (await loading).get(entry.id))
}
