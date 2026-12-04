import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { test } from "node:test"
import { EXCLUDED_YOUTUBE_IDS, titleVideoPredicate } from "./title-video-sql.ts"

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite")

type Row = [
	title: number,
	kind: string,
	site: string | null,
	official: 0 | 1 | null,
	key: string | null,
]

/** Runs the real predicate against an in-memory media_video table and returns each title/category's keys. */
function select(rows: Row[], title: number, kind: string) {
	const db = new DatabaseSync(":memory:")
	try {
		db.function("regexp", (pattern: string, value: string | null) =>
			value !== null && new RegExp(`^(?:${pattern})$`).test(value) ? 1 : 0,
		)
		db.exec(
			"CREATE TABLE media_video (media_tmdb_id INTEGER, video_type TEXT, site TEXT, official BOOLEAN, site_key TEXT)",
		)
		const insert = db.prepare("INSERT INTO media_video VALUES (?, ?, ?, ?, ?)")
		for (const row of rows) insert.run(...row)
		const same = `media_tmdb_id = ${title} AND video_type = '${kind}'`
		// Crate matches a whole string with Lucene regex; SQLite uses a JS regex with explicit anchors.
		const predicate = titleVideoPredicate(same).replace(/ ~ /g, " REGEXP ")
		return db
			.prepare(`SELECT site_key FROM media_video WHERE ${same} AND ${predicate} ORDER BY site_key`)
			.all()
			.map((row: { site_key: string }) => row.site_key)
	} finally {
		db.close()
	}
}

const KINDS = ["Trailer", "Clip", "Featurette"]

test("a category with an official YouTube upload shows only its official uploads", () => {
	for (const kind of KINDS) {
		const rows: Row[] = [
			[1, kind, "YouTube", 1, "officialA_1"],
			[1, kind, "YouTube", 1, "officialB_1"],
			[1, kind, "YouTube", 0, "fanUpload_1"],
			[1, kind, "YouTube", null, "nullFlag__1"],
			[1, kind, "Vimeo", 1, "12345678901"],
		]
		assert.deepEqual(select(rows, 1, kind), ["officialA_1", "officialB_1"])
	}
})

test("a category without an official YouTube upload falls back to its unofficial YouTube uploads", () => {
	for (const kind of KINDS) {
		const rows: Row[] = [
			[2, kind, "YouTube", 0, "fanUpload_1"],
			[2, kind, "YouTube", null, "nullFlag__1"],
			// Official elsewhere doesn't count: another site, another title, a malformed ID, an excluded upload.
			[2, kind, "Vimeo", 1, "12345678901"],
			[2, kind, null, 1, "noSite____1"],
			[3, kind, "YouTube", 1, "otherTitle1"],
			[2, kind, "YouTube", 1, "tooShort_1"],
			[2, kind, "YouTube", 1, null],
			[2, kind, "YouTube", 1, EXCLUDED_YOUTUBE_IDS[0]],
			// Malformed unofficial IDs stay out of the fallback too.
			[2, kind, "YouTube", 0, "bad/key_123"],
			[2, kind, "YouTube", 0, "tooLongKey_12"],
		]
		assert.deepEqual(select(rows, 2, kind), ["fanUpload_1", "nullFlag__1"])
	}
})

test("the choice is per category: an official featurette doesn't hide a title's unofficial trailer", () => {
	const rows: Row[] = [
		[4, "Featurette", "YouTube", 1, "officialF_1"],
		[4, "Featurette", "YouTube", 0, "fanFeat___1"],
		[4, "Trailer", "YouTube", 0, "fanTrailer1"],
	]
	assert.deepEqual(select(rows, 4, "Featurette"), ["officialF_1"])
	assert.deepEqual(select(rows, 4, "Trailer"), ["fanTrailer1"])
	assert.deepEqual(select(rows, 4, "Clip"), [])
})

test("excluded uploads are never shown, official or not", () => {
	assert.deepEqual([...EXCLUDED_YOUTUBE_IDS], ["j2hiC9BmJlQ", "aRDEd1BAdc8"])
	for (const kind of KINDS) {
		const official: Row[] = EXCLUDED_YOUTUBE_IDS.map((id) => [5, kind, "YouTube", 1, id])
		assert.deepEqual(select([...official, [5, kind, "YouTube", 1, "vizUpload_1"]], 5, kind), [
			"vizUpload_1",
		])
		assert.deepEqual(select(official, 5, kind), [])
		const unofficial: Row[] = EXCLUDED_YOUTUBE_IDS.map((id) => [6, kind, "YouTube", 0, id])
		assert.deepEqual(select([...unofficial, [6, kind, "YouTube", 0, "fanUpload_1"]], 6, kind), [
			"fanUpload_1",
		])
	}
})
