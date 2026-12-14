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
 if(sql.includes("FROM user_score WHERE user_id=?")){
 if(!sql.includes("LIMIT"))throw Error("unbounded")
 const rows=Array.from({length:state.size},(_,i)=>({media_type:"movie",tmdb_id:i+1,score:i%9+2}))
 if(params[0]==="member")return [{media_type:"movie",tmdb_id:1,score:9}]
 if(params[0]!=="owner")throw Error("wrong owner")
 if(sql.includes("tmdb_id IN"))return rows.filter(r=>params.slice(1).includes(r.tmdb_id))
 return rows.filter(r=>r.tmdb_id>(params[1]??0)).slice(0,400)
 }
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
	const { invitePage, revealInvite } = await import("./taste-invite.server.ts")
	const deck = await inviteTitles("owner")
	assert.ok((await invitePage("owner")).titles.every((t) => t.score === null && t.yours === null))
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

test("keyset pages are bounded, retain prior member scores and recheck blocks and visibility", async () => {
	const { loader } = await import("../../routes/api.taste-invite.$handle.ts")
	const { invitePage } = await import("./taste-invite.server.ts")
	state.viewer = "member"
	state.size = 406
	state.calls = []
	const page = await invitePage("owner", "member")
	assert.equal(page.titles.length, 400)
	assert.equal(page.titles.find((t) => t.id === 1)?.yours, 9)
	assert.ok(page.titles.every((t) => t.yours || !t.score))
	assert.ok(state.calls.length <= 4)
	assert.ok(page.next)
	const load = () =>
		loader({
			request: new Request("https://goodwatch.app/api/taste-invite/alice?after=" + page.next),
			params: { handle: "alice" },
			context: {},
		})
	const response = await load()
	assert.equal(response.headers.get("cache-control"), "private, no-store")
	const more = await response.json()
	assert.deepEqual(
		more.titles.map((t: { id: number }) => t.id),
		[406, 405, 404, 403, 402, 401],
	)
	assert.equal(more.next, null)
	assert.equal(more.viewer, "member")
	state.blocked = true
	await assert.rejects(load(), { status: 404 })
	state.blocked = false
	state.visibility.taste = "me"
	await assert.rejects(load(), { status: 404 })
	state.visibility.taste = "everyone"
})
test("only current public scores are paired on each turn, with the right viewer and a bounded request", async () => {
	const { action } = await import("../../routes/api.taste-invite.$handle.ts")
	const post = (keys: string[], member = true) =>
		action({
			request: new Request("https://goodwatch.app/api/taste-invite/alice", {
				method: "POST",
				headers: { origin: "https://goodwatch.app" },
				body: JSON.stringify({ keys, viewer: member ? "member" : null }),
			}),
			params: { handle: "alice" },
			context: {},
		})
	state.size = 50
	state.viewer = "member"
	state.calls = []
	const res = await post(["movie-1", "movie-3"])
	assert.deepEqual(await res.json(), { "movie-1": 2, "movie-3": 4 })
	assert.equal(state.calls.length, 1)
	assert.match(state.calls[0], /tmdb_id IN/)
	assert.equal((await post(["movie-999"])).status, 400)
	assert.equal((await post(["show-1"])).status, 400)
	state.size = 0
	assert.equal((await post(["movie-1"])).status, 400)
	state.size = 50
	assert.equal((await post(["movie-1", "movie-1"])).status, 400)
	assert.equal((await post(["movie-1"], false)).status, 400)
	state.viewer = "second-member"
	assert.equal((await post(["movie-1"])).status, 400)
	state.viewer = "member"
	state.blocked = true
	await assert.rejects(post(["movie-1"]), { status: 404 })
	state.blocked = false
	state.viewer = null
	assert.equal(
		(
			await post(
				Array.from({ length: 21 }, (_, i) => "movie-" + (i + 1)),
				false,
			)
		).status,
		400,
	)
	assert.equal((await post(["movie-1"], false)).status, 200)
})

test("the guest limit counts distinct titles across turns and the legacy reveal, allowing edits", async () => {
	const { action } = await import("../../routes/api.taste-invite.$handle.ts")
	state.viewer = null
	state.size = 50
	process.env.BETTER_AUTH_SECRET = "test-only"
	let cookie = ""
	async function send(body: unknown) {
		const res = await action({
			request: new Request("https://goodwatch.app/api/taste-invite/alice", {
				method: "POST",
				headers: { origin: "https://goodwatch.app", cookie },
				body: JSON.stringify(body),
			}),
			params: { handle: "alice" },
			context: {},
		})
		cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie
		return res.status
	}
	const turn = (id: number) => send({ viewer: null, keys: ["movie-" + id] })
	for (let i = 1; i <= 20; i++) assert.equal(await turn(i), 200)
	assert.equal(await turn(1), 200)
	assert.equal(await turn(21), 400)
	assert.equal(await send([1, 2, 3, 4, 21].map((id) => ({ key: "movie-" + id, score: 7 }))), 400)
})

test("guest history restores only shared titles across pages with a single keyed score lookup", async () => {
	const { action } = await import("../../routes/api.taste-invite.$handle.ts")
	state.viewer = null
	state.size = 450
	state.calls = []
	const send = (keys: string[]) =>
		action({
			request: new Request("https://goodwatch.app/api/taste-invite/alice", {
				method: "POST",
				headers: { origin: "https://goodwatch.app" },
				body: JSON.stringify({ restore: true, viewer: null, keys }),
			}),
			params: { handle: "alice" },
			context: {},
		})
	const response = await send(["movie-1", "movie-450", "movie-501", "show-1"])
	assert.equal(response.status, 200)
	assert.deepEqual(
		(await response.json()).map((t: { key: string }) => t.key),
		["movie-450", "movie-1"],
	)
	assert.equal(state.calls.length, 2)
	assert.match(state.calls[0], /tmdb_id IN/)
	assert.equal((await send(Array.from({ length: 21 }, (_, i) => "movie-" + (i + 1)))).status, 400)
	state.visibility.taste = "members"
	await assert.rejects(send(["movie-1"]), { status: 404 })
	state.visibility.taste = "everyone"
})

test("oversized title IDs never reach CrateDB through a cursor or comparison", async () => {
	const { inviteScores, invitePage } = await import("./taste-invite.server.ts")
	state.calls = []
	const key = "movie-2147483648"
	assert.equal(await inviteScores("owner", null, { viewer: null, keys: [key] }), null)
	await assert.rejects(invitePage("owner", null, key), { status: 404 })
	assert.deepEqual(state.calls, [])
})
