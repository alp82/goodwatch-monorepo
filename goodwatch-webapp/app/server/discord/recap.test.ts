import "../title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { test } from "node:test"
import { DEFAULT_VISIBILITY, setOptOut } from "../../domain/profile.ts"
import { RECAP_VERSION, type RecapData } from "../recap/model.ts"
import { EPHEMERAL, type Component } from "./cards.ts"
import { commands } from "./commands.ts"
import {
	RECAP_CANCEL,
	latestCompletedRecapYear,
	parseRecapAction,
	recapClosedCard,
	recapGuestCard,
	recapPostId,
	recapPreviewId,
	recapReply,
	recapSharePost,
	recapSharePreview,
	type RecapCommandData,
} from "./recap-cards.ts"
import type { Dependencies, Interaction } from "./router.server.ts"

const all = (parts: Component[]): Component[] =>
	parts.flatMap((p) => [p, ...all(p.components ?? [])])

const savedRecap = (over: Partial<RecapData> = {}): RecapData => ({
	v: RECAP_VERSION,
	year: 2026,
	short: false,
	scored: 34,
	minutes: 2647,
	episodes: 14,
	months: [0, 3, 3, 3, 1, 1, 1, 1, 3, 12, 4, 2],
	genre: { name: "Comedy", count: 19, last: 23, keys: ["movie:1327819"] },
	back: { oldest: { key: "movie:14136", year: 1968 }, decades: [], countries: ["LV"] },
	surprise: null,
	top5: [{ key: "show:1396", score: 10 }],
	shows: { count: 3, keys: ["show:63351"] },
	people: { kind: "solo" },
	badges: [],
	personality: null,
	hotTake: null,
	decade: { decade: 2020, count: 19, average: 2014, decades: [[2020, 19]] },
	passport: {
		countries: 16,
		languages: 6,
		stamps: [{ code: "US", count: 28 }],
		abroad: { code: "GB", count: 5 },
		home: "DE",
	},
	trope: null,
	gem: null,
	fast: null,
	streak: null,
	onlyTen: { key: "show:1396", everyone: 9.3 },
	centurion: null,
	again: null,
	runtime: null,
	critics: null,
	moods: null,
	anime: null,
	budget: null,
	cheapGem: null,
	priciest: null,
	boxOffice: null,
	littleFilm: null,
	blockbuster: null,
	...over,
})

const data = (over: Partial<RecapCommandData> = {}): RecapCommandData => ({
	user: "owner",
	handle: "alperortac",
	visibility: DEFAULT_VISIBILITY,
	blocked: false,
	year: 2026,
	saved: savedRecap(),
	...over,
})

test("/recap joins the registry without options, for both installs and every context", () => {
	const cmd = commands.find((c) => c.name === "recap")
	assert.ok(cmd)
	assert.deepEqual(cmd.options, [])
	assert.deepEqual(cmd.integration_types, [0, 1])
	assert.deepEqual(cmd.contexts, [0, 1, 2])
})

test("latestCompletedRecapYear stays closed until January 1, 2027 UTC, then returns the prior year", () => {
	assert.equal(latestCompletedRecapYear(Date.UTC(2026, 11, 31, 23, 59, 59)), null)
	assert.equal(latestCompletedRecapYear(Date.UTC(2027, 0, 1, 0, 0, 0)), 2026)
	assert.equal(latestCompletedRecapYear(Date.UTC(2028, 5, 1)), 2027)
})

test("custom IDs parse only valid recap preview, post and cancel actions", () => {
	assert.deepEqual(parseRecapAction(recapPreviewId(2026)), { kind: "preview", year: 2026 })
	assert.deepEqual(parseRecapAction(recapPostId(2026)), { kind: "post", year: 2026 })
	assert.deepEqual(parseRecapAction(RECAP_CANCEL), { kind: "cancel" })
	assert.equal(parseRecapAction("gw1:recap-post:2025"), null)
	assert.equal(parseRecapAction("gw1:recap-post:abcd"), null)
})

