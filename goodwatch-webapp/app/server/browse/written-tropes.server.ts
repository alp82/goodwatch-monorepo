// Tropes outside the hand-written catalog that have written text (`server-data/trope-profiles.json.gz`), as places of
// the trope family. The file is read once per process; after `ensureWrittenTropes` the lookups are synchronous, so the
// address parser and the row index can resolve their slugs. They are never listed (the pantry, steering and the tropes
// index keep to the catalog): only an address that names one reaches it. An unreadable file means there are none.
import { readFile } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"
import { gunzip } from "node:zlib"
import type { Address } from "~/domain/browse/address"
import { type PageTrope, TROPES, tropeById, tropeBySlug } from "~/domain/tropes/catalog"
import { type WrittenProfile, writtenTropes } from "~/domain/tropes/uncatalogued"
import { ensureTropeMember } from "./trope-members.server"

const FILE = path.join(process.cwd(), "server-data", "trope-profiles.json.gz")
const unzip = promisify(gunzip)

let bySlug: ReadonlyMap<string, PageTrope> = new Map()
let byId: ReadonlyMap<string, PageTrope> = new Map()
let loading: Promise<void> | null = null

async function read(): Promise<void> {
	try {
		const json = (await unzip(await readFile(FILE))).toString("utf8")
		const tropes = writtenTropes(JSON.parse(json) as Record<string, WrittenProfile>)
		bySlug = new Map(tropes.map((t) => [t.slug, t]))
		byId = new Map(tropes.map((t) => [t.id, t]))
	} catch (error) {
		console.error("Trope profiles unavailable", error)
	}
}

export const ensureWrittenTropes = (): Promise<void> => (loading ??= read())

/** A trope with written text, outside the catalog. Undefined before `ensureWrittenTropes` resolved. */
export const writtenTropeBySlug = (slug: string) => bySlug.get(slug)

/** Every trope with a full page. Only the catalogued ones before `ensureWrittenTropes` resolved. */
export const pageTropes = (): PageTrope[] => [...TROPES, ...byId.values()]

/** A trope with a full page: catalogued, or written. */
export const pageTropeById = (id: string): PageTrope | undefined => tropeById(id) ?? byId.get(id)
export const pageTropeBySlug = (slug: string): PageTrope | undefined =>
	tropeBySlug(slug) ?? bySlug.get(slug)

/** Loads the titles of every written trope an address names. Call it before anything counts or ranks the address. */
export async function ensureAddressTropes(address: Pick<Address, "parts">): Promise<void> {
	await Promise.all(
		address.parts.flatMap((p) => {
			const t = p.family === "trope" ? bySlug.get(p.slug) : undefined
			return t ? [ensureTropeMember(t.id)] : []
		}),
	)
}

/** Whether an address names a written trope (its blends aren't indexed). */
export const namesWrittenTrope = (address: Pick<Address, "parts">) =>
	address.parts.some((p) => p.family === "trope" && bySlug.has(p.slug))
