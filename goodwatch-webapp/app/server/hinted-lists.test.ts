// Streaming hints in the lists (docs/streaming-hints.md): the real list builders over stubbed hints and services. No
// Redis, Crate connection or auth is loaded.
import "node-crate"
import "./title-filter/test-alias.ts"
import assert from "node:assert/strict"
import * as nodeModule from "node:module"
import { beforeEach, test } from "node:test"
import type { StreamingHint } from "../domain/streaming-hint.ts"
import type { ViewerContext } from "./viewer.server.ts"

const { registerHooks } = nodeModule as unknown as {
	registerHooks(hooks: {
		load(url: string, context: unknown, next: (url: string, context: unknown) => unknown): unknown
	}): void
}
const STUBS: Record<string, string> = {
	"/streaming-hints.server.ts": `
		export const streamingHintsFor = (country, keys) =>
			new Map(keys.flatMap(key => country === "DE" && world.hints.has(key) ? [[key, world.hints.get(key)]] : []));`,
	"/availability-index.server.ts": `
		export const availabilityLoadedAt = () => 1;
		export const availabilityLoaded = async () => world.loaded;
		export const isOnServices = () => true;
		export const servicesFor = (_, keys) => keys.map(key => world.carried.get(key) ?? []);`,
	"/title-cards.server.ts": `
		const card = key => ({ key, media_type: "show", tmdb_id: key % 1e12, title: "Show " + key % 1e12,
			poster_path: "/p", streaming_hint: world.hints.get(key) });
		export const MAX_KEYS = 60;
		export const getDisplayFields = async keys => new Map(keys.map(key => [key, card(key)]));
		export const getTitleCards = async keys => keys.map(card);
		export const getServiceCards = async () => [];
		export const getCardServices = async (_, keys) =>
			keys.map(key => (world.carried.get(key) ?? []).map(id => ({ id, name: "Service " + id, logo_path: "/s" })));`,
	"/title-filter/index.server.ts": `
		export class SnapshotNotLoaded extends Error {}
		export const filterTitles = async input => {
			world.filtered.push(input);
			const keys = (input.universe === "catalog" ? [] : input.universe)
				.filter(key => !input.state.onMyServices || world.carried.has(key))
				.filter(key => !world.failing.has(key));
			return { keys, sortUsed: input.sort, ladder: null };
		};`,
	"/taste/index.server.ts": `
		export const loadTaste = async () => ({ signal: "some", ratings: 20, liked: 12, vector: null,
			match: keys => keys.map(() => 77), percentile: keys => keys.map(() => 50), leanings: () => [] });`,
	"/title-snapshot/format.server.ts": `
		export const getTitleSnapshot = () => null;
		export const FLAG_ADULT = 4;
		export const UNKNOWN_DAY = -2147483648;
		export const presentableAt = () => true;
		export const UNKNOWN_SCORE = 255;`,
	"/movie-runtimes.server.ts": `
		export const movieRuntimes = async keys => new Map([...keys].map(key => [key, 100]));`,
	"/user-settings.server.ts": `
		export const getUserSettings = async () => ({ country_default: world.country });`,
	"/viewer.server.ts": `
		export const countryCode = country => country || null;
		export const getMemberViewerContext = async () => world.viewer;`,
	"/inbox/count-cache.server.ts": `
		export const kindsSwitchedOn = async () => new Set(world.kinds);`,
	"/cache-identity.server.ts": "export const getLocaleFromRequest = () => ({});",
}
registerHooks({
	load(url, context, next) {
		const stub = Object.keys(STUBS).find((path) => url.endsWith(path))
		if (!stub) return next(url, context)
		const source = `const world = globalThis.hintedLists;\n${STUBS[stub]}`
		return { format: "module", source, shortCircuit: true }
	},
})

const NOW = Date.now()
const DAY = 86_400_000
const HBO_MAX = 1899
const NETFLIX = 8
const show = (id: number) => 2e12 + id
const hint = (from: number, id = HBO_MAX): StreamingHint => ({
	service: { id, ids: [id, 384], name: "HBO Max", logo: "/h", site: null },
	type: "flatrate",
	from,
})
const viewer = (services = [HBO_MAX]): ViewerContext => ({
	viewer: { kind: "member", userId: "member" },
	country: "DE",
	services,
	seen: new Set(),
	ratings: new Map(),
	skipped: new Set(),
	hidden: new Set(),
	notInterested: new Set(),
	wishlist: new Map([1, 2, 3, 4, 5].map((id) => [show(id), new Date(NOW - id)])),
	forYou: true,
})
const world = {
	hints: new Map<number, StreamingHint>(),
	carried: new Map<number, number[]>(),
	failing: new Set<number>(),
	filtered: [] as {
		universe: unknown
		state: { onMyServices: boolean; minMatch: number | null }
	}[],
	country: "DE" as string | null,
	loaded: true,
	kinds: ["available"],
	viewer: viewer(),
}
Object.assign(globalThis, { hintedLists: world })

