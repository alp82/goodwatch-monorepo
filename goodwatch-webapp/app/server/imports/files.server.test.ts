import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { ImportFileError, parseImportFile } from "./files.server.ts"
import { zipFixture } from "./zip-fixture.test-support.ts"

describe("native import files", () => {
	it("reads a Letterboxd diary watch with day precision", async () => {
		const archive = zipFixture({
			"diary.csv":
				"Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\r\n2026-10-09,The Example,2024,https://letterboxd.com/film/the-example/,4.5,Yes,,2026-10-08\r\n",
		})

		const parsed = await parseImportFile("letterboxd", archive)

		assert.deepEqual(parsed.observations, [
			{
				key: "letterboxd:watch:the-example:1",
				kind: "watch",
				mediaType: "movie",
				title: "The Example",
				year: 2024,
				tmdbId: null,
				imdbId: null,
				watchedAt: "2026-10-08",
				precision: "day",
				pass: 1,
			},
		])
	})

	it("doesn't make extra watches from Letterboxd watched and review overlaps", async () => {
		const identity = "2026-10-09,The Example,2024,https://letterboxd.com/film/the-example/"
		const archive = zipFixture({
			"diary.csv": `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n${identity},4.5,No,,2026-10-08\n`,
			"watched.csv": `Date,Name,Year,Letterboxd URI\n${identity}\n`,
			"reviews.csv": `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n${identity},4.5,No,Thoughtful review,,2026-10-08\n`,
		})

		const parsed = await parseImportFile("letterboxd", archive)

		assert.deepEqual(
			parsed.observations.map(({ kind }) => kind),
			["watch", "review"],
		)
	})

	it("matches Letterboxd diary and watched overlaps by title and year when their URIs differ", async () => {
		const archive = zipFixture({
			"diary.csv":
				"Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2026-10-09,The Example,2024,https://letterboxd.com/user/film/the-example/2/,,Yes,,2026-10-08\n",
			"watched.csv":
				"Date,Name,Year,Letterboxd URI\n2026-10-09,The Example,2024,https://boxd.it/example\n",
		})

		const parsed = await parseImportFile("letterboxd", archive)

		assert.equal(parsed.observations.filter(({ kind }) => kind === "watch").length, 1)
	})

	it("doesn't invent a watch date from Letterboxd's general Date column", async () => {
		const archive = zipFixture({
			"watched.csv":
				"Date,Name,Year,Letterboxd URI\n2026-10-09,The Example,2024,https://letterboxd.com/film/the-example/\n",
		})

		const parsed = await parseImportFile("letterboxd", archive)

		assert.equal(parsed.observations[0].watchedAt, null)
		assert.equal(parsed.observations[0].precision, "unknown")
	})

	it("keeps duplicate Letterboxd diary plays distinct with keys independent of row order", async () => {
		const header = "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n"
		const first =
			"2026-10-09,The Example,2024,https://letterboxd.com/film/the-example/,,No,,2026-10-08"
		const second =
			"2026-10-09,The Example,2024,https://letterboxd.com/film/the-example/,,Yes,,2026-10-08"

		const a = await parseImportFile(
			"letterboxd",
			zipFixture({ "diary.csv": `${header}${first}\n${second}\n` }),
		)
		const b = await parseImportFile(
			"letterboxd",
			zipFixture({ "diary.csv": `${header}${second}\n${first}\n` }),
		)

		assert.equal(new Set(a.observations.map(({ key }) => key)).size, 2)
		assert.deepEqual(a.observations, b.observations)
	})

	it("keeps a Letterboxd watch key when its watch date changes", async () => {
		const csv = (watchedDate: string) =>
			`Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2026-10-09,The Example,2024,https://letterboxd.com/member/film/the-example/2/,,,,${watchedDate}\n`

		const before = await parseImportFile(
			"letterboxd",
			zipFixture({ "diary.csv": csv("2026-10-08") }),
		)
		const after = await parseImportFile(
			"letterboxd",
			zipFixture({ "diary.csv": csv("2026-10-07") }),
		)

		assert.equal(before.observations[0].key, after.observations[0].key)
	})

	it("doesn't collide Letterboxd reviews whose entry URLs share an ordinal", async () => {
		const archive = zipFixture({
			"reviews.csv":
				"Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2026-10-09,First,2024,https://letterboxd.com/member/film/first/2/,,,One,,2026-10-01\n2026-10-09,Second,2025,https://letterboxd.com/member/film/second/2/,,,Two,,2026-10-02\n",
		})

		const parsed = await parseImportFile("letterboxd", archive)

		assert.equal(new Set(parsed.observations.map(({ key }) => key)).size, 2)
	})

	it("keeps a Letterboxd review's text whole with the date it was written", async () => {
		const long = "Every frame matters here. ".repeat(100).trim()
		const parsed = await parseImportFile(
			"letterboxd",
			zipFixture({
				"reviews.csv": `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n2019-05-04,The Example,2024,https://boxd.it/abc,4,,"${long}",,2019-05-03\n`,
			}),
		)
		assert.deepEqual(
			parsed.observations.map((row) => [row.kind, row.addedAt, row.review]),
			[["review", "2019-05-04", long]],
		)
	})

	// Trakt's comments files follow its API's comment objects (GET /users/:id/comments); the export's file names
	// aren't documented, so any comments*.json is read. Only episode comments belong in Talk.
	it("only imports Trakt comments on episodes", async () => {
		const show = { title: "A Show", year: 2023, ids: { trakt: 6, tmdb: 66, imdb: "tt2345678" } }
		const parsed = await parseImportFile(
			"trakt",
			zipFixture({
				"comments-1.json": JSON.stringify([
					{
						type: "movie",
						movie: { title: "A Movie", year: 2024, ids: { trakt: 5, tmdb: 55 } },
						comment: {
							id: 301,
							comment: "The ending stayed with me for days",
							spoiler: true,
							review: false,
							parent_id: 0,
							created_at: "2024-02-03T04:05:06.000Z",
						},
					},
					{
						type: "episode",
						show,
						episode: { season: 2, number: 3, ids: { trakt: 7, tmdb: 77 } },
						comment: {
							id: 302,
							comment: "Best episode of the season by far",
							spoiler: false,
							parent_id: 0,
							created_at: "2024-03-04T05:06:07.000Z",
						},
					},
					{
						type: "show",
						show,
						comment: { id: 303, comment: "Agreed with you there", parent_id: 299 },
					},
					{
						type: "season",
						show,
						season: { number: 2, ids: { trakt: 62 } },
						comment: { id: 304, comment: "A season comment", parent_id: 0 },
					},
					{
						type: "list",
						list: { name: "Mine", ids: { trakt: 9 } },
						comment: { id: 305, comment: "A list comment", parent_id: 0 },
					},
				]),
			}),
		)
		assert.deepEqual(parsed.observations, [
			{
				key: "trakt:comment:302",
				kind: "comment",
				mediaType: "show",
				title: "A Show",
				year: 2023,
				tmdbId: 66,
				imdbId: "tt2345678",
				episodeTmdbId: 77,
				episodeNumbering: "tmdb",
				season: 2,
				episode: 3,
				comment: "Best episode of the season by far",
				addedAt: "2024-03-04T05:06:07.000Z",
			},
		])
		assert.deepEqual(
			parsed.warnings.map((w) => w.message),
			["3 Trakt comments were skipped. Only episode comments are imported."],
		)
	})

	it("trims a Trakt comment over 32 KB of UTF-8 to fit, so its row never fails", async () => {
		const long = "最後まで目が離せない展開".repeat(2000)
		const parsed = await parseImportFile(
			"trakt",
			zipFixture({
				"comments-1.json": JSON.stringify([
					{
						type: "episode",
						episode: { season: 2, number: 3, ids: { trakt: 7, tmdb: 77 } },
						show: { title: "A Movie", year: 2024, ids: { trakt: 5, tmdb: 55 } },
						comment: { id: 1, comment: long, created_at: "2024-01-02T03:04:05.000Z", parent_id: 0 },
					},
				]),
			}),
		)
		const [observation] = parsed.observations as { comment?: string }[]
		assert.ok(observation.comment)
		assert.ok(Buffer.byteLength(observation.comment, "utf8") <= 32_000)
		assert.ok(long.startsWith(observation.comment))
	})

	it("leaves an unreadable Trakt comments file out with a note and imports the rest", async () => {
		const parsed = await parseImportFile(
			"trakt",
			zipFixture({
				"comments-1.json": "{ not json",
				"comments-2.json": JSON.stringify({ comments: [] }),
				"ratings-movies.json": JSON.stringify([
					{
						rated_at: "2024-01-02T03:04:05.000Z",
						rating: 8,
						type: "movie",
						movie: { title: "A Movie", year: 2024, ids: { trakt: 5, tmdb: 55 } },
					},
				]),
			}),
		)
		assert.deepEqual(
			parsed.observations.map((o) => o.kind),
			["rating"],
		)
		assert.deepEqual(
			parsed.warnings.map((w) => w.message),
			[
				"comments-1.json couldn't be read, so its comments were left out.",
				"comments-2.json couldn't be read, so its comments were left out.",
			],
		)
	})

	it("uses Trakt history IDs for separate movie and episode watches", async () => {
		const archive = zipFixture({
			"watched-history-1.json": JSON.stringify([
				{
					id: 101,
					type: "movie",
					watched_at: "2026-10-08T20:15:00.000Z",
					movie: {
						title: "A Movie",
						year: 2024,
						ids: { trakt: 5, tmdb: 55, imdb: "tt1234567" },
					},
				},
				{
					id: 102,
					type: "episode",
					watched_at: null,
					show: {
						title: "A Show",
						year: 2023,
						ids: { trakt: 6, tmdb: 66, imdb: "tt2345678" },
					},
					episode: { season: 2, number: 3, ids: { trakt: 7, tmdb: 77 } },
				},
			]),
		})

		const parsed = await parseImportFile("trakt", archive)

		assert.deepEqual(parsed.observations, [
			{
				key: "trakt:watch:101",
				kind: "watch",
				mediaType: "movie",
				title: "A Movie",
				year: 2024,
				tmdbId: 55,
				imdbId: "tt1234567",
				watchedAt: "2026-10-08T20:15:00.000Z",
				precision: "moment",
				pass: 1,
			},
			{
				key: "trakt:watch:102",
				kind: "watch",
				mediaType: "show",
				title: "A Show",
				year: 2023,
				tmdbId: 66,
				imdbId: "tt2345678",
				episodeTmdbId: 77,
				episodeNumbering: "tmdb",
				season: 2,
				episode: 3,
				watchedAt: null,
				precision: "unknown",
				pass: 1,
			},
		])
	})

	it("reads a Trakt watch dated 1 January 1970 as a watch without a date", async () => {
		const movie = { title: "A Movie", year: 1965, ids: { trakt: 5, tmdb: 55 } }
		const parsed = await parseImportFile(
			"trakt",
			zipFixture({
				"watched-history-1.json": JSON.stringify([
					{ id: 1, type: "movie", watched_at: "1970-01-01T00:00:00.000Z", movie },
					{ id: 2, type: "movie", watched_at: "1970-01-02T20:15:00.000Z", movie },
				]),
			}),
		)
		assert.deepEqual(
			parsed.observations.map((o) => [o.key, o.watchedAt, o.precision]),
			[
				["trakt:watch:1", null, "unknown"],
				["trakt:watch:2", "1970-01-02T20:15:00.000Z", "moment"],
			],
		)
	})

	it("reads Trakt season and episode ratings as season and episode scores, never as show ratings", async () => {
		const show = {
			title: "A Show",
			year: 2023,
			ids: { trakt: 6, tmdb: 66, imdb: "tt2345678" },
		}
		const archive = zipFixture({
			"ratings-seasons.json": JSON.stringify([
				{
					rated_at: "2026-10-01T10:00:00.000Z",
					type: "season",
					rating: 7,
					show,
					season: { number: 2, ids: { trakt: 62, tmdb: 662 } },
				},
				{
					type: "season",
					rating: 11,
					show,
					season: { number: 3, ids: { trakt: 63 } },
				},
			]),
			"ratings-episodes.json": JSON.stringify([
				{
					rated_at: "2026-10-02T10:00:00.000Z",
					type: "episode",
					rating: 8,
					show,
					episode: { season: 1, number: 1, ids: { trakt: 71, tmdb: 771 } },
				},
				{
					type: "episode",
					rating: 9,
					show,
					episode: { season: 1, number: 2, ids: { trakt: 72, tmdb: 772 } },
				},
			]),
		})

		const parsed = await parseImportFile("trakt", archive)

		assert.deepEqual(
			[...parsed.observations]
				.sort(
					(a, b) =>
						Number(a.scoreScope === "episode") - Number(b.scoreScope === "episode") ||
						a.key.localeCompare(b.key),
				)
				.map((x) => [
					x.key,
					x.kind,
					x.scoreScope,
					x.mediaType,
					x.tmdbId,
					x.imdbId,
					x.season,
					x.episode ?? null,
					x.episodeTmdbId ?? null,
					x.episodeNumbering ?? null,
					x.score,
					x.addedAt ?? null,
					x.problem?.outcome ?? null,
				]),
			[
				[
					"trakt:episode_rating:season:62",
					"episode_rating",
					"season",
					"show",
					66,
					"tt2345678",
					2,
					null,
					null,
					null,
					7,
					"2026-10-01T10:00:00.000Z",
					null,
				],
				[
					"trakt:episode_rating:season:63",
					"episode_rating",
					"season",
					"show",
					66,
					"tt2345678",
					3,
					null,
					null,
					null,
					null,
					null,
					"invalid",
				],
				[
					"trakt:episode_rating:episode:71",
					"episode_rating",
					"episode",
					"show",
					66,
					"tt2345678",
					1,
					1,
					771,
					"tmdb",
					8,
					"2026-10-02T10:00:00.000Z",
					null,
				],
				[
					"trakt:episode_rating:episode:72",
					"episode_rating",
					"episode",
					"show",
					66,
					"tt2345678",
					1,
					2,
					772,
					"tmdb",
					9,
					null,
					null,
				],
			],
		)
		assert.doesNotMatch(parsed.warnings.map((w) => w.message).join(" "), /unsupported/)
	})

	it("keeps Trakt custom lists as unsupported observations", async () => {
		const archive = zipFixture({
			"lists-lists.json": JSON.stringify([
				{ name: "A Custom List", ids: { trakt: 91, slug: "a-custom-list" } },
			]),
		})

		const parsed = await parseImportFile("trakt", archive)

		assert.equal(parsed.observations[0].kind, "unsupported")
		assert.equal(parsed.observations[0].title, "A Custom List")
		assert.match(parsed.observations[0].problem?.reason ?? "", /custom Trakt lists/)
	})

	it("rejects an encrypted file before trying to read its contents", async () => {
		const archive = zipFixture({ "diary.csv": "secret" }, { encrypted: "diary.csv" })

		await assert.rejects(parseImportFile("letterboxd", archive), (error) => {
			assert.ok(error instanceof ImportFileError)
			assert.match(error.message, /Password-protected/)
			return true
		})
	})

	it("rejects archive paths that escape their directory", async () => {
		const archive = zipFixture({ "../diary.csv": "Date,Name\n" })

		await assert.rejects(parseImportFile("letterboxd", archive), /unsafe file path/)
	})

	it("rejects duplicate archive paths even when their case differs", async () => {
		const archive = zipFixture([
			["diary.csv", "Date,Name\n"],
			["DIARY.csv", "Date,Name\n"],
		])

		await assert.rejects(parseImportFile("letterboxd", archive), /duplicate file path/)
	})

	it("rejects an archive whose file contents fail their checksum", async () => {
		const archive = zipFixture({ "diary.csv": "Date,Name\n" }, { method: "store" })
		archive[30 + Buffer.byteLength("diary.csv")] ^= 0xff

		await assert.rejects(parseImportFile("letterboxd", archive), /corrupt/)
	})

	it("accepts and ignores safe ZIP directory entries", async () => {
		const archive = zipFixture([
			["likes/", ""],
			[
				"likes/films.csv",
				"Date,Name,Year,Letterboxd URI\n2026-10-09,The Example,2024,https://boxd.it/example\n",
			],
		])

		const parsed = await parseImportFile("letterboxd", archive)

		assert.equal(parsed.observations[0].kind, "favorite")
	})

	it("treats impossible calendar dates as unknown", async () => {
		const archive = zipFixture({
			"diary.csv":
				"Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2026-10-09,The Example,2024,https://boxd.it/example,,,,2026-02-30\n",
		})

		const parsed = await parseImportFile("letterboxd", archive)

		assert.equal(parsed.observations[0].watchedAt, null)
		assert.equal(parsed.observations[0].precision, "unknown")
	})
})

