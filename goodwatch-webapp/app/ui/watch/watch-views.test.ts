// Watch's tabs and views: the Seen tab, Want to See, Up next's views, All shows, the
// Seen tab's kinds, and the redirect of /watch/seen.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
	seenKinds,
	seenTab,
	statusViews,
	upNextSplit,
	upNextViews,
	watchTabOf,
	watchTabsFor,
} from "./watch-views.ts"

const counts = {
	chips: {
		watching: 2,
		"on-hold": 1,
		dropped: 0,
	},
	seenShows: 4,
	seenMovies: 7,
}

test("Up next's views: Next episodes, then the statuses, with the page's view current", () => {
	const views = upNextViews("/watch/shows/watching/", counts)
	assert.deepEqual(
		views?.map((c) => c.key),
		["next-episodes", "watching", "on-hold", "dropped"],
	)
	assert.deepEqual(
		views?.filter((c) => c.here).map((c) => c.key),
		["watching"],
	)
	assert.equal(views?.[2].count, 1)
	assert.equal(views?.[2].label, "On hold")
	assert.equal(upNextViews("/watch/movies", counts), null)
	assert.equal(upNextViews("/watch/seen", counts), null)
})

test("Want to See is a tab without views of its own", () => {
	assert.equal(watchTabOf("/watch/want-to-see/"), "want")
	assert.equal(upNextViews("/watch/want-to-see", counts), null)
	assert.deepEqual(
		watchTabsFor("/watch/want-to-see")
			.filter((t) => t.here)
			.map((t) => t.key),
		["want"],
	)
})

test("Next episodes | All shows, All shows current on each status page", () => {
	const onNext = upNextSplit(upNextViews("/watch/shows", counts) ?? [])
	assert.deepEqual(
		onNext.map((c) => [c.key, c.here, c.href, c.count]),
		[
			["next-episodes", true, "/watch/shows", undefined],
			["all-shows", false, "/watch/shows/watching", 3],
		],
	)
	const onDropped = upNextSplit(upNextViews("/watch/shows/dropped", counts) ?? [])
	assert.equal(onDropped[1].here, true)
	assert.equal(upNextSplit(upNextViews("/watch/shows", null) ?? [])[1].count, undefined)
	assert.equal(statusViews(upNextViews("/watch/shows", counts) ?? []).length, 3)
})

test("/watch/seen is the Seen tab, and none of the others is current", () => {
	assert.equal(watchTabOf("/watch/seen"), "seen")
	assert.equal(watchTabOf("/watch/shows/on-hold"), "up-next")
	assert.equal(seenTab("/watch/seen/").here, true)
	assert.equal(seenTab("/watch/shows").here, false)
	assert.ok(watchTabsFor("/watch/seen").every((t) => !t.here))
	assert.equal(watchTabsFor("/watch/shows")[0].here, true)
})

test("the Seen tab's kinds keep the rest of the query", () => {
	const kinds = seenKinds("?type=movie&sort=score", counts)
	assert.deepEqual(
		kinds.map((c) => [c.key, c.here, c.href, c.count]),
		[
			["all", false, "/watch/seen?sort=score", 11],
			["movie", true, "/watch/seen?type=movie&sort=score", 7],
			["show", false, "/watch/seen?type=show&sort=score", 4],
		],
	)
	assert.equal(seenKinds("", null)[0].here, true)
	assert.equal(seenKinds("", null)[0].href, "/watch/seen")
	assert.equal(seenKinds("?type=nope", null)[0].here, true)
})

test("episode news follows My shows into Next episodes, including from another show view", () => {
	const news = { badge: "2", label: "2 shows have new episodes" }
	for (const path of ["/watch/shows", "/watch/shows/watching", "/watch/shows/dropped"]) {
		const views = upNextViews(path, counts, news) ?? []
		const split = upNextSplit(views)
		assert.deepEqual(split[0].news, news)
		assert.equal(split[1].news, undefined)
		assert.ok(statusViews(views).every((view) => view.news === undefined))
		assert.equal(split[1].count, 3)
	}
	assert.ok((upNextViews("/watch/shows", counts) ?? []).every((view) => !view.news))
	assert.equal(upNextViews("/watch/movies", counts, news), null)
})