test("guests get a private sign-in and link hint; before opening day members get the opening date", () => {
	const guest = recapGuestCard("https://goodwatch.app")
	assert.ok(guest.flags & EPHEMERAL)
	const links = all(guest.components)
		.filter((c) => c.type === 2 && c.style === 5)
		.map((c) => [c.label, c.url])
	assert.deepEqual(links, [
		["Link GoodWatch", "https://goodwatch.app/discord/link"],
		["Sign in on GoodWatch", "https://goodwatch.app/sign-in"],
	])

	const closed = recapClosedCard()
	assert.ok(closed.flags & EPHEMERAL)
	assert.match(JSON.stringify(closed), /January 1, 2027/)
})

test("private /recap shows the production teaser OG image only for saved public recaps and never reveals #1", () => {
	const card = recapReply(data(), { now: Date.UTC(2027, 0, 2) })
	assert.ok(card.flags & EPHEMERAL)
	const json = JSON.stringify(card)
	assert.match(json, /\/og\/u\/alperortac\/recap\/2026\/teaser\.jpg\?/)
	assert.doesNotMatch(json, /1396|Breaking Bad|prototype|\blab\b/i)
	const buttons = all(card.components).filter((c) => c.type === 2)
	assert.deepEqual(
		buttons.map((b) => [b.label, b.url ?? b.custom_id]),
		[
			["Open my recap", "https://goodwatch.app/u/alperortac/recap/2026"],
			["Share to channel", "gw1:recap-preview:2026"],
		],
	)

	// Unsaved recap: never freezes in Discord, opens web directly, no teaser image or share button.
	const unsaved = recapReply(data({ saved: null }))
	const unsavedJson = JSON.stringify(unsaved)
	assert.doesNotMatch(unsavedJson, /"type":12|Share to channel/)
	assert.match(unsavedJson, /Open my recap.*\/u\/alperortac\/recap\/2026/)

	// Opted-out profile: owner still gets Open my recap, but no teaser image and no Share button.
	const optedOut = recapReply(data({ visibility: setOptOut(DEFAULT_VISIBILITY, true) }))
	const optedOutJson = JSON.stringify(optedOut)
	assert.doesNotMatch(optedOutJson, /"type":12|Share to channel|teaser\.jpg/)
	assert.match(optedOutJson, /Open my recap/)

	// Blocked in server: no Share button.
	const blocked = recapReply(data({ blocked: true }))
	assert.doesNotMatch(JSON.stringify(blocked), /Share to channel/)

	// Empty saved recap: no image, no share button.
	const empty = recapReply(data({ saved: savedRecap({ scored: 0 }) }))
	assert.doesNotMatch(JSON.stringify(empty), /"type":12|Share to channel|Open my recap/)
})

