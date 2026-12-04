import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { test } from "node:test"
import { TITLE_VIDEO_PREDICATE } from "./title-video-sql.ts"

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite")

test("title videos keep only official YouTube uploads in every category, without an unofficial fallback", () => {
	const db = new DatabaseSync(":memory:")
	try {
		db.function("regexp", (pattern: string, value: string | null) =>
			value !== null && new RegExp(`^(?:${pattern})$`).test(value) ? 1 : 0,
		)
		db.exec(
			"CREATE TABLE media_video (title INTEGER, video_type TEXT, site TEXT, official BOOLEAN, site_key TEXT)",
		)
		const insert = db.prepare("INSERT INTO media_video VALUES (?, ?, ?, ?, ?)")
		for (const kind of ["Trailer", "Clip", "Featurette"]) {
			for (const row of [
				[1, kind, "YouTube", 1, "abcDEF_-123"],
				[1, kind, "YouTube", 0, "fanDEF_-123"],
				[1, kind, "YouTube", 1, "j2hiC9BmJlQ"],
				[1, kind, "YouTube", 1, "aRDEd1BAdc8"],
				[1, kind, "YouTube", null, "oldDEF_-123"],
				[1, kind, "Vimeo", 1, "12345678901"],
				[1, kind, null, 1, "abcDEF_-123"],
				[1, kind, "YouTube", 1, ""],
				[1, kind, "YouTube", 1, "abcDEF_-12"],
				[1, kind, "YouTube", 1, "abcDEF_-1234"],
				[1, kind, "YouTube", 1, null],
				[1, kind, "YouTube", 1, "abcDEF_/123"],
				[2, kind, "YouTube", 0, "fanDEF_-123"],
				[2, kind, "Vimeo", 1, "12345678901"],
			])
				insert.run(...row)
		}
		// Crate matches a whole string with Lucene regex; SQLite uses a JS regex with explicit anchors.
		const predicate = TITLE_VIDEO_PREDICATE.replace(" ~ ", " REGEXP ")
		const rows = db
			.prepare(
				`SELECT title, video_type, site_key FROM media_video WHERE ${predicate} ORDER BY video_type`,
			)
			.all()
		assert.deepEqual(
			rows.map((row: { title: number; video_type: string; site_key: string }) => ({ ...row })),
			["Clip", "Featurette", "Trailer"].map((video_type) => ({
				title: 1,
				video_type,
				site_key: "abcDEF_-123",
			})),
		)
	} finally {
		db.close()
	}
})
