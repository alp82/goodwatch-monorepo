import { publicVisibility } from "./audience.server.ts"
import assert from "node:assert/strict"
import { test } from "node:test"
import { DEFAULT_VISIBILITY, setOptOut } from "../../domain/profile.ts"
import { commands } from "./commands.ts"
import { routeInteraction } from "./router.server.ts"
import { EPHEMERAL, type Component } from "./cards.ts"

const earned = { badge: "feature-ready-to-stream", step: 1, titles: ["Hidden movie"] }
const member = {
	handle: "film_fan",
	visibility: { ...DEFAULT_VISIBILITY, scores: "me" as const },
	blocked: false,
	earned: [{ badge: "milestone-full-circle", step: 1 }, earned],
}
type Body = { flags: number; components: Component[] }
async function run(data: typeof member | null, press?: string) {
	let done!: (body: Body) => void
	const edited = new Promise<Body>((resolve) => {
		done = resolve
	})
	const result = await routeInteraction(
		{
			type: press ? 3 : 2,
			id: press ? "press" : "preview",
			application_id: "app",
			token: "token",
			guild_id: "guild",
			user: { id: "discord" },
			data: press ? { custom_id: press } : { name: "badges" },
		},
		{
			badgeData: async (user, guild) => {
				assert.deepEqual([user, guild], ["discord", "guild"])
				return data
			},
			take: async () => ({ allowed: true, store: "memory" }),
			log: () => {},
			edit: async (_app, _token, body) => done(body as Body),
		},
	)
	return result.type === 5 ? edited : (result.data as Body)
}
test("/badges previews the latest non-secret step privately and shares a freshly checked card", async () => {
	assert.ok(commands.some((c) => c.name === "badges"))
	const preview = await run(member)
	assert.ok(preview.flags & EPHEMERAL)
	const id = preview.components[0].components?.at(-1)?.components?.at(-1)?.custom_id
	assert.equal(typeof id, "string")
	const shared = await run(member, String(id))
	assert.equal(shared.flags & EPHEMERAL, 0)
	assert.ok((await run({ ...member, handle: "someone_else" }, String(id))).flags & EPHEMERAL)
	assert.match(JSON.stringify(shared), /og\/badges\/film_fan\/feature-ready-to-stream.jpg/)
	assert.doesNotMatch(JSON.stringify(shared), /Share to channel|Hidden movie|milestone-full-circle/)
	for (const changed of [
		null,
		{ ...member, blocked: true },
		{ ...member, earned: member.earned.slice(0, 1) },
		{ ...member, visibility: { ...setOptOut(DEFAULT_VISIBILITY, true), scores: "me" as const } },
		...(["members", "me"] as const).map((badges) => ({
			...member,
			visibility: { ...member.visibility, badges },
		})),
	]) {
		for (const button of [undefined, String(id)]) {
			const refused = await run(changed, button)
			assert.ok(refused.flags & EPHEMERAL)
			assert.doesNotMatch(
				JSON.stringify(refused),
				/og\/badges|Share to channel|milestone-full-circle/,
			)
		}
	}
})
test("absent settings use Q88 defaults, old private profiles stay private and malformed settings fail closed", () => {
	assert.equal(publicVisibility(null).badges, "everyone")
	assert.equal(publicVisibility('{"scores":"me","seen":"me"}').badges, "me")
	// A saved Scores audience is ignored (Q97): on its own it no longer makes a profile private.
	assert.equal(publicVisibility('{"scores":"me"}').badges, "everyone")
	assert.throws(() => publicVisibility('{"badges":"unknown"}'))
	assert.throws(() => publicVisibility("bad"))
})
