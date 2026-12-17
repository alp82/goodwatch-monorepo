import "../title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { test } from "node:test"
import { EPHEMERAL, type Component, type GuestTitle, type message } from "./cards.ts"
import type { Dependencies } from "./router.server.ts"
import { parseCustomId } from "./custom-id.ts"
const { routeInteraction } = await import("./router.server.ts")
const {
	randomTitleCard,
	randomNextCard,
	randomGemCard,
	randomTropeCard,
	RANDOM_TROPES,
	parseTropeShare,
	frameCard,
	parseFrameAction,
} = await import("./random-cards.ts")
const { watchCard, nextCard } = await import("./watch-cards.ts")
const { newCard, localBrands, arrivalsCard } = await import("./addition-cards.ts")
const { parseListShare, listShareId } = await import("./share-ids.ts")

type Card = ReturnType<typeof message>
const all = (parts: Component[]): Component[] =>
	parts.flatMap((p) => [p, ...all(p.components ?? [])])
function button(card: Card, label = "Share to channel") {
	const id = all(card.components).find((c) => c.label === label)?.custom_id
	assert.equal(typeof id, "string")
	assert.ok(String(id).length <= 100)
	return String(id)
}
const title: GuestTitle = {
	id: "show:12",
	name: "Example",
	year: 2026,
	availability: {
		offers: [
			{
				service_id: 8,
				name: "Saved provider",
				offer_type: "flatrate",
				stream_link: "",
				url: "https://example.com/watch",
			},
		],
	},
}
const options = { country: "DE", emojis: {}, only: false }
async function press(card: Card, over: Partial<Dependencies> = {}, label = "Share to channel") {
	let edited: Card | undefined
	const logs: string[] = []
	let resolve!: () => void
	const promise = new Promise<void>((done) => {
		resolve = done
	})
	const ack = await routeInteraction(
		{
			type: 3,
			user: { id: "other" },
			application_id: "app",
			token: "token",
			message: card,
			data: { custom_id: button(card, label) },
		},
		{
			take: async () => ({ allowed: true, store: "memory" }),
			linkedUser: async () => null,
			emojis: async () => ({}),
			getGuild: async () => null,
			nextServices: async () => new Map(),
			serviceNames: async () => new Map(),
			titleStore: async () => null,
			read: async (place, _origin, _name, args) => {
				assert.deepEqual(place, { country: "DE", services: [] })
				return { title: { id: args.title_id, name: "Example", year: 2026 }, member: { score: 10 } }
			},
			edit: async (_a, _t, b) => {
				edited = b as Card
			},
			log: (line) => {
				logs.push(String(line))
				resolve()
			},
			...over,
		},
	)
	await promise
	const result = edited ?? ("data" in ack ? (ack.data as Card) : undefined)
	assert.ok(result)
	assert.equal(result.flags & EPHEMERAL, 0)
	assert.doesNotMatch(
		JSON.stringify(result),
		/Share to channel|"label":"Random"|gw1:rate:|gw1:want:|gw1:seen:|taste match|Wishlist|Saved provider|your services|Another|haven’t scored/i,
	)
	return { result, ack, logs }
}

for (const [kind, card] of [
	[
		"random title",
		randomTitleCard(title, "similar", { ...options, linkUrl: "https://example.com" }),
	],
	["random gem", randomGemCard(title, { ...options, where: "Your services", ratings: 2000 })],
	["random next", randomNextCard(title, options)],
	[
		"watch",
		watchCard(title, "DE", {
			another: "gw1:another:any:none:s1",
			origin: "https://goodwatch.app",
			member: { score: 9 },
			episode: { code: "S2 E3", name: "Secret episode" },
		}),
	],
] as const)
	test("/" + kind + " shares the guest title in the original country", async () => {
		assert.deepEqual(parseCustomId(button(card)), {
			action: "share",
			titleId: title.id,
			country: "DE",
		})
		const { result } = await press(card)
		assert.match(JSON.stringify(result), /Example/)
	})

