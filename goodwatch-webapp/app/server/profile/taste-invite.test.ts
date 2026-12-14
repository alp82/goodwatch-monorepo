import assert from "node:assert/strict"
import { test } from "node:test"
import { stubModules } from "../rating-onboarding.test-support.ts"
import { DEFAULT_VISIBILITY } from "../../domain/profile.ts"

const state = {
	viewer: "member" as string | null,
	blocked: false,
	visibility: { ...DEFAULT_VISIBILITY },
	calls: [] as string[],
	size: 5,
}
Object.assign(globalThis, { inviteTest: state })
stubModules({
	"~/server/community/block.server": `export const blockedEitherWay=async (a,b)=>a==="member"&&b==="owner"&&globalThis.inviteTest.blocked
 export const missing=()=>{throw new Response(null,{status:404})}`,
	"~/server/share-lists/view.server":
		'export const getProfileByHandle=async h=>h==="alice"?{userId:"owner",handle:h}:null',
	"~/utils/auth": "export const getUserIdFromRequest=async()=>globalThis.inviteTest.viewer",
	"./settings.server":
		"export const getProfileSettings=async()=>({visibility:globalThis.inviteTest.visibility})",
	"~/utils/crate": `export const query=async (sql,params)=>{
 const state=globalThis.inviteTest
 state.calls.push(sql)
 if(sql.includes("FROM user_score WHERE user_id=?")&&params[0]==="owner")return Array.from({length:state.size},(_,i)=>({media_type:"movie",tmdb_id:i+1,score:i+2}))
 if(!sql.includes("FROM movie WHERE tmdb_id IN"))throw new Error(sql)
 return [...params,999].map(id=>({tmdb_id:id,title:"Movie "+id,votes:id}))
 }`,
})
const { inviteOwner, inviteTitles } = await import("./taste-invite.server.ts")
const request = new Request("https://goodwatch.app/u/alice/taste/invite")
test("the shared page and card guard denies deleted handles, private Taste and blocks", async () => {
	await assert.rejects(inviteOwner(request, "deleted"), { status: 404 })
	state.blocked = true
	await assert.rejects(inviteOwner(request, "alice"), { status: 404 })
	state.blocked = false
	state.visibility.taste = "members"
	await assert.rejects(inviteOwner(request, "alice"), { status: 404 })
	state.visibility.taste = "everyone"
	assert.equal((await inviteOwner(request, "alice")).owner, "owner")
	assert.deepEqual(state.calls, [])
})
test("bounded reads without joins never admit unscored catalog rows or pad a short deck", async () => {
	const deck = await inviteTitles("owner")
	assert.deepEqual(
		deck.map((t) => t.id),
		[5, 4, 3, 2, 1],
	)
	assert.equal(state.calls.length, 2)
	assert.match(state.calls[0], /LIMIT 400/)
	assert.doesNotMatch(state.calls.join(" "), /JOIN/i)
	const again = await inviteTitles("owner")
	assert.deepEqual(again, deck)
	assert.equal(state.calls.filter((sql) => sql.includes("FROM movie")).length, 1)
	state.size = 4
	await assert.rejects(inviteTitles("owner"), { status: 404 })
})

test("guest loader data has no scores and reveal returns only five current public pairs", async () => {
	state.size = 7
	const { inviteCards, revealInvite } = await import("./taste-invite.server.ts")
	const deck = await inviteTitles("owner")
	assert.ok(inviteCards(deck, false).every((t) => t.score === undefined))
	const picks = deck.slice(0, 5).map((t) => ({ key: t.key, score: 8 }))
	assert.deepEqual(revealInvite(deck, picks)?.theirs, [8, 7, 6, 5, 4])
	assert.equal(revealInvite(deck, [...picks, picks[0]]), null)
	for (const pick of [picks[1], { key: "movie-999", score: 8 }, { key: picks[0].key, score: 11 }])
		assert.equal(revealInvite(deck, [pick, ...picks.slice(1)]), null)
})

test("reveal is bounded, same site, private and checks the owner again", async () => {
	const { action } = await import("../../routes/api.taste-invite.$handle.ts")
	state.viewer = null
	process.env.BETTER_AUTH_ENABLED = "true"
	process.env.BETTER_AUTH_SECRET = "test-only"
	const picks = (await inviteTitles("owner")).slice(0, 5).map((t) => ({ key: t.key, score: 9 }))
	const post = (body: unknown, origin = "https://goodwatch.app") =>
		action({
			request: new Request("https://goodwatch.app/api/taste-invite/alice", {
				method: "POST",
				headers: { origin },
				body: JSON.stringify(body),
			}),
			params: { handle: "alice" },
			context: {},
		})
	assert.equal((await post("x".repeat(1025))).status, 400)
	assert.equal((await post(picks, "https://other.invalid")).status, 400)
	state.visibility.taste = "me"
	await assert.rejects(post(picks), { status: 404 })
	state.visibility.taste = "everyone"
	const response = await post(picks)
	assert.equal(response.headers.get("cache-control"), "private, no-store")
	assert.equal(response.headers.get("x-robots-tag"), "noindex")
	const result = await response.json()
	assert.equal(result.theirs.length, 5)
	assert.ok(result.token)
})
