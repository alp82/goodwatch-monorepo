import "../title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { test } from "node:test"
import { titleCard, EPHEMERAL, type Component } from "./cards.ts"
import type { Dependencies, Interaction } from "./router.server.ts"
import { scorecard, safeTags } from "./addition-cards.ts"
import { tropeCode, tropeStep } from "./trope-trail.ts"
import { tropeUrlOf } from "../../domain/tropes/catalog.ts"
import { commands } from "./commands.ts"

const show = { id: "show:42", name: "A show", year: 2020 }
function all(parts: Component[]): Component[] {
	return parts.flatMap((p) => [p, ...all(p.components ?? [])])
}
test("Talk opens the web section directly on private and guest-safe shared titles", () => {
	for (const id of ["movie:42", "show:42"])
		for (const share of [true, false]) {
			const title = { ...show, id }
			const card = titleCard(title, "US", { share, member: { score: 9 } })
			const link = all(card.components).find((c) => c.label === "Talk about it")
			assert.equal(link?.style, 5)
			assert.equal(link?.url, "https://goodwatch.app/" + id.replace(":", "/") + "-a-show#talk")
			if (share) assert.doesNotMatch(JSON.stringify(card), /Your score|Share to channel/)
		}
})
test("Only shows offer season scores. The public grid keeps gaps, pages and Unrated without spoilers", () => {
	const button = (id: string) =>
		all(titleCard({ ...show, id }, "US").components).find((c) => c.label === "Season scores")
	assert.ok(button(show.id))
	assert.equal(button("movie:42"), undefined)
	const rows = Array.from({ length: 26 }, (_, i) => ({
		number: i + 1,
		score: i === 25 ? null : 8.57,
		name: "secret",
	}))
	const first = scorecard(show, rows, 0)
	assert.match(JSON.stringify(first), /8.6/)
	assert.match(JSON.stringify(first), /Next/)
	assert.doesNotMatch(JSON.stringify(first), /secret|Episode 1/)
	assert.match(JSON.stringify(scorecard(show, rows, 1)), /Season 26.*Unrated/)
	const episodes = JSON.stringify(scorecard(show, [rows[0], { ...rows[25], number: 3 }], 0, 26))
	assert.match(episodes, /Episode 3.*Unrated/)
	assert.doesNotMatch(episodes, /Episode 2|secret/)
})

