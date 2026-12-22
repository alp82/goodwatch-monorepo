import assert from "node:assert/strict"
import { test } from "node:test"
// The navigation's areas: which area each page belongs to, the tabs and which one is current, Watch's chips and its
// To watch | Seen switch, the Taste row for owners, visitors and members without a handle, and the places list.
import { CheckBadgeIcon, TrophyIcon } from "@heroicons/react/24/outline"
import { GUEST, RATE_FALLBACK_PATH, SETTINGS_PATHS, member } from "../../domain/member-paths.ts"
import {
	MENU_FOOTER,
	MENU_SETUP,
	SETTINGS_COLUMN,
	SETTINGS_PLACES,
	areaKeys,
	areaOf,
	communityTabs,
	exploreTabs,
	litArea,
	menuTiles,
	placeHere,
	reviewsSwitch,
	scoresSwitch,
	tasteRow,
	watchChips,
	watchPlaceOf,
	watchTabs,
} from "./areas.ts"

const ANA = member("ana")
const NO_HANDLE = member(null)
const hereOf = (tabs: { key: string; here: boolean }[]) =>
	tabs.filter((t) => t.here).map((t) => t.key)

test("areaOf: Watch, Explore, Taste, or none", () => {
	const cases: [string, ReturnType<typeof areaOf>][] = [
		["/watch/shows", "watch"],
		["/watch/seen", "watch"],
		["/watch/for-you", "watch"],
		["/discover", "explore"],
		["/discover/movies", "explore"],
		["/new", "explore"],
		["/new/de/netflix", "explore"],
		["/hot", "explore"],
		["/movies/top", "explore"],
		["/all/moods/cozy", "explore"],
		["/shows/drama", "explore"],
		["/people", "explore"],
		["/map", "explore"],
		["/u/ana", "taste"],
		["/u/bo/stats/numbers", "taste"],
		["/settings", "taste"],
		["/settings/imports", "taste"],
		["/taste", "taste"],
		["/taste/quiz", "taste"],
		["/lists/new", "taste"],
		["/", null],
		["/movie/123-dune", null],
		["/person/1-ana", null],
		["/use-with-ai", null],
		["/discord", null],
		["/support", null],
		["/watchlist", null],
	]
	for (const [path, area] of cases) assert.equal(areaOf(path), area, path)
})

test("litArea: a guest on a profile lights no key; a member on someone else's lights Taste", () => {
	assert.equal(litArea("/u/bo", GUEST), null)
	assert.equal(litArea("/u/bo", ANA), "taste")
	assert.equal(litArea("/taste", GUEST), "taste")
	assert.equal(litArea("/watch/shows", GUEST), "watch")
})

test("areaKeys: three for members, whose profile is behind their picture; guests keep Profile", () => {
	for (const viewer of [ANA, NO_HANDLE])
		assert.deepEqual(
			areaKeys(viewer).map((a) => [a.key, a.label, a.href]),
			[
				["watch", "Watch", "/watch/shows"],
				["explore", "Explore", "/all"],
				["community", "Community", "/community"],
			],
		)
	assert.deepEqual(
		areaKeys(GUEST).map((a) => a.label),
		["Watch", "Explore", "Community", "Profile"],
	)
	assert.equal(areaKeys(GUEST)[3].href, "/taste")
})

test("every tab of every area has an icon", () => {
	const rows = [
		watchTabs("/watch/shows"),
		exploreTabs("/discover"),
		tasteRow({ pathname: "/u/ana", viewer: ANA })?.tabs ?? [],
		tasteRow({ pathname: "/u/bo", viewer: ANA })?.trailing ?? [],
		tasteRow({ pathname: "/taste", viewer: GUEST })?.tabs ?? [],
	]
	for (const tabs of rows) {
		assert.ok(tabs.length > 0)
		for (const tab of tabs) assert.ok(tab.icon, tab.key)
	}
})

test("Explore: Browse first, Top between Hot and Awards with the check badge, Awards with the trophy", () => {
	const tabs = exploreTabs("/awards")
	assert.equal(tabs.find((tab) => tab.key === "browse")?.href, "/all")
	const keys = tabs.map((t) => t.key)
	assert.deepEqual(keys, ["browse", "new", "hot", "top", "awards", "people", "map", "discover"])
	assert.deepEqual(
		tabs.map((t) => t.label),
		["Browse", "New", "Hot", "Top", "Awards", "People", "Map", "Discover"],
	)
	const icon = (key: string) => tabs.find((t) => t.key === key)?.icon
	assert.equal(icon("awards"), TrophyIcon)
	assert.equal(icon("top"), CheckBadgeIcon)
	assert.equal(areaOf("/awards/emmys/2025"), "explore")
})

