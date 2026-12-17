import "../title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import { parseFrameStills } from "./frame-stills.server.ts"
import { EPHEMERAL, type Component, type GuestTitle } from "./cards.ts"
import { commands } from "./commands.ts"
import { TROPES } from "../../domain/tropes/catalog.ts"
import type { Dependencies, Interaction } from "./router.server.ts"
import type { RandomRequest } from "./random.server.ts"
// After the alias above: the trope filters import extensionless paths.
const {
	RANDOM_TROPES,
	parseRandomId,
	randomId,
	randomTropeCard,
	revealId,
	titleCode,
	titleOfCode,
	pickOne,
} = await import("./random-cards.ts")
const { textLength } = await import("./cards.ts")
const { DEFINING_TITLES_SQL, cachedDefiningTitles, loadDefiningTitles, randomCard } =
	await import("./random.server.ts")

function all(parts: Component[]): Component[] {
	return parts.flatMap((p) => [
		p,
		...all(p.components ?? []),
		...(p.accessory ? [p.accessory] : []),
	])
}
const labels = (card: { components: Component[] }) =>
	all(card.components)
		.map((c) => c.label)
		.filter(Boolean)
const button = (card: { components: Component[] }, label: string) =>
	all(card.components).find((c) => c.label === label)
const film = (id: string, name: string, extra: Partial<GuestTitle> = {}): GuestTitle => ({
	id,
	name,
	year: 2001,
	poster_url: "https://image.tmdb.org/t/p/w342/p.jpg",
	backdrop_url: "https://image.tmdb.org/t/p/w780/b.jpg",
	goodwatch_score: 82,
	...extra,
})
const netflix = {
	state: "available",
	offers: [
		{
			service_id: 8,
			name: "Netflix",
			offer_type: "flatrate",
			stream_link: "",
			url: "https://www.netflix.com/title/1",
		},
	],
}
/** Draws the first item, or the second when the first is excluded. */
const first = () => 0

function request(over: Partial<RandomRequest>): RandomRequest {
	return {
		kind: "title",
		memberId: null,
		country: "US",
		services: [],
		guest: async () => ({ items: [] }),
		member: async () => ({ items: [] }),
		emojis: {},
		linkUrl: "https://goodwatch.app/discord/link",
		random: first,
		reads: {},
		...over,
	}
}

test("One /random command with the five subcommands joins the registry for both installs and all contexts", () => {
	assert.equal(commands.length, 20)
	const random = commands.find((c) => c.name === "random")!
	assert.deepEqual(random.integration_types, [0, 1])
	assert.deepEqual(random.contexts, [0, 1, 2])
	const subs = random.options as { name: string; type: number; options?: unknown[] }[]
	assert.deepEqual(
		subs.map((s) => s.name),
		["title", "trope", "gem", "next", "frame"],
	)
	assert.ok(subs.every((s) => s.type === 1))
	assert.deepEqual(subs.find((s) => s.name === "gem")!.options, [
		{
			name: "service",
			description: "Streaming service in your country",
			type: 3,
			autocomplete: true,
		},
	])
	assert.ok(subs.filter((s) => s.name !== "gem").every((s) => !s.options?.length))
})

