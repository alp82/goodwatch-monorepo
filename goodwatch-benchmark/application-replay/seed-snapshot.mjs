// A real snapshot encoded from private public-catalog seed rows. This never imports application database clients.
import { readFile } from "node:fs/promises"
import Redis from "ioredis"
import {
	CURRENT_KEY,
	MOVIE_BASE,
	SHOW_BASE,
	MISSING_SCORE,
	chunkKey,
	encodeSnapshot,
	encodeFacts,
	factsChunkKey,
	encodeRatings,
	ratingsChunkKey,
} from "../../goodwatch-webapp/app/server/title-snapshot/format.server.ts"
import { VALID_FINGERPRINT_KEYS } from "../../goodwatch-webapp/app/server/utils/fingerprint.ts"

const [file, redisUrl, padArg = "240000"] = process.argv.slice(2)
if (!file || !redisUrl) throw new Error("Expected private catalog export and isolated Redis URL")
const exported = JSON.parse(await readFile(file, "utf8"))
const rows = []
for (const type of ["movie", "show"]) {
	const table = exported[type]
	for (const values of table.rows) {
		const row = Object.fromEntries(table.cols.map((column, i) => [column, values[i]]))
		const fingerprint = new Uint8Array(VALID_FINGERPRINT_KEYS.length).fill(MISSING_SCORE)
		for (const [index, key] of VALID_FINGERPRINT_KEYS.entries()) {
			const value = row.fingerprint_scores?.[key]
			if (typeof value === "number" && Number.isFinite(value))
				fingerprint[index] = Math.max(0, Math.min(10, Math.round(value)))
		}
		const day = row[type === "movie" ? "release_date" : "last_air_date"]
		rows.push({
			pointId: (type === "movie" ? MOVIE_BASE : SHOW_BASE) + row.tmdb_id,
			genres: row.genres ?? [],
			releaseDay: day == null ? null : Math.floor(Number(day) / 86400000),
			votes: row.goodwatch_overall_score_voting_count ?? 0,
			popularity: row.popularity ?? 0,
			fingerprint,
			score: row.goodwatch_overall_score_normalized_percent,
			origin: row.production_country_codes?.[0] || row.original_language_code || null,
			hasPoster: !!row.poster_path,
			hasBackdrop: !!row.backdrop_path,
			adult: !!row.adult,
			anime: !!row.is_anime,
		})
	}
}
const original = rows.slice()
const padding = Number(padArg)
if (!Number.isInteger(padding) || padding < 0 || padding > 500000 || padding % 2)
	throw new Error("Invalid fixture cardinality")
for (const base of [MOVIE_BASE, SHOW_BASE]) {
	const seeds = original.filter((row) => row.pointId >= base && row.pointId < base + 1e12)
	for (let index = 0; index < padding / 2; index++)
		rows.push({ ...seeds[index % seeds.length], pointId: base + 900000000 + index })
}
const { manifest, chunks } = encodeSnapshot({
	version: `isolated-application-replay-${rows.length}`,
	rows,
	keyOrder: VALID_FINGERPRINT_KEYS,
})
const facts = encodeFacts({
	rows: rows.map((row) => ({
		pointId: row.pointId,
		year: row.releaseDay == null ? null : new Date(row.releaseDay * 86400000).getUTCFullYear(),
		length: 100,
		countries: ["US"],
	})),
})
manifest.facts = facts.manifest
const ratings = encodeRatings({
	rows: rows.map((row) => ({ pointId: row.pointId, content: 0, estimate: 12, ages: { US: 12 } })),
	ladders: {
		US: [
			{ label: "G", age: 0 },
			{ label: "PG-13", age: 12 },
			{ label: "R", age: 18 },
		],
	},
})
manifest.ratings = ratings.manifest
const redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 })
for (const [index, bytes] of chunks.entries())
	await redis.set(chunkKey(manifest.version, index), Buffer.from(bytes))
for (const [index, bytes] of facts.chunks.entries())
	await redis.set(factsChunkKey(manifest.version, index), Buffer.from(bytes))
for (const [index, bytes] of ratings.chunks.entries())
	await redis.set(ratingsChunkKey(manifest.version, index), Buffer.from(bytes))
await redis.set(CURRENT_KEY, JSON.stringify(manifest))
await redis.quit()
console.log(`Encoded ${manifest.count} fixture titles (200 public seed rows; remainder synthetic)`)