test("Watch: tabs, the To watch | Seen switch and the chips for every page", () => {
	const cases: [string, string, "to-watch" | "seen" | null, string | null][] = [
		["/watch/shows", "up-next", "to-watch", "next-episodes"],
		["/watch/shows/watching", "up-next", "to-watch", "watching"],
		["/watch/shows/on-hold", "up-next", "to-watch", "on-hold"],
		["/watch/shows/dropped", "up-next", "to-watch", "dropped"],
		["/watch/seen", "up-next", "seen", null],
		["/watch/movies", "ready", null, null],
		["/watch/for-you", "for-you", null, null],
		["/watch/for-you/tropes", "for-you", null, null],
		["/watch/want-to-see", "want", null, null],
	]
	for (const [path, tab, side, chip] of cases) {
		assert.deepEqual(watchPlaceOf(path), { tab, side, chip }, path)
		assert.deepEqual(hereOf(watchTabs(path)), [tab], path)
		const chips = watchChips(path)
		assert.deepEqual(chips ? hereOf(chips.choices) : null, chip ? [chip] : null, path)
	}
	assert.equal(watchPlaceOf("/watch/nope"), null)
	assert.equal(watchPlaceOf("/watch/movies/want"), null)
	assert.equal(watchPlaceOf("/discover"), null)
})

test("Watch tabs read My shows, My movies, Recommendations, Want to See, each with its second line", () => {
	assert.deepEqual(
		watchTabs("/watch/shows").map((t) => [t.label, t.sub, t.href]),
		[
			["My shows", "Up next", "/watch/shows"],
			["My movies", "Ready to watch", "/watch/movies"],
			["Recommendations", "Curated For You", "/watch/for-you"],
			["Want to See", "Your whole list", "/watch/want-to-see"],
		],
	)
})

test("the chips point at their own tab's pages and carry counts", () => {
	assert.deepEqual(
		watchChips("/watch/shows", { watching: 40 })?.choices.map((c) => [c.label, c.count]),
		[
			["Next episodes", undefined],
			["Watching", 40],
			["On hold", undefined],
			["Dropped", undefined],
		],
	)
	assert.equal(watchChips("/watch/movies"), null)
})

test("Explore tabs: one current tab per page; Browse covers every kind; Top covers both kinds; guests' New goes to their country", () => {
	const cases: [string, string[]][] = [
		["/discover", ["discover"]],
		["/new/de", ["new"]],
		["/hot", ["hot"]],
		["/movies/top", ["top"]],
		["/shows/top", ["top"]],
		["/all/top", ["top"]],
		["/movies", ["browse"]],
		["/movies/moods/cozy", ["browse"]],
		["/movies/streaming/us/netflix", ["browse"]],
		["/shows", ["browse"]],
		["/all", ["browse"]],
		["/all/moods/cozy/comedy", ["browse"]],
		["/people", ["people"]],
		["/map", ["map"]],
		["/awards", ["awards"]],
		["/awards/oscars", ["awards"]],
		["/awards/oscars/2024", ["awards"]],
		["/awards/oscars/category/directing", ["awards"]],
	]
	for (const [path, here] of cases) assert.deepEqual(hereOf(exploreTabs(path)), here, path)
	assert.equal(
		exploreTabs("/discover", { newHref: "/new/de" }).find((t) => t.key === "new")?.href,
		"/new/de",
	)
})

test("Taste row, owner: rating and writing keep their parent tabs, the current tab per page", () => {
	const cases: [string, string[]][] = [
		["/u/ana", ["profile"]],
		["/u/ana/tropes", ["tropes"]],
		["/u/ana/badges", ["badges"]],
		["/u/ana/scores", ["scores"]],
		["/u/ana/reviews", ["reviews"]],
		["/u/ana/scores/not-rated", ["scores"]],
		["/u/ana/scores/rate", ["scores"]],
		["/u/ana/scores/rate/", ["scores"]],
		["/u/ana/reviews/write", ["reviews"]],
		["/u/ana/stats", ["stats"]],
		["/u/ana/stats/numbers", ["stats"]],
		["/u/ana/lists", ["lists"]],
		["/u/ana/lists/abc", ["lists"]],
	]
	for (const [path, here] of cases) {
		const row = tasteRow({
			pathname: path,
			viewer: ANA,
			counts: { scores: 300 },
		})
		assert.ok(row, path)
		assert.deepEqual(hereOf(row.tabs), here, path)
		assert.deepEqual(
			row.tabs.map((t) => t.label),
			["Taste", "Tropes", "Scores", "Reviews", "Lists", "Badges", "Stats"],
		)
		assert.deepEqual(row.trailing, [])
		assert.equal(row.tabs[2].count, 300)
	}
	assert.equal(tasteRow({ pathname: "/u/ana", viewer: ANA })?.tabs[0].href, "/u/ana")
	for (const path of ["/watch/shows", "/settings", "/settings/imports"])
		assert.equal(tasteRow({ pathname: path, viewer: ANA }), null, path)
})