test("/random trope shares the chosen safe trope without redraw", async () => {
	const trope = RANDOM_TROPES[0]
	const card = randomTropeCard(trope, "Intro", [title], { only: false, url: "https://example.com" })
	assert.equal(parseTropeShare(button(card)), trope)
	assert.equal(parseTropeShare(button(card) + ":"), undefined)
	const { result } = await press(card, {
		randomReads: {
			tropeIntros: async () => new Map([[trope.id, "Intro"]]),
			definingTitles: async () => [title],
		},
	})
	assert.match(JSON.stringify(result), /Intro.*Example/)
})

/** Presses the shared frame's Reveal; `sharer` is who Discord says pressed the Share that posted the message. */
async function pressReveal(
	card: Card,
	who: { sharer?: string; user?: string; member?: string },
	over: Partial<Dependencies> = {},
) {
	const logs: string[] = []
	let edited: Card | undefined
	let resolve!: () => void
	const logged = new Promise<void>((done) => {
		resolve = done
	})
	const metadata = who.sharer
		? {
				type: 3,
				id: "333333333333333333",
				interacted_message_id: "444444444444444444",
				user: { id: who.sharer },
			}
		: undefined
	const ack = await routeInteraction(
		{
			type: 3,
			...(who.user ? { user: { id: who.user } } : {}),
			...(who.member ? { guild_id: "guild", member: { user: { id: who.member } } } : {}),
			application_id: "app",
			token: "token",
			message: { ...card, interaction_metadata: metadata },
			data: { custom_id: button(card, "Reveal title") },
		},
		{
			take: async () => ({ allowed: true, store: "memory" }),
			linkedUser: async () => null,
			emojis: async () => ({}),
			getGuild: async () => null,
			read: async (place, _origin, _name, args) => {
				assert.deepEqual(place, { country: "DE", services: [] })
				return { title: { id: args.title_id, name: "Example", year: 2026 } }
			},
			edit: async (_a, _t, b) => {
				edited = b as Card
			},
			log: (line) => {
				logs.push(String(line))
				resolve()
			},
			...over,
		},
	)
	await logged
	return { ack, edited, log: JSON.parse(logs[0].replace(/^DISCORD interaction: /, "")) }
}

test("/random frame posts a sealed game even after private Reveal and only the sharer can reveal it in place", async () => {
	const image = "/" + "a".repeat(48) + ".jpg"
	const movie = { ...title, id: "movie:603" }
	for (const revealed of [true, false]) {
		const card = frameCard(movie, image, { ...options, revealed })
		const id = button(card)
		assert.deepEqual(parseFrameAction(id), { titleId: movie.id, image, share: true, country: "DE" })
		assert.equal(parseFrameAction(id.replace(":fs:", ":fr:")), null)
		const { result, ack, logs } = await press(card)
		assert.equal(ack.type, 4)
		assert.match(logs[0], /"action":"frame-share"/)
		assert.doesNotMatch(JSON.stringify(result), /Example|movie:603|2026/)
		const reveal = button(result, "Reveal title")
		assert.deepEqual(parseFrameAction(reveal), {
			titleId: movie.id,
			image,
			share: false,
			country: "DE",
		})
		assert.equal(parseFrameAction(reveal.replace("aaa", "baa")), null)
		assert.equal(parseFrameAction(reveal.replace(":DE:", ":US:")), null)
		let lookups = 0
		const answer = await pressReveal(
			result,
			revealed ? { sharer: "111", member: "111" } : { sharer: "111", user: "111" },
			{
				linkedUser: async () => {
					lookups++
					return "member"
				},
			},
		)
		assert.equal(lookups, 0)
		assert.equal(answer.ack.type, 6)
		assert.ok(answer.edited)
		assert.equal(answer.edited.flags & EPHEMERAL, 0)
		assert.match(JSON.stringify(answer.edited), /Example.*gw1:watch:movie:603:cDE/)
		assert.deepEqual([answer.log.action, answer.log.outcome], ["frame-reveal", "ok"])
	}
})

