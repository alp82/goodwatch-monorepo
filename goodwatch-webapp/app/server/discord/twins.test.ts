import "../title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { test } from "node:test"
import { EPHEMERAL, type Component } from "./cards.ts"
import type { Dependencies } from "./router.server.ts"
import { drawTwin, sameDraw, twinCard, type Twin } from "./twins-cards.ts"
import { commands } from "./commands.ts"

const all = (parts: Component[]): Component[] =>
	parts.flatMap((p) => [p, ...all(p.components ?? [])])
const film = (n: number, score = 9) => ({
	id: "movie:" + n,
	name: "Film " + n,
	year: 2000 + n,
	poster: "/p" + n + ".jpg",
	backdrop: "/b" + n + ".jpg",
	gw: 80,
	score,
})
const loved = (n: number) => ({
	id: "movie:" + (90 + n),
	name: n ? "Both Loved " + n : "Both Loved",
	year: 2008,
	poster: "/l" + n + ".jpg",
	backdrop: null,
	gw: 90,
})
const twin = (handle: string, picks: number[], both = true): Twin => ({
	handle,
	shared: 270,
	tier: "Taste twins",
	both: both ? [loved(0), loved(1), loved(2), loved(3), loved(4)] : [],
	picks: picks.map((n) => film(n)),
})
const emojis = { GoodWatchScore8: "8008", GoodWatchScore9: "9009" }

test("A draw picks a twin uniformly, then a title, so twins with more favorites don't win more often", () => {
	const twins = [twin("big_fan", [1, 2, 3, 4]), twin("small", [5])]
	const counts = new Map<string, number>()
	for (let i = 0; i < 1000; i++) {
		const d = drawTwin(twins, undefined, () => i / 1000)!
		counts.set(d.twin.handle, (counts.get(d.twin.handle) ?? 0) + 1)
	}
	assert.equal(counts.get("big_fan"), 500)
	assert.equal(counts.get("small"), 500)
})

test("Random avoids the last twin and title when another exists, and reports a single pick", () => {
	const twins = [twin("anna", [1, 2]), twin("bert", [3])]
	for (let i = 0; i < 50; i++) {
		const d = drawTwin(twins, { handle: "anna", titleId: "movie:1" }, Math.random)!
		assert.equal(d.twin.handle, "bert")
	}
	const only = [twin("anna", [1, 2])]
	for (let i = 0; i < 50; i++)
		assert.equal(drawTwin(only, { handle: "anna", titleId: "movie:1" })!.title.id, "movie:2")
	const single = drawTwin([twin("anna", [1]), twin("empty", [])])!
	assert.equal(single.single, true)
	assert.equal(drawTwin([twin("empty", [])]), null)
	assert.equal(sameDraw(twins, { handle: "anna", titleId: "movie:9" }), null)
	assert.equal(sameDraw(twins, { handle: "anna", titleId: "movie:2" })!.title.id, "movie:2")
})