test("Taste row: rating and writing shortcuts stay out of visitor tabs", () => {
	for (const [path, search, viewer] of [
		["/u/ana", "?as=visitor", ANA],
		["/u/ana/scores", "?as=visitor", ANA],
		["/u/bo", "", ANA],
		["/u/bo/scores", "", ANA],
		["/u/bo", "", GUEST],
	] as const) {
		const row = tasteRow({ pathname: path, search, viewer })
		assert.ok(row, path)
		const keys = row.tabs.concat(row.trailing).map((t) => t.key)
		assert.ok(!keys.includes("review"))
		assert.ok(!keys.includes("rate"), `${path}${search}`)
	}
})

test("Taste row, owner as visitor: visitor tabs keep ?as=visitor", () => {
	const row = tasteRow({
		pathname: "/u/ana/stats",
		search: "?as=visitor",
		viewer: ANA,
	})
	assert.ok(row)
	assert.equal(row.label, "Profile")
	assert.equal(row.asVisitor, true)
	assert.equal(row.tabs[0].href, "/u/ana?as=visitor")
	assert.equal(row.tabs.find((t) => t.key === "reviews")?.href, "/u/ana/reviews?as=visitor")
	assert.deepEqual(
		row.trailing.map((t) => t.href),
		["/u/ana/seen?as=visitor", "/u/ana/want?as=visitor", "/u/ana/shows?as=visitor"],
	)
})

test("Taste row, someone else's profile: a member sees the Taste chrome, a guest sees @handle without the area icon", () => {
	const asMember = tasteRow({ pathname: "/u/bo/seen", viewer: ANA })
	assert.ok(asMember)
	assert.equal(asMember.label, "@bo")
	assert.equal(asMember.areaIcon, true)
	assert.deepEqual(hereOf(asMember.trailing), ["seen"])
	assert.deepEqual(hereOf(tasteRow({ pathname: "/u/bo/want", viewer: ANA })?.trailing ?? []), [
		"wishlist",
	])
	assert.equal(asMember.tabs[0].href, "/u/bo")
	const asGuest = tasteRow({ pathname: "/u/bo", viewer: GUEST })
	assert.ok(asGuest)
	assert.equal(asGuest.areaIcon, false)
	assert.equal(asGuest.label, "@bo")
	assert.deepEqual(
		asGuest.trailing.map((t) => t.label),
		["Seen", "Want to See", "Shows"],
	)
})

test("Taste row: visible and mark narrow the tabs; marks show to the owner only", () => {
	const visible = (tab: string) => tab !== "tropes" && tab !== "wishlist"
	const mark = (tab: string) => (tab === "lists" ? ("me" as const) : undefined)
	const owner = tasteRow({ pathname: "/u/ana", viewer: ANA, visible, mark })
	assert.deepEqual(
		owner?.tabs.map((t) => t.key),
		["profile", "scores", "reviews", "lists", "badges", "stats"],
	)
	assert.equal(owner?.tabs.find((t) => t.key === "lists")?.mark, "me")
	const visitor = tasteRow({ pathname: "/u/ana", viewer: GUEST, visible, mark })
	assert.deepEqual(
		visitor?.trailing.map((t) => t.key),
		["seen", "shows"],
	)
	assert.equal(visitor?.tabs.at(-1)?.mark, undefined)
})

test("Profile row without a profile: Taste → /taste, Rate more → /taste/quiz, Lists", () => {
	for (const [path, viewer, here] of [
		["/taste", NO_HANDLE, "profile"],
		["/taste/quiz", NO_HANDLE, "rate"],
		["/lists/mine", NO_HANDLE, "lists"],
		["/taste", GUEST, "profile"],
		["/taste/quiz", GUEST, "rate"],
		["/lists/new", GUEST, "lists"],
	] as const) {
		const row = tasteRow({ pathname: path, viewer })
		assert.ok(row, path)
		assert.equal(row.handle, null)
		assert.equal(row.label, "Profile")
		assert.deepEqual(
			row.tabs.map((t) => [t.label, t.href]),
			[
				["Taste", "/taste"],
				["Rate more", "/taste/quiz"],
				["Lists", viewer === GUEST ? "/lists/new" : "/lists/mine"],
			],
		)
		assert.deepEqual(hereOf(row.tabs), [here], path)
	}
})