test("Random custom IDs round-trip, stay within 100 characters and reject anything else", () => {
	assert.equal(titleOfCode(titleCode("movie:603")), "movie:603")
	assert.equal(titleOfCode(titleCode("show:9999999999")), "show:9999999999")
	for (const [kind, last, service] of [
		["title", "movie:603", undefined],
		["trope", "RunningGag", undefined],
		["gem", "show:1399", 8],
		["gem", undefined, 337],
		["next", undefined, undefined],
		["frame", "movie:11", undefined],
	] as const) {
		const id = randomId(kind, last, service)
		assert.ok(id.length <= 100)
		assert.deepEqual(parseRandomId(id), {
			kind,
			...(last ? { last } : {}),
			...(service ? { service } : {}),
		})
	}
	const reveal = revealId("movie:603", "/icmmSD4vTTDKOq2vvdulafOGw93.jpg")
	assert.ok(reveal.length <= 100)
	assert.doesNotMatch(reveal, /mgr|603/)
	assert.deepEqual(parseRandomId(reveal), {
		kind: "reveal",
		last: "movie:603",
		image: "/icmmSD4vTTDKOq2vvdulafOGw93.jpg",
	})
	const longReveal = revealId("movie:9999999999", "/" + "a".repeat(48) + ".jpg")
	assert.ok(longReveal.length <= 100)
	assert.deepEqual(parseRandomId(longReveal), {
		kind: "reveal",
		last: "movie:9999999999",
		image: "/" + "a".repeat(48) + ".jpg",
	})
	// Forged image swap or tampered token cannot reveal a movie.
	const swappedImage = reveal.replace("icmmSD4vTTDKOq2vvdulafOGw93.jpg", "otherframe1234567890.jpg")
	assert.deepEqual(parseRandomId(swappedImage), { kind: "reveal" })
	const tamperedToken = "gw1:random:reveal:" + (reveal[18] === "A" ? "B" : "A") + reveal.slice(19)
	assert.deepEqual(parseRandomId(tamperedToken), { kind: "reveal" })
	// Unrevealed frame reroll hides the movie ID too, and a stale token still allows drawing again.
	const frameBtn = randomId("frame", "movie:603")
	assert.ok(frameBtn.length <= 100)
	assert.doesNotMatch(frameBtn, /mgr|603/)
	assert.deepEqual(parseRandomId(frameBtn), { kind: "frame", last: "movie:603" })
	assert.deepEqual(parseRandomId("gw1:random:frame:" + "A".repeat(26)), { kind: "frame" })
	for (const bad of [
		"gw1:random:wheel",
		"gw1:random:title:x1",
		"gw1:random:trope:Not-A-Trope",
		"gw1:random:frame:mgr",
		"gw1:random:reveal:mgr:icmmSD4vTTDKOq2vvdulafOGw93.jpg",
		"gw1:random:reveal:m1",
		"gw1:random:reveal:m1:../a.jpg",
		"gw1:random:gem:-:s0",
		"gw1:random:title:m1:extra",
	])
		assert.equal(parseRandomId(bad), null, bad)
})

test("A draw skips the previous result when it can, and the only option stays drawable", () => {
	const items = ["a", "b", "c"]
	assert.equal(
		pickOne(items, "a", (x) => x, first),
		"b",
	)
	assert.equal(
		pickOne(["a"], "a", (x) => x, first),
		"a",
	)
	assert.equal(
		pickOne([], "a", (x) => x, first),
		undefined,
	)
	assert.equal(
		pickOne(
			items,
			undefined,
			(x) => x,
			() => 0.99,
		),
		"c",
	)
})

test("/random title draws a similar member first, then one of their favorites, and rechecks the viewer's score", async () => {
	const reads: string[] = []
	const card = await randomCard(
		request({
			memberId: "me",
			last: "movie:1",
			reads: {
				// The first member has one favorite (the previous draw), the second has two.
				similarPicks: async () => [["movie:1"], ["movie:2", "movie:3"]],
			},
			member: async (name, args) => {
				reads.push(name + " " + (args.title_id ?? ""))
				if (args.title_id === "movie:2")
					return { title: film("movie:2", "Scored since"), member: { score: 7 } }
				return { title: film(String(args.title_id), "Hidden twin pick"), member: {} }
			},
		}),
	)
	const json = JSON.stringify(card)
	assert.ok(card.flags & EPHEMERAL)
	assert.match(json, /A wildcard for your taste/)
	assert.match(json, /Hidden twin pick/)
	assert.match(json, /Someone with similar taste loved this/)
	assert.doesNotMatch(json, /Scored since|@/)
	assert.deepEqual(reads, ["get_title movie:2", "get_title movie:3"])
	assert.deepEqual(labels(card), ["Random", "Open title", "Share to channel"])
	assert.deepEqual(parseRandomId(String(button(card, "Random")!.custom_id)), {
		kind: "title",
		last: "movie:3",
	})
})

test("/random title without similar members uses the member's own taste, and guests get popular well-rated titles", async () => {
	const asked: Record<string, unknown>[] = []
	const member = await randomCard(
		request({
			memberId: "me",
			reads: { similarPicks: async () => [] },
			member: async (name, args) => {
				if (name === "discover_titles") {
					asked.push({ ...args })
					return { items: [{ id: "movie:5" }] }
				}
				return { title: film("movie:5", "Taste pick"), member: {} }
			},
		}),
	)
	assert.equal(asked[0].order, "for_you")
	assert.equal(asked[0].exclude_seen, true)
	assert.match(JSON.stringify(member), /Picked for your taste/)
	assert.equal(button(member, "Random")!.disabled, true)

	const guestArgs: Record<string, unknown>[] = []
	const guest = await randomCard(
		request({
			guest: async (name, args) => {
				if (name === "discover_titles") {
					guestArgs.push({ ...args })
					return { items: [{ id: "movie:7" }, { id: "movie:8" }] }
				}
				return { title: film(String(args.title_id), "Crowd favorite") }
			},
		}),
	)
	assert.equal(guestArgs[0].order, "popularity")
	assert.equal(guestArgs[0].minimum_score, 75)
	assert.match(JSON.stringify(guest), /Popular and well rated/)
	assert.deepEqual(labels(guest), ["Random", "Open title", "Link GoodWatch", "Share to channel"])
	assert.equal(button(guest, "Link GoodWatch")!.url, "https://goodwatch.app/discord/link")
})