it("preserves main's Letterboxd behavior for an unclosed quoted field", async () => {
	const parsed = await parseImportFile(
		"letterboxd",
		zipFixture({
			"ratings.csv": 'Date,Name,Year,Rating\n2026-01-01,Example,2024,"4',
		}),
	)
	assert.equal(parsed.observations.length, 1)
	assert.equal(parsed.observations[0].title, "Example")
	assert.equal(parsed.observations[0].score, 8)
})

it("imports named Letterboxd lists with their metadata, rank order and per-film notes, without inventing watches or wishes", async () => {
	const archive = zipFixture({
		"lists/source-list.csv":
			'Letterboxd list export v7\nDate,Name,Tags,URL,Description\n2020-01-01,"Source list: six someday films",,https://letterboxd.com/example/list/source-list/,A list description\nPosition,Name,Year,URL,Description\n2,Second film,2002,https://letterboxd.com/film/second/,Second note\n1,First film,2001,https://letterboxd.com/film/first/,"First note\nSecond line"\n',
	})
	const parsed = await parseImportFile("letterboxd", archive)
	const list = parsed.observations.find((row) => row.kind === "list")
	assert.ok(list)
	assert.equal(list.customList?.name, "Source list: six someday films")
	assert.equal(list.customList?.description, "A list description")
	assert.deepEqual(
		list.customList?.entries.map((item) => [item.position, item.entry.title, item.note]),
		[
			[1, "First film", "First note\nSecond line"],
			[2, "Second film", "Second note"],
		],
	)
	assert.ok(parsed.observations.every((row) => row.kind !== "watch" && row.kind !== "want"))
})