test("Scores switch: Scored, Not rated and Rate more stay together", () => {
	const sw = scoresSwitch("ana", "/u/ana/scores/not-rated", {
		scored: 300,
		notRated: 12,
	})
	assert.deepEqual(
		sw?.choices.map((c) => [c.label, c.href, c.here, c.count]),
		[
			["Scored", "/u/ana/scores", false, 300],
			["Not rated", "/u/ana/scores/not-rated", true, 12],
			["Rate more", "/u/ana/scores/rate", false, undefined],
		],
	)
	for (const [path, key] of [
		["/u/ana/scores", "scored"],
		["/u/ana/scores/rate/", "rate"],
	]) {
		assert.deepEqual(
			scoresSwitch("ana", path)
				?.choices.filter((t) => t.here)
				.map((t) => t.key),
			[key],
		)
	}
	assert.equal(scoresSwitch("ana", "/u/ana/stats"), null)
})

test("Menu: the tiles are the profile's tabs, and repeat nothing the areas already show", () => {
	assert.deepEqual(
		menuTiles(ANA).map((p) => [p.label, p.href]),
		[
			["Tropes", "/u/ana/tropes"],
			["Scores", "/u/ana/scores"],
			["Reviews", "/u/ana/reviews"],
			["Lists", "/u/ana/lists"],
			["Badges", "/u/ana/badges"],
			["Stats", "/u/ana/stats"],
		],
	)
	// Without a handle the picture leads to picking one, so Taste has a tile too.
	assert.deepEqual(
		menuTiles(NO_HANDLE).map((p) => [p.label, p.href]),
		[
			["Taste", "/taste"],
			["Rate more", "/taste/quiz"],
			["Lists", "/lists/mine"],
		],
	)
	const areas = new Set([
		...areaKeys(ANA).map((area) => area.href),
		...[...watchTabs("/"), ...exploreTabs("/"), ...communityTabs("/")].map((tab) => tab.href),
	])
	for (const place of [...menuTiles(ANA), ...menuTiles(NO_HANDLE), ...MENU_SETUP])
		assert.ok(!areas.has(place.href ?? ""), place.id)
})

test("Menu: Set up has one Settings row; the Settings column keeps every settings row", () => {
	assert.deepEqual(
		MENU_SETUP.map((p) => [p.label, p.href]),
		[
			["Settings", SETTINGS_PATHS.home],
			["Import", SETTINGS_PATHS.imports],
			["Use with AI", "/use-with-ai"],
		],
	)
	const menu = new Set([...menuTiles(ANA), ...MENU_SETUP, ...MENU_FOOTER].map((p) => p.id))
	const column = new Set(SETTINGS_COLUMN.flatMap((g) => g.places.map((p) => p.id)))
	for (const p of SETTINGS_PLACES) {
		assert.ok(column.has(p.id), p.id)
		assert.ok(!menu.has(p.id), p.id)
	}
})

test("Menu: the footer has real addresses, Feedback acts instead of navigating", () => {
	const href = (id: string) => MENU_FOOTER.find((p) => p.id === id)?.href
	assert.equal(href("how-it-works"), "/how-it-works")
	assert.equal(href("about"), "/about")
	const feedback = MENU_FOOTER.find((p) => p.id === "feedback")
	assert.equal(feedback?.href, undefined)
	assert.equal(feedback?.action, "feedback")
	for (const p of [...menuTiles(ANA), ...MENU_SETUP, ...MENU_FOOTER])
		assert.ok(p.href || p.action, p.id)
})

test("placeHere: All settings only on /settings, other rows on their page and below", () => {
	const all = SETTINGS_COLUMN.flatMap((g) => g.places)
	const here = (path: string) => all.filter((p) => placeHere(p, path)).map((p) => p.id)
	assert.deepEqual(here("/settings"), ["settings"])
	assert.deepEqual(here("/settings/imports"), ["imports"])
	assert.deepEqual(here("/settings/services/"), ["services"])
})

test("Review more and All reviews are siblings under Reviews", () => {
	const all = reviewsSwitch("ana", "/u/ana/reviews")
	assert.deepEqual(
		all.choices.map((t) => [t.label, t.href, t.here]),
		[
			["All reviews", "/u/ana/reviews", true],
			["Review more", "/u/ana/reviews/write", false],
		],
	)
	assert.deepEqual(
		reviewsSwitch("ana", "/u/ana/reviews/write/")
			.choices.filter((t) => t.here)
			.map((t) => t.key),
		["review"],
	)
})