test("Twin first: handle, tier and overlap, a shared favorite, then the unscored title; private preview", () => {
	const card = twinCard({ twin: twin("film_fan", [1]), title: film(1, 10), single: false })
	const json = JSON.stringify(card)
	assert.ok(card.flags & EPHEMERAL)
	// An underscore can't show intact in Discord copy: a neutral label, with the profile still one press away.
	assert.match(json, /## A Taste twin\\n-# Taste twins · 270 ratings in common/)
	assert.doesNotMatch(json, /film fan/)
	assert.match(
		JSON.stringify(twinCard({ twin: twin("anna", [1]), title: film(1), single: false })),
		/## @anna/,
	)
	assert.match(json, /You both loved \*\*Both Loved\*\*/)
	assert.match(json, /Film 1 \(2001\).*They gave it \*\*10\/10\*\*\. You haven’t scored it yet\./)
	// The pick as a title: its backdrop, its poster beside it and its GoodWatch score with the emoji and word.
	const scored = twinCard(
		{ twin: twin("anna", [1]), title: film(1, 10), single: false },
		undefined,
		emojis,
	)
	const parts = all(scored.components)
	const hero = parts.find((c) => c.type === 12)?.items as { media: { url: string } }[]
	assert.equal(hero[0].media.url, "https://image.tmdb.org/t/p/w780/b1.jpg")
	const poster = parts.find((c) => c.type === 9)?.accessory?.media as { url: string }
	assert.equal(poster.url, "https://image.tmdb.org/t/p/w342/p1.jpg")
	assert.match(JSON.stringify(scored), /<:GoodWatchScore8:8008> \*\*80 · Great\*\*/)
	const labels = all(card.components)
		.map((c) => c.label)
		.filter(Boolean)
	assert.deepEqual(labels, ["Random", "Open title", "Share to channel", "View profile"])
	assert.match(json, /goodwatch.app\/u\/film_fan/)
	const noBoth = JSON.stringify(
		twinCard({ twin: twin("anna", [1], false), title: film(1), single: true }),
	)
	assert.doesNotMatch(noBoth, /You both loved/)
	assert.match(noBoth, /only Taste twin pick/)
	assert.match(noBoth, /"label":"Random","custom_id":"[^"]+","disabled":true/)
})

test("/twins joins the registry without options, for both installs and every context", () => {
	const command = commands.find((c) => c.name === "twins")!
	assert.deepEqual(command.options, [])
	assert.deepEqual(command.integration_types, [0, 1])
	assert.deepEqual(command.contexts, [0, 1, 2])
})

const { routeInteraction } = await import("./router.server.ts")
async function run(
	data: { name?: string; custom_id?: string },
	deps: Partial<Dependencies>,
	flags = 0,
) {
	let body!: { components: Component[]; flags: number }
	let done!: () => void
	const finished = new Promise<void>((resolve) => {
		done = resolve
	})
	const ack = await routeInteraction(
		{
			type: data.custom_id ? 3 : 2,
			data,
			application_id: "app",
			token: "token",
			user: { id: "user" },
			locale: "en-US",
			message: { flags },
		},
		{
			take: async () => ({ allowed: true, store: "memory" }),
			linkedUser: async () => null,
			emojis: async () => ({}),
			titleStore: async () => null,
			read: async () => ({ title: { id: "movie:1", name: "Film 1" } }),
			edit: async (_a, _t, b) => {
				body = b as typeof body
			},
			log: done,
			...deps,
		},
	)
	await finished
	return { body, ack }
}

test("Guests get Link GoodWatch; members reroll in place, rereading the pool on every press; Back restores the draw", async () => {
	const guest = await run({ name: "twins" }, {})
	assert.deepEqual(guest.ack, { type: 5, data: { flags: EPHEMERAL } })
	assert.match(JSON.stringify(guest.body), /Link GoodWatch/)
	const reads: string[] = []
	const events: string[][] = []
	const deps: Partial<Dependencies> = {
		linkedUser: async () => "member",
		trackCard: (...args) => events.push(args),
		tasteTwins: async (id) => {
			reads.push(id)
			return { starter: false, twins: [twin("anna", [1, 2]), twin("bert", [3])] }
		},
	}
	const first = (await run({ name: "twins" }, deps)).body
	const random = all(first.components).find((c) => c.label === "Random")!
	const handle = /gw1:twins:([a-z_]+):/.exec(String(random.custom_id))![1]
	const again = await run({ custom_id: String(random.custom_id) }, deps, EPHEMERAL)
	assert.ok([6, 7].includes(again.ack.type), String(again.ack.type))
	assert.doesNotMatch(
		JSON.stringify(again.body.components[0].components![0]),
		new RegExp("@" + handle),
	)
	assert.deepEqual(reads, ["member", "member"])
	assert.deepEqual(events, [
		["member", "twins"],
		["member", "twins"],
	])
	// Open title, then Back returns to the very same twin and title.
	const open = all(again.body.components).find((c) => c.label === "Open title")!
	const titled = await run({ custom_id: String(open.custom_id) }, deps, EPHEMERAL)
	const back = all(titled.body.components).find((c) => c.label === "Back")!
	const restored = await run({ custom_id: String(back.custom_id) }, deps, EPHEMERAL)
	assert.equal(
		JSON.stringify(restored.body.components[0].components![2]),
		JSON.stringify(again.body.components[0].components![2]),
	)
	const empty = await run(
		{ name: "twins" },
		{ ...deps, tasteTwins: async () => ({ starter: false, twins: [] }) },
	)
	assert.match(JSON.stringify(empty.body), /No Taste twin picks right now/)
	const starter = await run(
		{ name: "twins" },
		{ ...deps, tasteTwins: async () => ({ starter: true, twins: [] }) },
	)
	assert.match(JSON.stringify(starter.body), /No Taste twins yet/)
})

test("/twins shares only the named public score, and refuses stale or hidden picks privately", async () => {
	const { DEFAULT_VISIBILITY, setOptOut } = await import("../../domain/profile.ts")
	const { parseTwinsId } = await import("./twins-cards.ts")
	const preview = twinCard(drawTwin([twin("anna", [1])])!)
	const custom_id = String(
		all(preview.components).find((c) => c.label === "Share to channel")?.custom_id,
	)
	assert.deepEqual(parseTwinsId(custom_id), { handle: "anna", titleId: "movie:1", share: true })
	assert.equal(parseTwinsId(custom_id + "!"), null)
	const audience = {
		user: "twin",
		handle: "anna",
		visibility: DEFAULT_VISIBILITY,
		blocked: false,
		score: 9,
	}
	const posts: unknown[] = []
	const deps: Partial<Dependencies> = {
		shareAudience: async () => ({ ...audience, user: "owner", handle: "owner" }),
		tasteTwins: async () => ({ starter: false, twins: [twin("anna", [1])] }),
		twinAudience: async () => audience,
		mutualTens: async (sender, other, titles) => {
			assert.deepEqual([sender, other], ["owner", "twin"])
			return titles.slice(1)
		},
		followup: async (_a, _t, body) => posts.push(body),
	}
	const result = await run({ custom_id }, deps, EPHEMERAL)
	assert.deepEqual(result.ack, { type: 5, data: { flags: EPHEMERAL } })
	assert.equal(posts.length, 1)
	assert.equal((posts[0] as { flags: number }).flags & EPHEMERAL, 0)
	// Both Tastes are public: both members named and linked, the titles both loved as posters with their scores,
	// then the twin's pick with its poster and score.
	const post = JSON.stringify(posts)
	assert.match(post, /@owner and @anna are Taste twins\\n-# 270 ratings in common/)
	assert.match(post, /They both loved.*Both Loved 1 \(2008\)/)
	assert.doesNotMatch(post, /Both Loved \(2008\)|w342\/l0\.jpg/)
	const strip = all((posts[0] as { components: Component[] }).components).find((c) => c.type === 12)
	assert.equal((strip?.items as unknown[] | undefined)?.length, 4)
	assert.match(post, /### Film 1 \(2001\)\\n\*\*80 · Great\*\*\\n@anna gave it \*\*9\/10\*\*/)
	assert.match(post, /w342\/p1\.jpg/)
	assert.match(post, /goodwatch\.app\/u\/owner/)
	assert.match(post, /goodwatch\.app\/u\/anna/)
	assert.doesNotMatch(post, /Share to channel|"label":"Random"|haven’t scored|w:anna/)
	// A sharer whose profile or Taste isn't public stays unnamed: the twin's pick alone, still with poster and score.
	for (const sender of [
		{
			...audience,
			user: "owner",
			handle: "owner",
			visibility: setOptOut(DEFAULT_VISIBILITY, true),
		},
		{
			...audience,
			user: "owner",
			handle: "owner",
			visibility: { ...DEFAULT_VISIBILITY, taste: "members" as const },
		},
		{ ...audience, user: "owner", handle: null },
	]) {
		const before: number = posts.length
		await run(
			{ custom_id },
			{
				...deps,
				shareAudience: async () => sender,
				mutualTens: async () => assert.fail("hidden Taste"),
			},
			EPHEMERAL,
		)
		assert.equal(posts.length, before + 1)
		const alone = JSON.stringify(posts.at(-1))
		assert.match(alone, /@anna gave this 9\/10/)
		assert.doesNotMatch(alone, /gave it/)
		assert.match(alone, /w342\/p1\.jpg/)
		assert.match(alone, /\*\*80 · Great\*\*/)
		assert.doesNotMatch(alone, /owner|in common|Both Loved|haven’t scored/)
	}
	posts.length = 1
	for (const change of [
		{
			mutualTens: async () => {
				throw new Error("unavailable")
			},
		},
		{
			twinAudience: async () => ({ ...audience, visibility: setOptOut(DEFAULT_VISIBILITY, true) }),
		},
		{
			twinAudience: async () => ({
				...audience,
				visibility: { ...DEFAULT_VISIBILITY, taste: "members" as const },
			}),
		},
		{ twinAudience: async () => ({ ...audience, blocked: true }) },
		{ twinAudience: async () => ({ ...audience, score: 10 }) },
		{ twinAudience: async () => null },
		{
			twinAudience: async () => {
				throw new Error("unavailable")
			},
		},
		{ shareAudience: async () => ({ ...audience, blocked: true }) },
		{ tasteTwins: async () => ({ starter: false, twins: [twin("bert", [1])] }) },
	]) {
		const refused = await run({ custom_id }, { ...deps, ...change }, EPHEMERAL)
		assert.ok(refused.body.flags & EPHEMERAL)
		assert.match(JSON.stringify(refused.body), /can’t be shared/)
		assert.equal(posts.length, 1)
	}
})