const { ownPremieres } = await import("./own-premieres.server.ts")
const { ownServicesOf } = await import("./row-services.server.ts")
const { getDiscoverResults } = await import("./discover-results.server.ts")
const { weeklyPremieres } = await import("./inbox/weekly-premieres.server.ts")
const { defaultFilterState } = await import("../domain/filter-state.ts")

beforeEach(() => {
	world.hints = new Map([
		[show(1), hint(NOW + 3 * DAY)],
		[show(2), hint(NOW - 5 * DAY)],
		[show(3), hint(NOW - DAY)],
		[show(4), hint(NOW - DAY)],
	])
	// Netflix has show 4 too, and show 5 has no hint.
	world.carried = new Map([
		[show(4), [NETFLIX]],
		[show(5), [NETFLIX]],
	])
	world.failing = new Set()
	world.filtered = []
	world.country = "DE"
	world.loaded = true
	world.kinds = ["available"]
	world.viewer = viewer()
})

const all = [1, 2, 3, 4, 5].map(show)

test("a premiere is a title on one's own services by a hint alone: what is out first, the latest leading", () => {
	assert.deepEqual([...ownPremieres(viewer(), all, NOW).keys()], [3, 4, 2, 1].map(show))
	// With Netflix, show 4 is on their services by an offer, so no filter hides it.
	assert.deepEqual(
		[...ownPremieres(viewer([NETFLIX, HBO_MAX]), all, NOW).keys()],
		[3, 2, 1].map(show),
	)
	assert.equal(ownPremieres(viewer([NETFLIX]), all, NOW).size, 0)
	assert.equal(ownPremieres(viewer([]), all, NOW).size, 0)
})

test("a row shows the hint only where none of the member's services carries the title", async () => {
	const titles = [2, 4, 5].map((tmdbId) => ({ mediaType: "show" as const, tmdbId }))
	const rows = await ownServicesOf(viewer([NETFLIX, HBO_MAX]), titles)
	assert.deepEqual(rows["show-2"], [
		{ id: HBO_MAX, name: "HBO Max", logoPath: "/h", hint: world.hints.get(show(2)) },
	])
	assert.deepEqual(
		rows["show-4"].map(({ id, hint }) => [id, hint]),
		[[NETFLIX, undefined]],
	)
	const others = await ownServicesOf(viewer([NETFLIX]), titles)
	assert.deepEqual(Object.keys(others), ["show-4", "show-5"], "someone else's service says nothing")
})

const list = (state = {}, page = 1) =>
	getDiscoverResults(viewer(), {
		state: defaultFilterState({ onMyServices: true, notSeenYet: false, ...state }),
		sort: "popular",
		forYou: false,
		page,
		ranked: all,
		list: true,
	} as never)

test("on My services, Want to See names the premieres apart and never lists them", async () => {
	world.failing = new Set([show(2)])
	const found = await list()
	assert.deepEqual(found.keys, [4, 5].map(show), "the filter knows the offers alone")
	assert.deepEqual(
		found.premieres?.map((card) => card.key),
		[3, 4, 1].map(show),
		"show 2 fails another filter",
	)
	const [, apart] = world.filtered
	assert.equal(apart.state.onMyServices, false)
	assert.deepEqual(apart.universe, [3, 4, 2, 1].map(show))
})

test("the row belongs to My services, the first page and a list with premieres", async () => {
	assert.equal((await list({ onMyServices: false })).premieres, undefined)
	assert.equal((await list({}, 2)).premieres, undefined)
	world.hints.clear()
	assert.equal("premieres" in (await list()), false)
	const catalog = await getDiscoverResults(viewer(), {
		state: defaultFilterState({ onMyServices: true, notSeenYet: false }),
		sort: "popular",
		forYou: false,
		page: 1,
		exposure: false,
	} as never)
	assert.equal("premieres" in catalog, false, "Discover has none")
})

test("the Weekly email tells of the Want to See shows that premiered in its week on the member's services", async () => {
	const week = { start: NOW - 3 * DAY, end: NOW } as never
	const found = await weeklyPremieres("member", week)
	assert.deepEqual(
		found.map((p) => [p.id, p.service, p.premiere, p.serviceIds, p.onWishlist]),
		[
			["available:show:3", "HBO Max", true, found[0]?.serviceIds, true],
			["available:show:4", "HBO Max", true, found[0]?.serviceIds, true],
		],
	)
	assert.ok(found[0].serviceIds.includes(HBO_MAX))
	world.country = null
	assert.deepEqual(await weeklyPremieres("member", week), [], "no saved country")
	world.country = "DE"
	world.kinds = ["badge"]
	assert.deepEqual(await weeklyPremieres("member", week), [], "switched off")
	world.kinds = ["available"]
	world.loaded = false
	assert.deepEqual(await weeklyPremieres("member", week), [], "the offers aren't loaded")
})