test("Shared /random frame refuses Reveal from anyone but the sharer, privately and without editing", async () => {
	const image = "/" + "b".repeat(48) + ".jpg"
	const shared = frameCard({ ...title, id: "movie:603" }, image, {
		...options,
		share: true,
		revealed: false,
	})
	const sharer = "111111111111111111"
	const other = "222222222222222222"
	for (const who of [
		{ sharer, member: other, user: sharer },
		{ sharer, user: other },
		{ member: sharer },
	]) {
		let reads = 0
		const { ack, edited, log } = await pressReveal(shared, who, {
			read: async () => {
				reads++
				return {}
			},
		})
		assert.equal(edited, undefined)
		assert.equal(reads, 0)
		assert.equal(ack.type, 4)
		const card = (ack as { data: Card }).data
		assert.equal(card.flags & EPHEMERAL, EPHEMERAL)
		assert.deepEqual(card.allowed_mentions, { parse: [] })
		assert.deepEqual(card.components, [
			{ type: 10, content: "Only the person who shared it can reveal this frame." },
		])
		assert.deepEqual([log.action, log.outcome, log.viewer], ["frame-reveal", "refused", "guest"])
		assert.doesNotMatch(JSON.stringify(log), /\d{15,20}/)
	}
	const { ack, edited, log } = await pressReveal(shared, { sharer })
	assert.equal(edited, undefined)
	assert.equal(ack.type, 4)
	assert.equal((ack as { data: Card }).data.flags & EPHEMERAL, EPHEMERAL)
	assert.equal(log.outcome, "invalid")
})

for (const [kind, card] of [
	[
		"next",
		nextCard([{ title, episode: { season: 1, number: 4, name: "Secret episode" } }], "DE", false),
	],
	["arrivals", arrivalsCard("DE", [{ ...title, at: 1, exact: false }], 0, {})],
	["new", newCard("DE", localBrands([8])[0], [title], {})],
] as const)
	test("/" + kind + " shares exactly the visible titles without personal fields", async () => {
		const id = button(card)
		const parsed = parseListShare(id)
		assert.deepEqual(
			[parsed?.kind, parsed?.country, parsed?.ids, parsed?.slug],
			[kind, "DE", [title.id], kind === "new" ? "netflix" : undefined],
		)
		// /arrivals keeps where and since when each title arrived (public catalog facts) for the channel copy.
		if (kind === "arrivals") assert.deepEqual(parsed?.arrivals, [{ service: 8 }])
		assert.equal(parseListShare(id + "!"), null)
		const { result } = await press(card, {
			providers: async () => [8],
			sharedTitles: async (ids) => ids.map((id) => ({ id, name: "Example", year: 2026 })),
		})
		assert.match(JSON.stringify(result), /Germany.*Example/)
		// The presser here isn't linked, so the channel copy has no episodes; nothing private either way.
		assert.doesNotMatch(
			JSON.stringify(result),
			/gw1:arrivals:|gw1:open:n|S1 E4|Secret episode|98%|ratings in common/,
		)
	})
