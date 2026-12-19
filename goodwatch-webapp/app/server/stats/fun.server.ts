// The reads behind the snapshot's patterns across members (fun.ts counts them): the fingerprints of the titles members
// scored, which titles carry each catalog trope, and the names and posters of the trope titles drawn. Runs inside the
// daily stats computation, through its gate; a part that can't be read leaves that part out.
import type { MemberFun, StatsTitle } from "~/domain/stats/snapshot"
import { TROPES } from "~/domain/tropes/catalog"
import { tropeMembers, tropeMembersReady } from "~/server/browse/trope-members.server"
import { CRAFT_KEYS, type FingerprintKey } from "~/server/taste/index.server"
import { VALID_FINGERPRINT_KEYS } from "~/server/utils/fingerprint"
import { titleKey } from "~/utils/title-key"
import { type Score, type TitleKey, keyOf, tasteStrips, tropeLeaders, tropePosters } from "./fun"
import type { Counts, MemberAggregates } from "./members"
import type { Reader, limiter } from "./queries.server"

type Gate = ReturnType<typeof limiter>

/** How long the computation waits for the trope directory's members on a fresh process. */
const TROPES_READY_MS = 90_000
const IDS_PER_STATEMENT = 5000

const KEYS = VALID_FINGERPRINT_KEYS as readonly string[]

/** Every scored title's fingerprint as numbers in KEYS order, read a few thousand titles per statement. */
async function readFingerprints(db: Reader, gate: Gate, keys: TitleKey[]) {
	const columns = KEYS.map((k) => `fingerprint_scores['${k}']`).join(", ")
	const prints = new Map<TitleKey, Float32Array>()
	const reads = (["movie", "show"] as const).flatMap((type) => {
		const ids = keys
			.filter((k) => k.startsWith(`${type}-`))
			.map((k) => Number(k.slice(type.length + 1)))
		const chunks: number[][] = []
		for (let i = 0; i < ids.length; i += IDS_PER_STATEMENT)
			chunks.push(ids.slice(i, i + IDS_PER_STATEMENT))
		return chunks.map((chunk, i) =>
			gate(async () => {
				const rows = await db.rows<(number | null)[]>(
					`fun fingerprints, ${type}s ${i + 1}/${chunks.length}`,
					`SELECT tmdb_id, ${columns} FROM doc.${type} WHERE tmdb_id IN (${chunk.join(",")}) AND fingerprint_scores IS NOT NULL LIMIT ${chunk.length}`,
				)
				for (const r of rows)
					prints.set(
						`${type}-${r[0]}`,
						Float32Array.from(r.slice(1), (v) => Number(v ?? 0)),
					)
			}),
		)
	})
	await Promise.all(reads)
	return prints
}

async function readTitles(db: Reader, gate: Gate, keys: TitleKey[]) {
	const named = new Map<TitleKey, StatsTitle>()
	await Promise.all(
		(["movie", "show"] as const).map((type) => {
			const ids = keys
				.filter((k) => k.startsWith(`${type}-`))
				.map((k) => Number(k.slice(type.length + 1)))
			if (!ids.length) return null
			return gate(async () => {
				const rows = await db.rows<[number, string, number | null, string | null]>(
					`fun trope titles, ${type}s`,
					`SELECT tmdb_id, title, release_year, poster_path FROM doc.${type} WHERE tmdb_id IN (${ids.join(",")}) LIMIT ${ids.length}`,
				)
				for (const [tmdbId, title, year, poster] of rows)
					named.set(`${type}-${tmdbId}`, { type, tmdbId, title, year, poster })
			})
		}),
	)
	return named
}

async function readTropes(db: Reader, gate: Gate, scores: Score[]): Promise<MemberFun["tropes"]> {
	const names = TROPES.map((t) => t.id)
	if (!(await tropeMembersReady(names, TROPES_READY_MS))) return null
	const tropes = TROPES.flatMap((t) => {
		const members = tropeMembers(t.id)
		if (!members) return []
		const key = (k: TitleKey) => {
			const at = k.indexOf("-")
			return titleKey(k.slice(0, at) === "movie" ? "movie" : "show", Number(k.slice(at + 1)))
		}
		return [
			{
				id: t.id,
				carriers: {
					has: (k: TitleKey) => members.has(key(k)),
					straight: (k: TitleKey) => members.play(key(k)) === "straight",
				},
			},
		]
	})
	const leaders = tropeLeaders(scores, tropes)
	if (!leaders) return null
	const named = await readTitles(db, gate, [...leaders.up.keys, ...leaders.down.keys])
	const side = ({ keys, ...leader }: typeof leaders.up) => ({
		...leader,
		titles: tropePosters(keys, named),
	})
	return { up: side(leaders.up), down: side(leaders.down) }
}

/** The snapshot's patterns across members; a part that fails is left out and logged, the rest still counts. */
export async function readMemberFun(
	db: Reader,
	gate: Gate,
	agg: MemberAggregates,
	counts: Counts,
): Promise<MemberFun> {
	const scores: Score[] = agg.scoreRows
	const [taste, tropes] = await Promise.all([
		readFingerprints(db, gate, [
			...new Set(scores.filter((s) => counts(s.userId, "taste")).map(keyOf)),
		])
			.then((prints) =>
				tasteStrips(scores, counts, prints, KEYS, (k) => !CRAFT_KEYS.has(k as FingerprintKey)),
			)
			.catch((error) => {
				console.error("Stats snapshot: member taste patterns", error)
				return null
			}),
		readTropes(db, gate, scores).catch((error) => {
			console.error("Stats snapshot: member trope patterns", error)
			return null
		}),
	])
	return { members: new Set(scores.map((s) => s.userId)).size, tropes, taste }
}
