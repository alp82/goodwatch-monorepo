import "../title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { test } from "node:test"
import { DEFAULT_VISIBILITY, setOptOut } from "../../domain/profile.ts"
import { EPHEMERAL, type Component } from "./cards.ts"
import type { Dependencies } from "./router.server.ts"
import {
	invitePost,
	invitePostId,
	invitePreview,
	inviteRefusal,
	parseInvitePost,
	type InviteData,
} from "./invite-cards.ts"
import { profileCard } from "./profile-cards.ts"

const all = (parts: Component[]): Component[] =>
	parts.flatMap((p) => [p, ...all(p.components ?? [])])
const data = (over: Partial<InviteData> = {}): InviteData => ({
	user: "owner",
	handle: "ana",
	visibility: DEFAULT_VISIBILITY,
	blocked: false,
	playable: true,
	variants: [
		{ code: "1-3", names: ["Warm, hopeful stories", "Dark, tense crime"] },
		{ code: "2-4", names: ["Big, loud action", "Quiet character studies"] },
		{ code: "1-4", names: ["Warm, hopeful stories", "Quiet character studies"] },
	],
	genres: ["Science Fiction", "Animation", "Family"],
	...over,
})

test("The preview shows three variations, each with its own Post button right under its picture, privately", () => {
	const card = invitePreview(data(), 0)
	assert.ok(card.flags & EPHEMERAL)
	const parts = card.components[0].components!
	assert.match(String(parts[0].content), /How similar is our taste\?/)
	for (const [i, v] of data().variants.entries()) {
		const at = parts.findIndex((p) => p.type === 10 && String(p.content).startsWith(`### ${i + 1}`))
		assert.ok(at > 0, v.code)
		assert.match(
			String(parts[at].content),
			/\*\*Warm, hopeful stories\*\*|\*\*Big, loud action\*\*/,
		)
		assert.equal(parts[at + 1].type, 12)
		assert.match(
			String((parts[at + 1].items as { media: { url: string } }[])[0].media.url),
			new RegExp(`/og/u/ana/stats/sides/${v.code}\\.jpg\\?`),
		)
		const post = parts[at + 2].components![0]
		assert.equal(post.label, `Post ${i + 1}`)
		assert.equal(post.custom_id, invitePostId(v.code))
	}
	assert.ok(all(card.components).some((c) => c.label === "Cancel"))
	assert.doesNotMatch(JSON.stringify(card), /Share to channel|prototype|\blab\b/i)
	// Without drawable groups, one plain choice.
	const plain = invitePreview(data({ variants: [] }), 0)
	assert.deepEqual(
		all(plain.components)
			.filter((c) => c.type === 2)
			.map((c) => [c.label, c.custom_id]),
		[
			["Post to channel", "gw1:invite-post:plain"],
			["Cancel", "gw1:invite-cancel"],
		],
	)
})

