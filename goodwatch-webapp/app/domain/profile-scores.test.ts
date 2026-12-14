import assert from "node:assert/strict"
import { test } from "node:test"
import type { ProfileTitle } from "./profile.ts"
import {
	SCORES_PAGE_SIZE,
	scoreComparison,
	scoresChoiceOf,
	scoresPage,
	scoresParams,
} from "./profile-scores.ts"

const choice = scoresChoiceOf(new URLSearchParams())
// Exact live distribution: the old 120-per-tier cap returned 593 of these 1,010 ratings.
const titles: ProfileTitle[] = [0, 2, 10, 28, 58, 194, 313, 269, 121, 15].flatMap((n, i) =>
	Array.from({ length: n }, (_, j) => {
		const id = (i + 1) * 1000 + j
		const mediaType = j % 5 === 0 ? "show" : "movie"
		return {
			key: `${mediaType}-${id}`,
			mediaType,
			tmdbId: id,
			title: `Title ${id}`,
			year: 2020,
			poster: null,
			backdrop: null,
			href: `/${mediaType}/${id}`,
			score: i + 1,
			gw: j % 101,
			date: "2026-10-26T00:00:00Z",
		}
	}),
)

test("all 1,010 ratings are reachable exactly once, with full counts and a bounded first response", () => {
	const first = scoresPage(titles)
	assert.equal(first.counts.all, 1010)
	assert.equal(first.counts.movie + first.counts.show, 1010)
	assert.equal(
		first.tiers.reduce((n, t) => n + t.total, 0),
		1010,
	)
	assert.ok(first.tiers.every((t) => t.titles.length <= SCORES_PAGE_SIZE))
	assert.ok(first.tiers.reduce((n, t) => n + t.titles.length, 0) < 200)
	const keys: string[] = []
	for (const tier of first.tiers) {
		let current = tier
		for (;;) {
			keys.push(...current.titles.map((t) => t.key))
			if (current.next === null) break
			const batch = scoresPage(titles, choice, null, {
				tier: tier.score,
				offset: current.next,
			})
			assert.equal(batch.tiers.length, 1)
			current = batch.tiers[0]
		}
	}
	assert.equal(keys.length, 1010)
	assert.equal(new Set(keys).size, 1010)
	assert.deepEqual([...keys].sort(), titles.map((t) => t.key).sort())
})

test("all kinds and sorts apply before pagination; equal sort values have stable ordering", () => {
	for (const kind of ["all", "movie", "show"] as const)
		for (const sort of ["recent", "gw", "title"] as const) {
			const selected = { ...choice, kind, sort }
			const first = scoresPage([...titles].reverse(), selected)
			for (const tier of first.tiers) {
				const expected = titles
					.filter((t) => t.score === tier.score && (kind === "all" || t.mediaType === kind))
					.sort(
						(a, b) =>
							(sort === "title"
								? a.title.localeCompare(b.title)
								: sort === "gw"
									? (b.gw ?? -1) - (a.gw ?? -1)
									: 0) || a.key.localeCompare(b.key),
					)
				assert.equal(tier.total, expected.length)
				const actual = [...tier.titles]
				let next = tier.next
				while (next !== null) {
					const batch = scoresPage([...titles].reverse(), selected, null, {
						tier: tier.score,
						offset: next,
					}).tiers[0]
					actual.push(...batch.titles)
					next = batch.next
				}
				assert.deepEqual(
					actual.map((t) => t.key),
					expected.map((t) => t.key),
				)
			}
		}
})

test("comparison and its counts use the complete library, and cannot be enabled without a member", () => {
	const shared = titles.filter((_, i) => i % 3 === 0)
	const you = Object.fromEntries(shared.map((t) => [t.key, t.score!]))
	const page = scoresPage(titles, { ...choice, compare: "both" }, you)
	assert.equal(page.counts.all, shared.length)
	assert.deepEqual(page.shared, { count: shared.length, agree: shared.length })
	assert.equal(
		page.tiers.reduce((n, t) => n + t.total, 0),
		shared.length,
	)
	assert.ok(page.tiers.every((t) => t.titles.every((t) => you[t.key] != null)))
	assert.equal(scoresPage(titles, choice, you).shared?.count, shared.length)
	assert.equal(scoresPage(titles, { ...choice, compare: "both" }).choice.compare, "all")
	assert.deepEqual(scoresPage([], choice).tiers, [])
})

test("URL choices round trip and invalid choices use defaults", () => {
	const selected = { kind: "show", sort: "gw", compare: "both" } as const
	assert.deepEqual(scoresChoiceOf(scoresParams(selected)), selected)
	assert.deepEqual(scoresChoiceOf(new URLSearchParams("type=oops&sort=oops&both=true")), choice)
})

test("unseen excludes a score or Seen mark, keeps Wishlist titles and preserves shared totals", () => {
	const library = titles.slice(0, 4)
	const data = {
		scores: { "show-2000": { score: 2 as const, updatedAt: new Date(), review: null } },
		watchState: {
			"movie-2001": {
				state: "seen" as const,
				watchedAt: null,
				precision: "unknown" as const,
				count: 1,
				pass: 1,
				episodesWatched: 0,
				furthest: null,
				lastActivityAt: null,
			},
		},
		wishlist: { "show-3000": { createdAt: new Date(), updatedAt: new Date() } },
	}
	const you = scoreComparison(
		library.map((t) => t.key),
		data,
	)
	const unseen = scoresChoiceOf(new URLSearchParams("compare=unseen"))
	const page = scoresPage(library, unseen, you)
	assert.deepEqual(
		page.tiers.flatMap((t) => t.titles.map((title) => title.key)),
		["movie-3001", "show-3000"],
	)
	assert.deepEqual(page.counts, { all: 2, movie: 1, show: 1 })
	assert.deepEqual(page.shared, { count: 1, agree: 1 })
	assert.equal(scoresPage(library, unseen).counts.all, 4)
	assert.equal(scoresParams(unseen).toString(), "compare=unseen")
})

test("comparison links keep legacy both=1 working and preserve the filter across sorted tier pages", () => {
	const both = scoresChoiceOf(new URLSearchParams("both=1"))
	assert.equal(both.compare, "both")
	assert.equal(scoresParams(both).toString(), "compare=both")
	const filter = scoresChoiceOf(new URLSearchParams("compare=unseen&type=movie&sort=title"))
	const you = { "movie-7001": null, "movie-7002": 7 }
	const first = scoresPage(titles, filter, you).tiers.find((t) => t.score === 7)!
	assert.equal(first.total, 248)
	assert.equal(first.titles[0].key, "movie-7003")
	assert.equal(first.next, 24)
	const second = scoresPage(titles, scoresChoiceOf(scoresParams(filter)), you, {
		tier: 7,
		offset: first.next!,
	})
	assert.equal(second.tiers[0].titles[0].key, "movie-7033")
})

test("Scores sorts by last watch without publishing diary timestamps in any batch", () => {
	const library = titles.filter((t) => t.score === 7).slice(0, SCORES_PAGE_SIZE + 1)
	const latest = { ...library.pop()!, date: "2026-11-01T12:34:56Z" }
	library.push(latest)
	const unseen = { ...choice, compare: "unseen" } as const
	const first = scoresPage(library, unseen, {}).tiers[0]
	assert.equal(first.titles[0].key, latest.key)
	const next = scoresPage(library, unseen, {}, { tier: 7, offset: first.next! }).tiers[0]
	assert.equal(next.titles.length, 1)
	for (const title of [...first.titles, ...next.titles]) assert.equal(title.date, null)
	assert.equal(latest.date, "2026-11-01T12:34:56Z")
})