const { routeInteraction } = await import("./router.server.ts")
async function run(
	data: Interaction["data"],
	deps: Partial<Dependencies> = {},
	type = data?.custom_id ? 3 : 2,
) {
	let body!: ReturnType<typeof titleCard>
	let done!: () => void
	const finished = new Promise<void>((resolve) => {
		done = resolve
	})
	const ack = await routeInteraction(
		{
			type,
			data,
			application_id: "app",
			token: "token",
			user: { id: "user" },
			locale: "en-US",
			message: { flags: 0 },
		},
		{
			take: async () => ({ allowed: true, store: "memory" }),
			linkedUser: async () => null,
			emojis: async () => ({}),
			titleStore: async () => null,
			read: async () => ({ title: show }),
			detailSource: async () => show,
			tropeIntros: async () => new Map(),
			edit: async (_a, _t, b) => {
				body = b as typeof body
			},
			log: done,
			...deps,
		},
	)
	await finished
	if (type !== 4) {
		assert.deepEqual(ack, { type: 5, data: { flags: EPHEMERAL } })
		assert.ok(body.flags & EPHEMERAL)
	}
	return { body, ack }
}
test("A public Season scores button defers privately and requests episode rows only on selection", async () => {
	const requested: (number | undefined)[] = []
	const deps: Partial<Dependencies> = {
		ratings: async (_id, season) => {
			requested.push(season)
			return { rows: [{ number: 4, score: 9 }], summaryPage: 0 }
		},
	}
	const { body } = await run(
		{
			custom_id: String(
				all(titleCard(show, "US", { share: true }).components).find(
					(c) => c.label === "Season scores",
				)?.custom_id,
			),
		},
		deps,
	)
	const select = all(body.components).find((c) => c.type === 3)!
	const result = await run({ custom_id: String(select.custom_id), values: ["4"] }, deps)
	assert.deepEqual(requested, [undefined, 4])
	assert.match(JSON.stringify(result.body), /Episode 4/)
})
test("Trope trail keeps only safe catalog tropes, excludes visited titles and duplicates", async () => {
	const tags = safeTags(
		["CoolCar", "BittersweetEnding", "Unknown", "DeathOfAChild", "CoolCar"].map(tropeUrlOf),
	)
	assert.deepEqual(
		tags.map((t) => t.label),
		["Cool Car"],
	)
	const source = { ...show, tags }
	const match = { ...source, id: "movie:7", name: "Safe", synopsis: "spoiler" }
	const result = tropeStep(
		{
			steps: [
				{ kind: "title", id: source.id },
				{ kind: "trope", trope: tags[0] },
			],
		},
		tags[0],
		[source, match, match, { ...show, id: "show:2", name: "Other" }],
		undefined,
		{},
	)
	assert.doesNotMatch(JSON.stringify(result), /Other|spoiler/)
	assert.equal((all(result.components).find((c) => c.type === 3)!.options as unknown[]).length, 1)
	const actions = (title: typeof show) =>
		all(titleCard(title, "US", { share: true }).components)
			.map((c) => c.label)
			.filter(Boolean)
	assert.ok(!actions(show).includes("Trope trail"))
	assert.deepEqual(actions(source).slice(-3), ["Season scores", "Trope trail", "Talk about it"])
	const deps = {
		detailSource: async () => source,
		read: async () => ({ title: source }),
		examples: async () => [match],
	}
	const press = async (label: string, card: ReturnType<typeof titleCard>, values?: string[]) =>
		(
			await run(
				{
					custom_id: String(
						all(card.components).find((c) => (c.label ?? c.placeholder) === label)?.custom_id,
					),
					values,
				},
				deps,
			)
		).body
	const choices = await press("Trope trail", titleCard(source, "US", { share: true }))
	const list = await press("Follow a trope", choices, [tropeCode("CoolCar")])
	assert.match(JSON.stringify(list), /Safe/)
	const menu = await press("Back", list)
	assert.match(JSON.stringify(menu), /Follow a trope/)
	assert.match(JSON.stringify(await press("Back", menu)), /Talk about it/)
})
test("New, arrivals, twins and recap join the registry, with both installs and all contexts", () => {
	assert.equal(commands.length, 20)
	for (const name of ["new", "arrivals"]) {
		const command = commands.find((c) => c.name === name)!
		assert.deepEqual(command.integration_types, [0, 1])
		assert.deepEqual(command.contexts, [0, 1, 2])
		assert.equal(command.options.length, name === "new" ? 1 : 0)
		if (name === "new")
			assert.deepEqual(
				{ ...command.options[0], description: "" },
				{ name: "service", description: "", autocomplete: true, type: 3, required: true },
			)
	}
})