test("The public copy carries the chosen picture, the question and a web link that needs no Discord link", () => {
	const post = invitePost(data(), "2-4", 0)
	assert.equal(post.flags & EPHEMERAL, 0)
	const json = JSON.stringify(post)
	assert.match(json, /## How similar is our taste\?\\n-# @ana’s taste groups/)
	assert.match(json, /stats\/sides\/2-4\.jpg/)
	assert.doesNotMatch(json, /sides\/1-3/)
	assert.match(
		json,
		// The pair and the genres sit on separate lines.
		/-# \*\*Big, loud action\*\* & \*\*Quiet character studies\*\*\\n-# Genres · Science Fiction · Animation · Family"/,
	)
	assert.match(
		json,
		/"label":"Start taste match","url":"https:\/\/goodwatch.app\/u\/ana\/taste\/invite"/,
	)
	assert.doesNotMatch(json, /discord\/link|custom_id/)
	const plain = JSON.stringify(invitePost(data({ variants: [] }), "plain", 0))
	assert.doesNotMatch(plain, /"type":12/)
	assert.match(
		JSON.stringify(invitePost(data({ handle: "film_fan" }), "1-3", 0)),
		/Their taste groups/,
	)
	assert.equal(parseInvitePost("gw1:invite-post:3-3"), null)
	assert.equal(parseInvitePost("gw1:invite-post:2-4"), "2-4")
})

test("Refusals stay private: no handle, Taste not public, opted out, blocked audience, unplayable deck", () => {
	assert.equal(inviteRefusal(data()), null)
	const cases: [Partial<InviteData>, RegExp][] = [
		[{ handle: null }, /Pick a handle/],
		[
			{ visibility: { ...DEFAULT_VISIBILITY, taste: "members" } },
			/Only GoodWatch members can see your Taste/,
		],
		[{ visibility: { ...DEFAULT_VISIBILITY, taste: "me" } }, /Only you can see your Taste/],
		[{ visibility: setOptOut(DEFAULT_VISIBILITY, true) }, /can’t be posted here/],
		[{ blocked: true }, /can’t be posted here/],
		[{ playable: false }, /at least five titles/],
	]
	for (const [over, expected] of cases) {
		const card = inviteRefusal(data(over))!
		assert.ok(card.flags & EPHEMERAL, String(expected))
		assert.match(JSON.stringify(card), expected)
	}
})

test("Only a private preview with public Taste offers the invitation", () => {
	const labels = (card: ReturnType<typeof profileCard>) => all(card.components).map((c) => c.label)
	assert.ok(
		labels(profileCard("ana", "sides", { visibility: DEFAULT_VISIBILITY })).includes(
			"Invite to compare tastes",
		),
	)
	assert.ok(
		!labels(profileCard("ana", "sides", { share: true, visibility: DEFAULT_VISIBILITY })).includes(
			"Invite to compare tastes",
		),
	)
	assert.ok(
		!labels(
			profileCard("ana", "profile", { visibility: { ...DEFAULT_VISIBILITY, taste: "members" } }),
		).includes("Invite to compare tastes"),
	)
})

const { routeInteraction } = await import("./router.server.ts")
async function press(custom_id: string, deps: Partial<Dependencies>) {
	let body!: { components: Component[]; flags: number }
	let done!: () => void
	const finished = new Promise<void>((resolve) => {
		done = resolve
	})
	const ack = await routeInteraction(
		{
			type: 3,
			data: { custom_id },
			application_id: "app",
			token: "token",
			user: { id: "discord-user" },
			guild_id: "guild",
			locale: "en-US",
			message: { flags: EPHEMERAL, components: [{ type: 10, content: "preview" }] },
		},
		{
			take: async () => ({ allowed: true, store: "memory" }),
			linkedUser: async () => null,
			emojis: async () => ({}),
			titleStore: async () => null,
			read: async () => ({}),
			edit: async (_a, _t, b) => {
				body = b as typeof body
			},
			log: done,
			...deps,
		},
	)
	await finished
	return { ack, body }
}

test("Posting rereads link, audience and groups, then sends one public follow-up; any change posts nothing", async () => {
	const reads: (string | undefined)[][] = []
	const posts: { flags: number; components: Component[] }[] = []
	const events: string[][] = []
	let current = data()
	const deps: Partial<Dependencies> = {
		inviteData: async (discord, guild) => {
			reads.push([discord, guild])
			return current
		},
		followup: async (_app, _token, body) => {
			posts.push(body as (typeof posts)[number])
		},
		trackCard: (...args) => events.push(args),
	}
	// Every answer updates the private preview in place (an edit can't change it to public).
	const inPlace = (ack: { type: number }) => assert.ok([6, 7].includes(ack.type), String(ack.type))
	const preview = await press("gw1:invite", deps)
	inPlace(preview.ack)
	assert.match(JSON.stringify(preview.body), /Post 3/)
	assert.equal(posts.length, 0)

	const posted = await press(invitePostId("2-4"), deps)
	assert.equal(posts.length, 1)
	assert.equal(posts[0].flags & EPHEMERAL, 0)
	assert.match(JSON.stringify(posts[0]), /sides\/2-4\.jpg/)
	inPlace(posted.ack)
	assert.match(JSON.stringify(posted.body), /Posted to the channel/)
	assert.deepEqual(reads, [
		["discord-user", "guild"],
		["discord-user", "guild"],
	])
	assert.deepEqual(events, [
		["owner", "invite preview"],
		["owner", "invite posted"],
	])

	for (const [change, expected] of [
		[{ blocked: true }, /can’t be posted here/],
		[{ visibility: { ...DEFAULT_VISIBILITY, taste: "me" } }, /Only you can see your Taste/],
		[{ variants: data().variants.slice(0, 1) }, /taste groups changed/],
		[{ playable: false }, /at least five titles/],
	] as const) {
		current = data(change as Partial<InviteData>)
		const refused = await press(invitePostId("2-4"), deps)
		assert.match(JSON.stringify(refused.body), expected)
		inPlace(refused.ack)
	}
	assert.equal(posts.length, 1)

	const unlinked = await press(invitePostId("2-4"), { ...deps, inviteData: async () => null })
	assert.match(JSON.stringify(unlinked.body), /Link GoodWatch/)
	assert.equal(posts.length, 1)

	const cancel = await routeInteraction(
		{
			type: 3,
			data: { custom_id: "gw1:invite-cancel" },
			application_id: "app",
			token: "token",
			user: { id: "discord-user" },
			message: { flags: EPHEMERAL },
		},
		{
			take: async () => ({ allowed: true, store: "memory" }),
			linkedUser: async () => null,
			log: () => {},
			...deps,
		},
	)
	assert.equal(cancel.type, 7)
	assert.match(JSON.stringify(cancel.data), /Nothing was posted/)
	assert.equal(posts.length, 1)
})