test("Shared /arrivals and /next show posters, scores, where it arrived, and the presser's next episodes", async () => {
	const shown = {
		...title,
		poster_url: "https://image.tmdb.org/t/p/w342/p.jpg",
		goodwatch_score: 83,
	}
	const titles = async (ids: string[]) => ids.map((id) => ({ ...shown, id }))
	const day = Date.UTC(2026, 11, 4)
	const arrivals = arrivalsCard("DE", [{ ...shown, at: day, exact: true }], 0, {})
	const arrivedCard = (await press(arrivals, { sharedTitles: titles })).result
	assert.equal(arrivedCard.flags & 64, 0)
	const arrived = JSON.stringify(arrivedCard)
	assert.match(arrived, /p\.jpg/)
	assert.match(arrived, /\*\*83 · Great\*\*/)
	assert.match(arrived, /Now on Netflix since 4 December/)
	assert.doesNotMatch(arrived, /Share to channel|gw1:arrivals:/)
	const next = nextCard(
		[{ title: shown, episode: { season: 1, number: 4, name: "Secret episode" } }],
		"DE",
		false,
	)
	const shared = await press(next, {
		emojis: async () => ({ Netflix: "1001" }),
		nextServices: async (ids, country, services) => {
			assert.deepEqual([ids, country, services], [[shown.id], "DE", []])
			return new Map([
				[
					shown.id,
					{
						state: "watchable",
						offers: [{ name: "Netflix", service_id: 8, offer_type: "flatrate", stream_link: "" }],
					},
				],
			])
		},
		sharedTitles: titles,
		linkedUser: async (user, options) => (user === "other" && options?.fresh ? "member" : null),
		memberRead: async (_id, name) =>
			name === "get_my_shows"
				? {
						items: [
							{
								id: shown.id,
								group: "continue",
								next_episode: { season: 1, number: 4, name: "Secret episode" },
							},
						],
					}
				: {},
	})
	const json = JSON.stringify(shared.result)
	assert.match(json, /p\.jpg/)
	assert.match(json, /\*\*83 · Great\*\*/)
	assert.match(json, /S1 E4 · Secret episode/)
	assert.match(json, /<:Netflix:1001>/)
	assert.doesNotMatch(json, /Share to channel|Where to watch on your/)
	// A show moved off Watch next since the preview must lose its episode on share.
	const paused = await press(next, {
		sharedTitles: titles,
		linkedUser: async () => "member",
		memberRead: async () => ({
			items: [
				{ id: shown.id, group: "on_hold", next_episode: { season: 1, number: 4, name: "Paused" } },
			],
		}),
	})
	assert.doesNotMatch(JSON.stringify(paused.result), /S1 E4|Paused/)
	// Unlinked or slow: the shows alone, still with poster and score.
	const plain = JSON.stringify((await press(next, { sharedTitles: titles })).result)
	assert.match(plain, /\*\*83 · Great\*\*/)
	assert.doesNotMatch(plain, /S1 E4/)
})

test("An arrival without a logo keeps its public catalog name and date", async () => {
	const entry = {
		...title,
		at: Date.UTC(2026, 11, 4),
		exact: true,
		availability: {
			offers: [
				{
					...title.availability!.offers[0],
					service_id: 99999,
					name: "Local Cinema",
				},
			],
		},
	}
	const card = arrivalsCard("DE", [entry], 0, {})
	assert.match(JSON.stringify(card), /Now on Local Cinema since 4 December/)
	const { result } = await press(card, {
		sharedTitles: async () => [{ id: title.id, name: "Example", year: 2026 }],
		serviceNames: async (ids) => new Map(ids.map((id) => [id, "Local Cinema"])),
	})
	assert.match(JSON.stringify(result), /Now on Local Cinema since 4 December/)
	assert.deepEqual(result.allowed_mentions, { parse: [] })
	// A catalog name with a dot still reads, without an exact date too.
	const dotted = { ...entry, exact: false }
	dotted.availability = { offers: [{ ...entry.availability.offers[0], name: "ICI TOU.TV" }] }
	assert.match(JSON.stringify(arrivalsCard("DE", [dotted], 0, {})), /-# Now on ICI TOU\.TV/)
})

test("A full next page fits and invalid snapshots are refused", () => {
	const titles = Array.from({ length: 8 }, (_, i) => ({ ...title, id: "show:" + (9999999999 - i) }))
	assert.deepEqual(
		parseListShare(listShareId("next", "DE", titles))?.ids,
		titles.map((t) => t.id),
	)
	for (const invalid of [
		"next-share:DE:m0",
		"next-share:DE:m1",
		"arrivals-share:DE:m1.m2.m3.m4",
		"arrivals-share:DE:m1~8~k2p~extra",
		"arrivals-share:DE:m1~0",
		"arrivals-share:DE:m1~@everyone",
		"arrivals-share:DE:m1~8~[x](https://example.org)",
		"new-share:DE:s1",
		"next-share:us:m1",
	])
		assert.equal(parseListShare("gw1:" + invalid), null)
})