it("imports Trakt archive lists separately with original names, ranked movie/show entries and notes, including explicit empty lists", async () => {
	const archive = zipFixture({
		"lists-lists.json": JSON.stringify([
			{
				name: "Mixed discoveries",
				description: "Source description",
				ids: { trakt: 91, slug: "mixed" },
				items: [
					{
						rank: 2,
						type: "show",
						show: { title: "A Show", year: 2020, ids: { tmdb: 43 } },
						notes: "Show note",
					},
					{
						rank: 1,
						type: "movie",
						movie: { title: "A Movie", year: 1995, ids: { imdb: "tt0114709" } },
						notes: "Movie note",
					},
					{
						rank: 3,
						type: "person",
						person: { name: "A person", ids: { tmdb: 12 } },
					},
				],
			},
			{ name: "An empty source list", ids: { trakt: 92 }, items: [] },
			{ name: "Split contents", ids: { trakt: 93, slug: "split" } },
		]),
		"lists-split.json": JSON.stringify([
			{
				rank: 1,
				type: "movie",
				movie: { title: "Third", year: 2001, ids: { tmdb: 3 } },
				notes: "Split note",
			},
		]),
	})
	const parsed = await parseImportFile("trakt", archive)
	const lists = parsed.observations
		.filter((row) => row.kind === "list")
		.map((row) => row.customList!)
	assert.deepEqual(
		lists.map((list) => list.name),
		["Mixed discoveries", "An empty source list", "Split contents"],
	)
	assert.deepEqual(
		lists[0].entries.map((item) => [item.position, item.entry.title, item.note]),
		[
			[1, "A Movie", "Movie note"],
			[2, "A Show", "Show note"],
			[3, "A person", ""],
		],
	)
	assert.equal(lists[0].entries[2].entry.problem?.outcome, "unsupported")
	assert.equal(lists[1].entries.length, 0)
	assert.equal(lists[2].entries[0].note, "Split note")
	assert.ok(parsed.observations.every((row) => row.kind !== "want" && row.kind !== "watch"))
})