test("New folds local tiers, revalidates the country and opens the full service page", async () => {
	const events: string[][] = []
	const deps: Partial<Dependencies> = {
		linkedUser: async () => "member",
		memberRead: async () => ({ country: "DE" }),
		trackCard: (...args) => events.push(args),
		providers: async (country) => (country === "DE" ? [1796, 8] : []),
		newTitles: async () => [show],
	}
	const choices = await run(
		{ name: "new", options: [{ name: "service", value: "net", focused: true }] },
		deps,
		4,
	)
	assert.deepEqual(choices.ack.data, { choices: [{ name: "Netflix", value: "netflix" }] })
	const command = { name: "new", options: [{ name: "service", value: "netflix" }] }
	const result = await run(command, deps)
	assert.match(JSON.stringify(result.body), /Germany.*Open a title.*new\/de\/netflix/)
	assert.deepEqual(events, [["member", "new"]])
	assert.match(
		JSON.stringify((await run(command, { ...deps, providers: async () => [] })).body),
		/Choose another service/,
	)
	assert.match(
		JSON.stringify((await run(command, { ...deps, newTitles: async () => [] })).body),
		/another service/,
	)
})
test("Arrivals rechecks the owner and saved services on paging, uses redirects, offers sharing", async () => {
	const command = { name: "arrivals" }
	assert.match(JSON.stringify((await run(command)).body), /Link GoodWatch/)
	const deps: Partial<Dependencies> = {
		linkedUser: async () => "owner",
		memberRead: async () => ({ country: "US", service_ids: [8] }),
		trackCard: () => {},
		wishlist: async (owner) => {
			assert.equal(owner, "owner")
			return Array.from({ length: 4 }, (_, i) => ({
				...show,
				name: "Pick " + i,
				at: 1,
				exact: false,
				availability: {
					offers: [
						{
							service_id: 8,
							name: "Netflix",
							offer_type: "flatrate",
							stream_link: "",
							url: "https://example.com/" + "x".repeat(600),
						},
					],
				},
			}))
		},
	}
	const result = (await run(command, deps)).body
	assert.match(JSON.stringify(result), /Pick 2.*go\/stream\/show\/42\/8/)
	assert.doesNotMatch(JSON.stringify(result), /Pick 3|since/)
	const next = {
		custom_id: String(all(result.components).find((c) => c.label === "Next")?.custom_id),
	}
	assert.match(JSON.stringify((await run(next, deps)).body), /Pick 3/)
	assert.match(JSON.stringify((await run(next)).body), /Link GoodWatch/)
	assert.match(
		JSON.stringify(
			(await run(command, { ...deps, memberRead: async () => ({ country: "US" }) })).body,
		),
		/Save a streaming service/,
	)
	assert.match(
		JSON.stringify((await run(command, { ...deps, wishlist: async () => [] })).body),
		/No new/,
	)
	assert.match(
		JSON.stringify(
			(
				await run(command, {
					...deps,
					wishlist: async () => {
						throw Error()
					},
				})
			).body,
		),
		/Something went wrong/,
	)
})