test("Random tropes leave out endings, unmarked spoilers and sensitive or crude tropes", () => {
	assert.ok(RANDOM_TROPES.length > 50)
	assert.ok(RANDOM_TROPES.every((t) => t.group !== "endings" && !t.spoilersOff))
	assert.ok(RANDOM_TROPES.length < TROPES.length)
})

test("/random trope leads with the intro's first paragraph and lists defining titles at the bottom", async () => {
	const [a, b] = RANDOM_TROPES
	const card = await randomCard(
		request({
			kind: "trope",
			last: a.id,
			reads: {
				tropeIntros: async () =>
					new Map([
						[a.id, "First trope paragraph."],
						[b.id, "A joke that keeps coming back, each time a little funnier."],
					]),
				definingTitles: async (trope) =>
					trope.id === b.id
						? [
								film("movie:11", "Airplane!", { year: 1980 }),
								film("show:2", "Arrested Development"),
							]
						: [],
			},
		}),
	)
	const texts = all(card.components)
		.filter((c) => c.type === 10)
		.map((c) => String(c.content))
	assert.match(texts[0], new RegExp("^## " + b.label))
	assert.equal(texts[1], "### A joke that keeps coming back, each time a little funnier.")
	assert.match(texts.at(-1)!, /Defining titles/)
	assert.match(
		texts.at(-1)!,
		/\[Airplane! \(1980\)\]\(https:\/\/goodwatch\.app\/movie\/11-airplane\)/,
	)
	assert.doesNotMatch(JSON.stringify(card), /First trope paragraph/)
	assert.deepEqual(labels(card), ["Random", "Open trope", "Share to channel"])
	assert.match(String(button(card, "Open trope")!.url), /^https:\/\/goodwatch\.app\//)
})

test("/random trope shows its write-up heading sized on every line, within Discord's text limit", () => {
	const [trope] = RANDOM_TROPES
	const lines = ["First line of the write-up.", "", "  ", "Second line, " + "and more ".repeat(400)]
	const card = randomTropeCard(trope, lines.join("\n"), [film("movie:11", "Airplane!")], {
		only: false,
		url: "https://goodwatch.app/tropes/x",
	})
	const texts = all(card.components)
		.filter((c) => c.type === 10)
		.map((c) => String(c.content))
	assert.match(texts[0], /^## .+\n-# Random trope$/)
	const body = texts[1].split("\n")
	assert.equal(body.length, 4)
	assert.deepEqual(
		body.filter((line) => line.trim()),
		body.filter((line) => line.startsWith("### ") && line.length > 4),
	)
	assert.deepEqual(body.slice(1, 3), ["", ""])
	assert.doesNotMatch(texts[1], /###\s*(\n|$)/)
	assert.ok(textLength(card.components) <= 4000)
	assert.match(texts.at(-1)!, /^\*\*Defining titles\*\*\n/)
})

test("Private and shared trope headings escape copy and fit even with hundreds of short lines", () => {
	const [trope] = RANDOM_TROPES
	const titles = [1, 2, 3].map((i) => film("movie:" + i, "Long title ".repeat(30)))
	for (const share of [false, true]) {
		const card = randomTropeCard(
			trope,
			"### Already headed\n**bold** @everyone [link](https://example.com)\n" + "x\n".repeat(750),
			titles,
			{
				only: false,
				share,
				url: "https://goodwatch.app/tropes/x",
			},
		)
		const texts = all(card.components)
			.filter((c) => c.type === 10)
			.map((c) => String(c.content))
		const lines = texts[1].split("\n")
		assert.equal(lines[0], "### Already headed")
		assert.equal(lines[1], "### \\*\\*bold\\*\\* ＠everyone \\[link\\](https://example.com)")
		assert.ok(lines.slice(2).every((line) => /^### .+/.test(line)))
		assert.match(texts[2], /Defining titles/)
		assert.ok(textLength(card.components) <= 4000)
		assert.deepEqual(card.allowed_mentions, { parse: [] })
	}
})

test("Defining titles read uses indexed content_length without GROUP BY, deduplicates rows, and never caches before snapshot loads", async () => {
	assert.match(DEFINING_TITLES_SQL, /content_length/)
	assert.doesNotMatch(DEFINING_TITLES_SQL, /char_length\s*\(\s*content\s*\)|GROUP BY/i)
	assert.match(DEFINING_TITLES_SQL, /LIMIT 200\b/)

	let ready = false
	let calls = 0
	const read = cachedDefiningTitles(async (trope) => {
		calls++
		return loadDefiningTitles(trope, {
			query: async () =>
				[
					{ media_type: "movie", media_tmdb_id: 11 },
					{ media_type: "movie", media_tmdb_id: 11 }, // duplicate under another trope name
					{ media_type: "movie", media_tmdb_id: 12 }, // adult
					{ media_type: "show", media_tmdb_id: 2 },
				] as never,
			getTitleSnapshot: () =>
				ready
					? {
							facts: (key) =>
								key === 1_000_000_000_012
									? { adult: true, hasPoster: true, score: 80, votes: 50000 }
									: { adult: false, hasPoster: true, score: 85, votes: 50000 },
						}
					: null,
			getDisplayFields: async (keys) =>
				new Map(
					keys.map((key) => [
						key,
						key >= 2e12
							? {
									media_type: "show" as const,
									tmdb_id: 2,
									title: "Arrested Development",
									release_year: 2003,
									poster_path: "/ad.jpg",
									goodwatch_overall_score_normalized_percent: 88,
								}
							: {
									media_type: "movie" as const,
									tmdb_id: 11,
									title: "Airplane!",
									release_year: 1980,
									poster_path: "/ap.jpg",
									goodwatch_overall_score_normalized_percent: 80,
								},
					]),
				),
		})
	})

	const trope = RANDOM_TROPES[0]
	assert.deepEqual(await read(trope), [])
	assert.equal(calls, 1)
	ready = true
	const titles = await read(trope)
	assert.deepEqual(
		titles.map((t) => t.id),
		["movie:11", "show:2"],
	)
	assert.equal(calls, 2)
	// Cached on the next call once snapshot was ready.
	assert.deepEqual(
		(await read(trope)).map((t) => t.id),
		["movie:11", "show:2"],
	)
	assert.equal(calls, 2)
})

test("/random gem asks Discover for 75+ titles with 1,000 to 9,999 ratings and rechecks offers on the chosen service", async () => {
	const asked: Record<string, unknown>[] = []
	const card = await randomCard(
		request({
			kind: "gem",
			service: 8,
			guest: async (name, args) => {
				if (name === "get_discover_filters")
					return {
						providers: [
							{ id: 8, name: "Netflix" },
							{ id: 9, name: "Prime Video" },
						],
					}
				if (name === "discover_titles") {
					asked.push({ ...args })
					return { items: [{ id: "movie:21" }, { id: "movie:22" }] }
				}
				// The first draw left Netflix since Discover's index was built.
				return args.title_id === "movie:21"
					? { title: film("movie:21", "Gone gem", { availability: { offers: [] } }) }
					: { title: film("movie:22", "Quiet gem", { availability: netflix }) }
			},
			reads: { votes: async () => 4321 },
		}),
	)
	assert.equal(asked[0].minimum_score, 75)
	assert.equal(asked[0].min_votes, 1000)
	assert.equal(asked[0].max_votes, 9999)
	assert.deepEqual(asked[0].providers, [8])
	const json = JSON.stringify(card)
	assert.match(json, /Under the radar/)
	assert.match(json, /Netflix · the United States|Netflix · United States/)
	assert.match(json, /Quiet gem/)
	assert.match(json, /4,321 ratings/)
	assert.doesNotMatch(json, /Gone gem/)
	assert.deepEqual(labels(card), ["Random", "Netflix", "Open title", "Share to channel"])
	assert.deepEqual(parseRandomId(String(button(card, "Random")!.custom_id)), {
		kind: "gem",
		last: "movie:22",
		service: 8,
	})
})

test("/random gem uses a member's saved services and refuses a service from elsewhere", async () => {
	const asked: Record<string, unknown>[] = []
	await randomCard(
		request({
			kind: "gem",
			memberId: "me",
			services: [8, 337],
			member: async (name, args) => {
				if (name === "discover_titles") {
					asked.push({ ...args })
					return { items: [{ id: "movie:21" }] }
				}
				return { title: film("movie:21", "Gem", { availability: netflix }), member: {} }
			},
		}),
	)
	assert.equal(asked[0].on_my_services, true)
	assert.equal(asked[0].exclude_seen, true)
	const refused = await randomCard(
		request({
			kind: "gem",
			service: 999,
			guest: async () => ({ providers: [{ id: 8, name: "Netflix" }] }),
		}),
	)
	assert.match(JSON.stringify(refused), /Choose a service from \/random gem/)
})

test("/random gem for a linked member with an explicit service or no saved services keeps exclude_seen and checks live offers for that scope", async () => {
	const prime = {
		state: "available",
		offers: [
			{
				service_id: 9,
				name: "Prime Video",
				offer_type: "flatrate",
				stream_link: "",
				url: "https://www.amazon.com/dp/1",
			},
		],
	}
	const memberAsked: Record<string, unknown>[] = []
	const guestTitlePlaces: unknown[] = []
	const picked = await randomCard(
		request({
			kind: "gem",
			memberId: "me",
			country: "DE",
			services: [8],
			service: 9,
			member: async (name, args) => {
				if (name === "discover_titles") {
					memberAsked.push({ ...args })
					return { items: [{ id: "movie:41" }] }
				}
				// Member get_title only evaluates saved services ([8]), never Prime Video ([9]).
				return {
					title: film("movie:41", "Prime gem", { availability: { offers: [] } }),
					member: {},
				}
			},
			guest: async (name, args, place) => {
				if (name === "get_discover_filters") return { providers: [{ id: 9, name: "Prime Video" }] }
				if (name === "get_title") {
					guestTitlePlaces.push(place)
					return { title: film(String(args.title_id), "Prime gem", { availability: prime }) }
				}
				throw new Error("Unexpected guest discover for linked member: " + name)
			},
		}),
	)
	assert.equal(memberAsked.length, 1)
	assert.deepEqual(memberAsked[0].providers, [9])
	assert.equal(memberAsked[0].exclude_seen, true)
	assert.equal(memberAsked[0].streaming_country, "DE")
	assert.deepEqual(guestTitlePlaces, [{ country: "DE", services: [9] }])
	assert.match(JSON.stringify(picked), /Prime gem/)
	assert.match(JSON.stringify(picked), /Prime Video · Germany/)

	const anyServicePlaces: unknown[] = []
	const noSaved = await randomCard(
		request({
			kind: "gem",
			memberId: "me",
			country: "US",
			services: [],
			member: async (name) => {
				if (name === "discover_titles") return { items: [{ id: "movie:42" }] }
				// Without saved services, member get_title returns needs_selection (no offers).
				return { title: film("movie:42", "Any gem", { availability: { offers: [] } }), member: {} }
			},
			guest: async (name, args, place) => {
				if (name === "get_title") {
					anyServicePlaces.push(place)
					return { title: film(String(args.title_id), "Any gem", { availability: netflix }) }
				}
				return { items: [] }
			},
		}),
	)
	assert.deepEqual(anyServicePlaces, [{ country: "US", services: [] }])
	assert.match(JSON.stringify(noSaved), /Any gem/)
})

test("/random next spins only a linked member's Wishlist on their services; guests get the link hint", async () => {
	const guest = await randomCard(request({ kind: "next" }))
	assert.match(JSON.stringify(guest), /Link GoodWatch/)
	assert.match(JSON.stringify(guest), /\/random next/)

	const unsaved = await randomCard(request({ kind: "next", memberId: "me" }))
	assert.match(JSON.stringify(unsaved), /Save your streaming services/)

	const asked: Record<string, unknown>[] = []
	const card = await randomCard(
		request({
			kind: "next",
			memberId: "me",
			services: [8],
			member: async (name, args) => {
				if (name === "discover_titles") {
					asked.push({ ...args })
					return { items: [{ id: "show:30" }], total: 1 }
				}
				return { title: film("show:30", "Wished show", { availability: netflix }), member: {} }
			},
		}),
	)
	assert.equal(asked[0].wishlist_only, true)
	assert.equal(asked[0].on_my_services, true)
	const json = JSON.stringify(card)
	assert.match(json, /## Random next/)
	assert.match(json, /Wished show/)
	assert.deepEqual(labels(card), ["Random", "Netflix", "Open title", "Share to channel"])
	assert.equal(button(card, "Random")!.disabled, true)
})

test("/random frame shows a textless backdrop without naming the movie, and Reveal names it privately", async () => {
	const guest: RandomRequest["guest"] = async (name, args) =>
		name === "discover_titles"
			? { items: [{ id: "movie:603" }, { id: "movie:604" }] }
			: { title: film(String(args.title_id), "The Matrix", { year: 1999 }) }
	const card = await randomCard(
		request({
			kind: "frame",
			guest,
			reads: {
				frames: async (id) => (id === "movie:603" ? ["/icmmSD4vTTDKOq2vvdulafOGw93.jpg"] : []),
			},
		}),
	)
	const json = JSON.stringify(card)
	assert.doesNotMatch(json, /Matrix|1999|mgr|603/)
	const gallery = all(card.components).find((c) => c.type === 12)!
	assert.deepEqual(gallery.items, [
		{
			media: { url: "https://image.tmdb.org/t/p/w1280/icmmSD4vTTDKOq2vvdulafOGw93.jpg" },
			description: "Mystery movie frame",
		},
	])
	assert.deepEqual(labels(card), ["Reveal title", "Random", "Share to channel"])
	const reveal = parseRandomId(String(button(card, "Reveal title")!.custom_id))!
	let memberCalled = false
	const revealed = await randomCard(
		request({
			kind: "reveal",
			memberId: "me",
			last: reveal.last,
			image: reveal.image,
			guest,
			member: async () => {
				memberCalled = true
				throw new Error("Reveal should use public title read")
			},
		}),
	)
	assert.equal(memberCalled, false)
	const shown = JSON.stringify(revealed)
	assert.match(shown, /The Matrix \(1999\)/)
	assert.match(shown, /icmmSD4vTTDKOq2vvdulafOGw93/)
	assert.doesNotMatch(JSON.stringify(all(revealed.components).find((c) => c.type === 12)), /Matrix/)
	assert.deepEqual(labels(revealed), ["Open title", "Random", "Share to channel"])
	const expired = await randomCard(request({ kind: "reveal", guest }))
	assert.match(JSON.stringify(expired), /This frame expired/)
})

const { routeInteraction } = await import("./router.server.ts")
async function run(interaction: Partial<Interaction>, deps: Partial<Dependencies>) {
	let body!: { flags: number; components: Component[] }
	const tracked: string[] = []
	let log = ""
	let done!: () => void
	const finished = new Promise<void>((resolve) => {
		done = resolve
	})
	const ack = await routeInteraction(
		{
			type: 2,
			application_id: "app",
			token: "token",
			id: "1",
			user: { id: "user" },
			locale: "en-US",
			...interaction,
		} as Interaction,
		{
			take: async () => ({ allowed: true, store: "memory" }),
			linkedUser: async () => "member-1",
			memberRead: async (_user, name, args) =>
				name === "get_settings"
					? { country: "US", service_ids: [8] }
					: name === "discover_titles"
						? { items: [{ id: "movie:5" }, { id: "movie:6" }] }
						: { title: film(String(args.title_id), "Routed pick"), member: {} },
			read: async () => ({ items: [] }),
			emojis: async () => ({}),
			titleStore: async () => null,
			getGuild: async () => null,
			trackCard: (user, action) => tracked.push(user + " " + action),
			edit: async (_a, _t, b) => {
				body = b as typeof body
			},
			log: (line) => {
				log = line
				done()
			},
			randomReads: { similarPicks: async () => [] },
			...deps,
		},
	)
	await finished
	return { ack, body, tracked, log }
}

test("/random answers privately after a deferral, Random redraws in place, and opens are tracked for the member", async () => {
	const first = await run(
		{ data: { name: "random", options: [{ name: "title", type: 1, options: [] }] as never } },
		{},
	)
	assert.deepEqual(first.ack, { type: 5, data: { flags: EPHEMERAL } })
	assert.ok(first.body.flags & EPHEMERAL)
	assert.match(JSON.stringify(first.body), /Routed pick/)
	assert.deepEqual(first.tracked, ["member-1 random title"])
	const again = await run(
		{
			type: 3,
			data: { custom_id: String(button(first.body, "Random")!.custom_id) },
			message: { flags: EPHEMERAL, components: first.body.components },
		},
		{},
	)
	assert.equal(again.ack.type, 7)
	assert.match(JSON.stringify(again.body), /Routed pick/)
})

test("/random next never inherits guild services when a linked member has no saved country or services", async () => {
	const result = await run(
		{
			guild_id: "guild-1",
			data: { name: "random", options: [{ name: "next", type: 1, options: [] }] as never },
		},
		{
			getGuild: async () => ({
				guild_id: "guild-1",
				country: "GB",
				service_ids: [8, 9],
				digest_channel_id: null,
				updated_by: "admin",
				updated_at: 1,
			}),
			memberRead: async (_user, name) => {
				if (name === "get_settings") return { country: null, service_ids: [] }
				throw new Error("Should not query Wishlist with guild services: " + name)
			},
		},
	)
	assert.match(JSON.stringify(result.body), /Save your streaming services/)
})

test("/random title falls back to the For you pool when every similar-taste pick has been scored since", async () => {
	const asked: string[] = []
	const card = await randomCard(
		request({
			memberId: "me",
			reads: { similarPicks: async () => [["movie:1"], ["movie:2"]] },
			member: async (name, args) => {
				asked.push(name + " " + (args.title_id ?? args.order))
				if (name === "discover_titles") return { items: [{ id: "movie:5" }] }
				return args.title_id === "movie:5"
					? { title: film("movie:5", "For you pick"), member: {} }
					: { title: film(String(args.title_id), "Scored"), member: { score: 8 } }
			},
		}),
	)
	const json = JSON.stringify(card)
	assert.match(json, /For you pick/)
	assert.match(json, /Picked for your taste/)
	assert.doesNotMatch(json, /similar taste/)
	assert.deepEqual(asked, [
		"get_title movie:1",
		"get_title movie:2",
		"discover_titles for_you",
		"get_title movie:5",
	])
})

test("/random next draws every Wishlist position with the same chance, wrapping past the end", async () => {
	const total = 250
	const wishlist = Array.from({ length: total }, (_, i) => "show:" + (i + 1))
	const spin = async (r: number, last?: string) => {
		const cursors: string[] = []
		const card = await randomCard(
			request({
				kind: "next",
				country: "DE",
				memberId: "me",
				services: [8],
				last,
				random: () => r,
				member: async (name, args) => {
					if (name === "discover_titles") {
						assert.ok((args.limit ?? 40) <= 60, "getDisplayFields takes at most 60 titles")
						cursors.push(String(args.cursor ?? "offset:0") + "/" + args.limit)
						const from = Number(String(args.cursor ?? "offset:0").slice(7))
						return {
							items: wishlist.slice(from, from + (args.limit ?? 40)).map((id) => ({ id })),
							total,
						}
					}
					return {
						title: film(String(args.title_id), "Wish " + args.title_id, { availability: netflix }),
						member: {},
					}
				},
			}),
		)
		return { json: JSON.stringify(card), cursors }
	}
	// The draw position is floor(r × total): the first, a middle one and the very last are all reachable.
	assert.match((await spin(0)).json, /gw1:watch:show:1:cDE"/)
	assert.match((await spin(0.5)).json, /gw1:watch:show:126:cDE"/)
	const end = await spin(0.999)
	assert.match(end.json, /gw1:watch:show:250:cDE"/)
	// Past the end, the next candidates wrap to the start of the Wishlist.
	assert.match((await spin(0.999, "show:250")).json, /gw1:watch:show:1:cDE"/)
	assert.ok(
		end.cursors.every((c) => !c.startsWith("offset:") || Number(c.slice(7).split("/")[0]) < total),
	)
})

test("/random trope headings use the intro's curly apostrophe", async () => {
	const gun = RANDOM_TROPES.find((t) => t.label.includes("'"))!
	const card = await randomCard(
		request({
			kind: "trope",
			reads: {
				tropeIntros: async () => new Map([[gun.id, "An object the story couldn’t do without."]]),
				definingTitles: async () => [],
			},
		}),
	)
	const heading = String(all(card.components).find((c) => c.type === 10)!.content)
	assert.equal(heading.split("\n")[0], "## " + gun.label.replace(/'/g, "’"))
})

test("/random frame and its Reveal answer from the command and the buttons, drawing a checked still", async () => {
	const { randomInteraction } = await import("./random.server.ts")
	const ctx = {
		user: "user",
		memberId: null,
		viewer: { country: "US" },
		linkedUser: async () => null,
		memberRead: async () => ({}),
		read: (async (_place: unknown, _origin: string, name: string, args: Record<string, unknown>) =>
			name === "discover_titles"
				? { items: [{ id: "movie:603" }] }
				: { title: film(String(args.title_id), "The Matrix", { year: 1999 }) }) as never,
		emojis: {},
		linkUrl: "https://goodwatch.app/discord/link",
		reads: { frames: async () => ["/icmmSD4vTTDKOq2vvdulafOGw93.jpg"] },
		random: first,
	}
	for (const interaction of [
		{ type: 2, data: { options: [{ name: "frame", options: [] }] } },
		{ type: 3, data: { custom_id: randomId("frame", "movie:604") } },
	]) {
		const drawn = await randomInteraction(interaction, ctx)
		assert.equal(drawn.opened, "random frame")
		assert.match(JSON.stringify(drawn.card), /Mystery movie frame/)
		assert.doesNotMatch(JSON.stringify(drawn.card), /Matrix|603/)
	}
	const revealed = await randomInteraction(
		{ type: 3, data: { custom_id: revealId("movie:603", "/icmmSD4vTTDKOq2vvdulafOGw93.jpg") } },
		ctx,
	)
	assert.equal(revealed.opened, "random frame reveal")
	assert.match(JSON.stringify(revealed.card), /The Matrix \(1999\)/)
})

test("/random frame only draws popular movies that have checked stills, however many come first without", async () => {
	const pool = Array.from({ length: 12 }, (_, i) => ({ id: "movie:" + (i + 1) }))
	const asked: string[] = []
	const card = await randomCard(
		request({
			kind: "frame",
			guest: async () => ({ items: pool }),
			reads: {
				frames: async (id) => (
					asked.push(id),
					id === "movie:12" ? ["/lastmoviestill1234.jpg"] : []
				),
			},
		}),
	)
	assert.match(JSON.stringify(card), /lastmoviestill1234/)
	assert.equal(asked.length, 12)
	const none = await randomCard(
		request({
			kind: "frame",
			guest: async () => ({ items: pool }),
			reads: { frames: async () => [] },
		}),
	)
	assert.match(JSON.stringify(none), /No frames to guess right now/)
})

test("/random frame respects the display limit and reveals a movie from the shipped stills", async () => {
	const stills = parseFrameStills(
		await readFile(new URL("../../../server-data/frame-stills.json.gz", import.meta.url)),
	)
	const pool = [...stills.keys()].slice(0, 100)
	assert.equal(pool.length, 100)
	const card = await randomCard(
		request({
			kind: "frame",
			country: "DE",
			memberId: "me",
			services: [8],
			guest: async (_, args) => {
				const items = pool.slice(0, args.limit ?? 40).map((id) => ({ id }))
				assert.ok(items.length <= 60, "getDisplayFields takes at most 60 titles")
				return { items, total: pool.length }
			},
			reads: { frames: async (id) => [...(stills.get(id) ?? [])] },
		}),
	)
	const reveal = parseRandomId(String(button(card, "Reveal title")?.custom_id))
	assert.equal(reveal?.last, pool[0])
	assert.equal(reveal?.image, stills.get(pool[0])![0])
})

test("/random next acknowledges privately before starting the member's Wishlist read", async () => {
	let acknowledged = false
	let finish!: () => void
	const finished = new Promise<void>((resolve) => {
		finish = resolve
	})
	let body: unknown
	const ack = await routeInteraction(
		{
			type: 2,
			application_id: "app",
			token: "token",
			user: { id: "user" },
			guild_id: "guild",
			data: { name: "random", options: [{ name: "next" }] },
		},
		{
			take: async () => ({ allowed: true, store: "memory" }),
			linkedUser: async () => "member",
			emojis: async () => ({}),
			memberRead: async (_, name) => {
				if (name === "get_settings") return { country: "DE", service_ids: [8] }
				assert.ok(acknowledged)
				return name === "discover_titles"
					? { items: [{ id: "movie:603" }], total: 1 }
					: { title: film("movie:603", "Wishlist pick", { availability: netflix }) }
			},
			trackCard: () => {},
			edit: async (_, _token, result) => {
				body = result
			},
			log: () => finish(),
		},
	)
	assert.deepEqual(ack, { type: 5, data: { flags: EPHEMERAL } })
	acknowledged = true
	await finished
	assert.match(JSON.stringify(body), /Wishlist pick/)
})

test("interaction errors log safe messages and stack frames without leaking input or tokens", async () => {
	const data = { name: "random", options: [{ name: "frame" }] }
	const failure = (message: string) =>
		run(
			{ data },
			{
				read: async () => {
					throw new Error(message)
				},
				retryStore: async () => {
					throw new Error("offline")
				},
			},
		)
	const message = "getDisplayFields takes at most 60 titles"
	const result = await failure(message)
	assert.match(result.log, /getDisplayFields takes at most 60 titles/)
	assert.match(result.log, /random.test.ts:\d+:\d+/)
	assert.doesNotMatch(JSON.stringify(result.body), /getDisplayFields/)
	const unsafe = await failure("private query token\n    at fake (secret.ts:1:2)")
	assert.doesNotMatch(unsafe.log, /private query|token|secret.ts/)
	assert.match(unsafe.log, /random.test.ts:\d+:\d+/)
})