test("share preview and public channel post stay neutral, suppress unfurls and keep teaser art private", () => {
	const preview = recapSharePreview(data())
	assert.ok(preview.flags & EPHEMERAL)
	const previewJson = JSON.stringify(preview)
	assert.doesNotMatch(previewJson, /"type":12|teaser\.jpg|1396|Breaking Bad/)
	assert.match(previewJson, /@alperortac’s 2026 on GoodWatch/)
	assert.match(previewJson, /Confirm share.*gw1:recap-post:2026/)
	assert.match(previewJson, /Cancel.*gw1:recap-cancel/)

	const post = recapSharePost(data())
	assert.equal(post.flags & EPHEMERAL, 0)
	const postJson = JSON.stringify(post)
	assert.doesNotMatch(postJson, /"type":12|teaser\.jpg|1396|Breaking Bad|custom_id/)
	// Link lives only on the button, so Discord never auto-unfurls it in text.
	const texts = all(post.components)
		.filter((c) => c.type === 10)
		.map((c) => String(c.content))
		.join("\n")
	assert.doesNotMatch(texts, /https?:\/\//)
	assert.match(texts, /@alperortac’s 2026 on GoodWatch/)
	assert.match(
		postJson,
		/"label":"View recap","url":"https:\/\/goodwatch\.app\/u\/alperortac\/recap\/2026"/,
	)

	// Display-unsafe handle falls back to neutral wording.
	const safe = recapSharePost(data({ handle: "film_fan" }))
	assert.match(JSON.stringify(safe), /A member’s 2026 on GoodWatch/)
})

const { routeInteraction } = await import("./router.server.ts")

async function press(interaction: Partial<Interaction>, deps: Partial<Dependencies> = {}) {
	let edited: unknown
	let done!: () => void
	const finished = new Promise<void>((resolve) => {
		done = resolve
	})
	const ack = await routeInteraction(
		{
			type: interaction.data?.custom_id ? 3 : 2,
			application_id: "app",
			token: "tok",
			guild_id: "guild-1",
			user: { id: "discord-1" },
			message: { flags: EPHEMERAL },
			...interaction,
		},
		{
			take: async () => ({ allowed: true, store: "memory" }),
			linkedUser: async () => "owner",
			edit: async (_a, _t, body) => {
				edited = body
			},
			log: done,
			...deps,
		},
	)
	if (ack.type === 5 || ack.type === 6 || ack.type === 7) await finished
	return { ack, edited }
}

test("router handles /recap lifecycle, PostHog identity, rechecks on confirm, and refuses stale/private shares", async () => {
	const tracked: [string, string][] = []
	const followups: unknown[] = []
	let current: RecapCommandData | null = data()
	const deps: Partial<Dependencies> = {
		now: () => Date.UTC(2027, 0, 3),
		recapData: async () => current,
		followup: async (_a, _t, body) => {
			followups.push(body)
		},
		trackCard: (user, action) => tracked.push([user, action]),
	}

	// 1. /recap private card with teaser image + PostHog identity.
	const opened = await press({ data: { name: "recap" } }, deps)
	assert.match(JSON.stringify(opened.edited), /\/og\/u\/alperortac\/recap\/2026\/teaser\.jpg/)
	assert.deepEqual(tracked, [["owner", "recap"]])

	// 2. Press Share to channel -> private confirmation preview.
	const preview = await press({ data: { custom_id: recapPreviewId(2026) } }, deps)
	assert.match(JSON.stringify(preview.edited), /Confirm share/)
	assert.equal(followups.length, 0)

	// 3. Cancel posts nothing.
	const cancelled = await press({ data: { custom_id: RECAP_CANCEL } }, deps)
	assert.match(JSON.stringify(cancelled.ack), /Nothing was posted/)
	assert.equal(followups.length, 0)

	// 4. Confirm share posts one public neutral follow-up and tracks member identity.
	const posted = await press({ data: { custom_id: recapPostId(2026) } }, deps)
	assert.equal(followups.length, 1)
	assert.equal((followups[0] as { flags: number }).flags & EPHEMERAL, 0)
	assert.match(JSON.stringify(posted.edited), /Shared to the channel/)
	assert.deepEqual(tracked.at(-1), ["owner", "recap shared"])

	// 5. Member opts out before confirming -> refuses privately, posts nothing.
	current = data({ visibility: setOptOut(DEFAULT_VISIBILITY, true) })
	const refused = await press({ data: { custom_id: recapPostId(2026) } }, deps)
	assert.equal(followups.length, 1)
	assert.match(JSON.stringify(refused.edited), /can’t be shared here/)

	// 6. Before Jan 1, 2027 UTC -> returns opening date privately without reading recapData.
	let called = false
	const early = await press(
		{ data: { name: "recap" } },
		{
			...deps,
			now: () => Date.UTC(2026, 11, 16),
			recapData: async () => {
				called = true
				return current
			},
		},
	)
	assert.equal(called, false)
	assert.match(JSON.stringify(early.edited), /January 1, 2027/)

	// 7. Unlinked guest -> gets Link GoodWatch + Sign in hint.
	const guest = await press(
		{ data: { name: "recap" } },
		{ ...deps, linkedUser: async () => null, recapData: async () => null },
	)
	assert.match(JSON.stringify(guest.edited), /Sign in on GoodWatch/)
})