test("Wishlist landings require current membership, a fresh arrival after adding, and the same live offer", async () => {
	const { wishlistLandings, playable } = await import("./wishlist-arrivals.ts")
	const now = Date.UTC(2026, 11, 15)
	const day = 86400000
	const key = 1000000000001
	const wishes = new Map([
		[key, new Date(now - 20 * day)],
		[key + 1, new Date(now - 20 * day)],
		[key + 2, new Date(now)],
	])
	const landing = { at: now - day, learnedAt: now - day, service: 8 }
	const found = wishlistLandings(
		wishes,
		{},
		[landing, { ...landing, at: now - 16 * day }, landing],
		now,
		0,
	)
	assert.deepEqual(
		found.map((r) => r.key),
		[key],
	)
	wishes.delete(key)
	assert.deepEqual(wishlistLandings(wishes, {}, [null, null], now, 0), [])
	const offer = {
		service_id: 8,
		offer_type: "ads",
		stream_url: "https://netflix.com",
		at: landing.at,
	}
	assert.equal(playable(found[0], [offer], []), undefined)
	assert.equal(playable(found[0], [offer], [{ service_id: 8, offer_type: "rent" }]), undefined)
	assert.equal(playable(found[0], [offer], [offer]), offer)
})
test("Opened arrival keeps the full title action row and a separate Back row within Discord limits", () => {
	const title = {
		...show,
		poster_url: "poster",
		backdrop_url: "hero",
		tags: safeTags([tropeUrlOf("CoolCar")]),
		availability: {
			offers: Array.from({ length: 12 }, (_, i) => ({
				name: "Brand " + i,
				url: "https://service.test",
				offer_type: "flatrate",
				stream_link: "",
			})),
		},
	}
	const card = titleCard(title, "US", {
		member: { score: 8 },
		back: { kind: "new", slug: "netflix" },
	})
	const rows = card.components[0].components!.slice(-2)
	assert.deepEqual(
		rows.map((r) => r.components!.map((b) => b.label)),
		[["Season scores", "Trope trail", "Talk about it"], ["Back"]],
	)
})
test("Each arrival shows its poster and score, then its own service button, with a divider between entries", async () => {
	const { arrivalsCard } = await import("./addition-cards.ts")
	const offer = (name: string, id: number) => ({
		availability: {
			offers: [
				{ service_id: id, name, offer_type: "flatrate", stream_link: "", url: "https://s.test" },
			],
		},
	})
	const titles = [
		{
			...show,
			id: "show:1",
			name: "Interview",
			poster_url: "https://image.tmdb.org/t/p/w342/a.jpg",
			goodwatch_score: 83,
			at: Date.UTC(2026, 11, 4),
			exact: true,
			...offer("Netflix", 8),
		},
		{
			...show,
			id: "movie:2",
			name: "Shrek",
			poster_url: "https://image.tmdb.org/t/p/w342/b.jpg",
			goodwatch_score: 84,
			at: 1,
			exact: false,
			...offer("Peacock", 386),
		},
	]
	const emojis = { GoodWatchScore8: "8008", Netflix: "1001" }
	const parts = arrivalsCard("US", titles, 0, emojis).components[0].components!
	const entries = parts.filter((p) => p.type === 9)
	assert.equal(entries.length, 2)
	for (const [i, entry] of entries.entries()) {
		const content = String(entry.components![0].content)
		// The poster sits beside the title, the score line with its word, and where it arrived.
		assert.equal(entry.accessory?.type, 11)
		assert.match(content, new RegExp("^### " + titles[i].name))
		assert.match(content, /<:GoodWatchScore8:8008> \*\*8\d · Great\*\*/)
		assert.match(content, new RegExp("Now on .*" + titles[i].availability.offers[0].name))
		// Its own watch button follows right under it.
		const buttons = parts[parts.indexOf(entry) + 1]
		assert.equal(buttons.type, 1)
		assert.equal(buttons.components![0].style, 5)
		assert.match(
			String(buttons.components![0].label),
			new RegExp(titles[i].availability.offers[0].name),
		)
	}
	assert.match(
		String(entries[0].components![0].content),
		/Now on <:Netflix:1001> Netflix since 4 December/,
	)
	assert.deepEqual(parts[parts.indexOf(entries[0]) + 1].components![0].emoji, {
		id: "1001",
		name: "Netflix",
	})
	assert.equal(parts[parts.indexOf(entries[1]) + 1].components![0].emoji, undefined)
	// Between entries: the first entry's button row, then only a divider.
	assert.deepEqual(
		parts
			.slice(parts.indexOf(entries[0]) + 1, parts.indexOf(entries[1]))
			.map((p) => [p.type, p.divider]),
		[
			[1, undefined],
			[14, true],
		],
	)
})
test("Country headings on both arrival cards fit the approved phone copy", async () => {
	const { arrivalsCard, newCard, localBrands } = await import("./addition-cards.ts")
	for (const card of [
		arrivalsCard("US", [], 0, {}),
		newCard("US", localBrands([8])[0], [show], {}),
	]) {
		assert.match(JSON.stringify(card), /-# United States · /)
	}
})
test("At the Inbox boundary only an unseen day-14 landing remains, and day 15 is always out", async () => {
	const { wishlistLandings } = await import("./wishlist-arrivals.ts")
	const now = Date.UTC(2026, 11, 15)
	const day = 86400000
	const key = 1000000000001
	const wishes = new Map([[key, new Date(now - 20 * day)]])
	const at = (days: number, movie: number | null) =>
		wishlistLandings(
			wishes,
			{},
			[{ at: now - days * day, learnedAt: now - days * day, service: 8 }],
			now,
			0,
			{ movie, show: null },
		)
	assert.equal(at(14, null).length, 1)
	assert.equal(at(14, now).length, 0)
	assert.equal(at(15, null).length, 0)
	assert.equal(at(13, now).length, 1)
})

test("Shared title controls never expose the private trail or search that led to a title", () => {
	for (const back of [
		{ kind: "trail", titleId: "movie:123", tag: "CoolCar" },
		{ kind: "search", key: "iprivate", page: 1 },
	] as const) {
		const card = titleCard(show, "US", { share: true, back })
		assert.doesNotMatch(JSON.stringify(card), /movie:123|CoolCar|iprivate/)
	}
})

test("A redirect cache hit without trope data cannot hide a valid trail", async () => {
	const tags = safeTags([tropeUrlOf("CoolCar")])
	const { body } = await run(
		{ custom_id: "gw1:open:private", values: [show.id] },
		{
			titleStore: async () => ({
				get: async () => JSON.stringify({ title: show }),
				set: async () => {},
			}),
			read: async () => ({ title: { ...show, tags } }),
		},
	)
	assert.match(JSON.stringify(body), /Trope trail/)
})

test("New never suggests a fallback market on unresolved place or accepts ambiguous options", async () => {
	const service = { name: "service", value: "netflix" }
	const deps: Partial<Dependencies> = { providers: async () => [8], newTitles: async () => [show] }
	const choices = await run(
		{ name: "new", options: [{ ...service, focused: true }] },
		{
			...deps,
			resolveMemberPlace: async () => {
				throw Error()
			},
		},
		4,
	)
	assert.deepEqual(choices.ack.data, { choices: [] })
	const duplicate = await run({ name: "new", options: [service, service] }, deps)
	assert.doesNotMatch(JSON.stringify(duplicate.body), /New on Netflix/)
	const extra = await run(
		{ name: "arrivals", options: [service] },
		{
			linkedUser: async () => "owner",
			memberRead: async () => ({ country: "US", service_ids: [8] }),
			wishlist: async () => [],
		},
	)
	assert.doesNotMatch(JSON.stringify(extra.body), /New from your Wishlist/)
})

test("Returning from a trail example restores the source country and its original list", async () => {
	const tags = safeTags([tropeUrlOf("CoolCar")])
	const source = { ...show, tags }
	const example = { ...source, id: "movie:7", name: "Example" }
	const deps = {
		detailSource: async () => source,
		read: async (_place: unknown, _origin: string, _name: string, args: { title_id?: string }) => ({
			title: args.title_id === show.id ? source : example,
		}),
		examples: async () => [example],
	}
	let card = titleCard(source, "DE", { back: { kind: "new", slug: "netflix" } })
	for (const [label, value] of [
		["Trope trail"],
		["Follow a trope", tropeCode("CoolCar")],
		["Continue the trail with a title", "m7"],
		["Open title"],
		["Back"],
		["Back"],
		["Back"],
		["Back"],
	]) {
		const control = all(card.components).find((c) => (c.label ?? c.placeholder) === label)
		assert.ok(control, label)
		card = (
			await run({ custom_id: String(control.custom_id), values: value ? [value] : undefined }, deps)
		).body
	}
	assert.match(JSON.stringify(card), /gw1:back:b:netflix/)
	assert.match(JSON.stringify(card), /Germany/)
})

test("Live arrival checks continue past dropped titles in bounded batches and stop once the page is full", async () => {
	const { liveArrivals } = await import("./wishlist-arrivals.ts")
	const candidates = Array.from({ length: 240 }, (_, i) => i)
	const batches: number[] = []
	const read = async (ids: number[]) => {
		batches.push(ids.length)
		return ids.filter((id) => id >= 60)
	}
	assert.deepEqual(await liveArrivals(candidates, 3, 60, read), [60, 61, 62])
	assert.deepEqual(batches, [60, 60])
	const titles = await liveArrivals(candidates, 64, 60, read)
	assert.deepEqual(titles.slice(60), [120, 121, 122, 123])
})
