import assert from "node:assert/strict"
import { test } from "node:test"
import type { ProfileTitle } from "../../domain/profile.ts"
import { type StatsTitle, tasteStats } from "./taste-stats-model.ts"
import { statsForViewer } from "./taste-stats-view.ts"

let next = 1
function t(
	score: number | null,
	over: Partial<StatsTitle> = {},
	mediaType: "movie" | "show" = "movie",
): StatsTitle {
	const id = next++
	const title: ProfileTitle = {
		key: `${mediaType}-${id}`,
		mediaType,
		tmdbId: id,
		title: `T${id}`,
		year: 1970,
		poster: "/p.jpg",
		backdrop: null,
		href: `/${mediaType}/${id}`,
		score,
		gw: 70,
		date: null,
	}
	return {
		title,
		kind: mediaType,
		score,
		genres: ["Drama"],
		runtime: 100,
		budget: 1000,
		revenue: 2000,
		countries: ["US"],
		language: "en",
		essence: ["Moody"],
		tropes: [],
		episodesWatched: 0,
		...over,
	}
}

const titles = [
	...Array.from({ length: 12 }, () => t(9)),
	...Array.from({ length: 10 }, () => t(8, { kind: "anime" }, "show")),
	t(null, { episodesWatched: 40 }, "show"),
]
// Seen in creation order, so the newest seen (the anime 8s) are the opposite of the best scored (the 9s).
for (const [i, x] of titles.entries())
	x.title.date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString()
const people = new Map([[1, { id: 1, name: "Ana", profile: null }]])
const stats = tasteStats({
	titles,
	credits: titles
		.slice(0, 4)
		.map((x) => ({ personId: 1, key: x.title.key, role: "director" as const })),
	people,
	watching: 5,
	year: 2026,
})
const all = { scores: true, seen: true, shows: true, hours: true }

const withoutSeenOrder = (people: typeof stats.people.directors) =>
	people.map((p) => ({ ...p, bySeen: [] }))

test("everything visible: the stats pass through, without the date-seen lists", () => {
	assert.deepEqual(statsForViewer(stats, all), {
		...stats,
		people: {
			directors: withoutSeenOrder(stats.people.directors),
			bestDirectors: withoutSeenOrder(stats.people.bestDirectors),
			actors: withoutSeenOrder(stats.people.actors),
			composers: withoutSeenOrder(stats.people.composers),
			writers: withoutSeenOrder(stats.people.writers),
		},
		eras: {
			...stats.eras,
			decades: stats.eras.decades.map((d) => ({ ...d, bySeen: [] })),
		},
	})
	assert.ok(stats.eras.decades[0].titles.length > 0)
})

// Q75: with Scores hidden and Seen visible, title lists go by date seen, so neither their choice nor their order
// follows the scores.
test("Seen without Scores: decade and people lists go newest seen first, unscored", () => {
	const view = statsForViewer(stats, { ...all, scores: false })
	const newestFirst = [...titles]
		.filter((x) => x.score !== null)
		.sort((a, b) => (b.title.date ?? "").localeCompare(a.title.date ?? ""))
		.map((x) => x.title.key)
	const [decade] = view.eras.decades
	assert.ok(decade.titles.length > 0)
	assert.deepEqual(
		decade.titles.map((x) => x.key),
		newestFirst.slice(0, decade.titles.length),
	)
	// The best-scored panel would open with the 9s; date seen opens with the newest, an 8.
	assert.notDeepEqual(
		decade.titles.map((x) => x.key),
		stats.eras.decades[0].titles.map((x) => x.key),
	)
	const [ana] = view.people.directors
	assert.deepEqual(
		ana.titles.map((x) => x.key),
		titles
			.slice(0, 4)
			.sort((a, b) => (b.title.date ?? "").localeCompare(a.title.date ?? ""))
			.map((x) => x.title.key),
	)
	for (const list of [...view.eras.decades.map((d) => d.titles), ana.titles])
		assert.ok(list.every((x) => x.score === null))
	assert.ok(view.eras.decades.every((d) => (d.bySeen ?? []).length === 0))
	assert.deepEqual(ana.bySeen, [])
})

test("stats cached before the date-seen lists show no titles to Seen-only viewers and drop the old crowd list", () => {
	const cached = {
		...stats,
		people: {
			...stats.people,
			directors: stats.people.directors.map(({ bySeen: _dropped, ...p }) => p),
		},
		eras: {
			...stats.eras,
			decades: stats.eras.decades.map(({ bySeen: _dropped, ...d }) => ({
				...d,
				byCrowd: d.titles,
			})),
		},
	}
	const view = statsForViewer(cached, { ...all, scores: false })
	assert.ok(view.eras.decades.every((d) => d.titles.length === 0 && !("byCrowd" in d)))
	assert.ok(view.people.directors.every((p) => p.titles.length === 0))
})

test("without scores: no score numbers, averages, rating style or score-ranked lists", () => {
	const view = statsForViewer(stats, { ...all, scores: false })
	const text = JSON.stringify(view)
	assert.equal(view.style, null)
	assert.ok(view.genres.every((g) => g.average === null))
	assert.ok(view.eras.decades.every((d) => d.average === null))
	assert.ok(view.world.countries.every((c) => c.average === null))
	assert.ok(view.tags.essence.every((e) => e.average === null))
	assert.equal(view.eras.classics.length, 0)
	assert.equal(view.people.bestDirectors.length, 0)
	assert.ok(
		view.people.directors.every(
			(p) => p.average === null && p.titles.every((x) => x.score === null),
		),
	)
	assert.ok(!view.badges.some((b) => b.id === "style"))
	assert.ok(!/averaging/.test(view.badges.find((b) => b.id === "anime")?.line ?? ""))
	assert.ok(!text.includes('"score":9') && !text.includes('"score":8'))
})

test("without Seen: no facts about watched titles", () => {
	assert.equal(statsForViewer(stats, { ...all, seen: false }).facts, null)
})

test("without Shows or time watched: no episodes, no plate spinner without Shows", () => {
	assert.ok(stats.facts?.mostEpisodes)
	assert.equal(statsForViewer(stats, { ...all, hours: false }).facts?.mostEpisodes, null)
	const noShows = statsForViewer(stats, { ...all, shows: false })
	assert.equal(noShows.facts?.mostEpisodes, null)
	assert.ok(!noShows.badges.some((b) => b.id === "plates"))
	assert.ok(
		statsForViewer(stats, { ...all, hours: false }).people.directors.every((p) => p.hours === null),
	)
})

test("no title survives stats serialization without Scores or Seen", () => {
	const view = statsForViewer(stats, { ...all, scores: false, seen: false })
	assert.equal(view.facts, null)
	assert.ok(!JSON.stringify(view).includes("tmdbId"))
	assert.ok(view.eras.decades[0].count > 0)
})
