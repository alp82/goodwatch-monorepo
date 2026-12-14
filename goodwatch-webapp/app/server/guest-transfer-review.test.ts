import "zod"
import assert from "node:assert/strict"
import { test } from "node:test"
import { stubModules } from "./rating-onboarding.test-support.ts"

// One account row for The Matrix: a review whose score was cleared, which a guest score should fill in.
const state = {
	claims: new Map<string, string>(),
	scores: null as Map<number, number> | null,
	settings: new Map<string, string>(),
	score: { score: null as number | null, review: "Kept from before." },
	rated: 0,
	refreshes: 0,
}
Object.assign(globalThis, { reviewTransfer: state })
stubModules({
	"~/utils/cache":
		"export const getRedisCluster=()=>({get:async k=>globalThis.reviewTransfer.claims.get(k.slice(8))})",
	"@remix-run/node": "export const json = (data, init) => Response.json(data,init)",
	"~/telemetry/product-analytics.server":
		"export const analyticsAction = fn => fn; export const withProductContext = (_,fn) => fn(); export const captureProductEvent = () => {}; export const eventUuid = x => x",
	"~/server/media-preferences-store.server":
		"export const readMediaPreferences = async () => ({}); export const writeMediaPreferences = async () => {}",
	"~/utils/auth":
		"export const getAuthFromRequest = async () => ({ user:{id:'11111111-1111-4111-8111-111111111111'}, headers:new Headers() }); export const getUserIdFromRequest = async () => null",
	"~/utils/crate": `const s = () => globalThis.reviewTransfer
	 export const query = async (sql, p) => {
	   if (sql.includes('FROM user_setting')) return s().settings.has(p[1]) ? [{ value: s().settings.get(p[1]) }] : []
	   if(sql.includes("FROM user_score") && s().scores)return s().scores.has(p[1])?[{score:s().scores.get(p[1])}]:[]
	   if (sql.includes('FROM user_score')) return [{ score: s().score.score }]
	   throw new Error(sql) }
	 export const upsert = async ({ table, data }) => {
	   for (const r of data) {
	     if (table === 'user_setting') { if (!s().settings.has(r.key)) s().settings.set(r.key, r.value) }
	     else if(table==="user_score" && s().scores){if(!s().scores.has(r.tmdb_id))s().scores.set(r.tmdb_id,r.score)}
	     else if (table === 'user_score') throw new Error('The insert does nothing on an existing row')
	     else throw new Error(table) }
	   return { rowcount: 1 } }
	 export const execute = async (sql, p) => {
	   if(sql==="REFRESH TABLE user_score"){s().refreshes++;return {rowcount:1}}
     if (sql.startsWith('UPDATE user_score')) {
	     if (sql.includes('score IS NULL') ? s().score.score !== null : s().score.score !== p[4]) return { rowcount: 0 }
	     s().score.score = p[0]
	     return { rowcount: 1 } }
	   if (s().settings.get(p[2]) !== p[3]) return { rowcount: 0 }
	   s().settings.set(p[2], p[0])
	   return { rowcount: 1 } }`,
	"../server/badges/record.server.ts": "export const record = async () => {}",
	"~/server/guest-import.server": "export const resetGuestImportCaches = async () => {}",
	"~/server/not-interested.server":
		"export const updateNotInterested = async () => ({status:'success'})",
	"~/server/not-interested-store.server":
		"export const readNotInterested = async () => []; export const clearNotInterested = async () => {}",
	"~/server/tracking.server":
		"export const applyTrackingEvent = async () => { globalThis.reviewTransfer.rated++ }",
	"~/server/userData.server": "export const getUserData = async () => ({})",
})
const { action } = await import("../routes/api.import-guest-interactions.ts")

test("a guest score fills in a title that kept only its review, and keeps the review", async () => {
	const body = {
		id: "33333333-3333-4333-8333-333333333333",
		accountId: "11111111-1111-4111-8111-111111111111",
		changes: [
			{
				id: "movie-603",
				kind: "score",
				tmdb_id: 603,
				media_type: "movie",
				value: "8",
				before: null,
			},
		],
	}
	const response = await action({
		request: new Request("http://test/api/import-guest-interactions", {
			method: "POST",
			body: JSON.stringify(body),
		}),
		params: {},
		context: {},
	})
	assert.equal(response.status, 200, JSON.stringify(await response.clone().json()))
	assert.deepEqual(state.score, { score: 8, review: "Kept from before." })
	assert.equal(state.rated, 1)
})

test("only the account created with the signed invitation can import it, once, without replacing ratings", async () => {
	const { signInvitation, bindInvitation, readInvitation } =
		await import("./profile/invite-receipt.server.ts")
	const secret = "test-only"
	process.env.BETTER_AUTH_SECRET = secret
	const accountId = "11111111-1111-4111-8111-111111111111"
	const picks = Array.from({ length: 5 }, (_, i) => ({ key: "movie-" + (i + 1), score: 9 }))
	const token = signInvitation(secret, picks)
	const cookie = "__Host-gw-invite=" + token
	const post = (invite: string, extra = {}) =>
		action({
			request: new Request("http://test/api/import-guest-interactions", {
				method: "POST",
				headers: { origin: "http://test" },
				body: JSON.stringify({ accountId, invite, ...extra }),
			}),
			params: {},
			context: {},
		})
	const before = state.settings.size
	const storage = {
		claim: async (key: string, value: string) => {
			if (!state.claims.has(key)) state.claims.set(key, value)
		},
	}
	assert.equal(readInvitation(secret, token, Date.now() + 3601000), null)
	assert.equal(readInvitation("wrong", token), null)
	await bindInvitation(secret, cookie + "x", accountId, storage)
	assert.equal(state.claims.size, 0)
	assert.equal((await post(token)).status, 403)
	await bindInvitation(secret, cookie, "other", storage)
	await bindInvitation(secret, cookie, accountId, storage)
	assert.equal((await post(token)).status, 403)
	const fresh = signInvitation(secret, picks)
	await bindInvitation(secret, "__Host-gw-invite=" + fresh, accountId, storage)
	assert.equal((await post(fresh + "x")).status, 403)
	assert.equal((await post("X" + fresh.slice(1))).status, 403)
	assert.equal(
		(await post(fresh, { accountId: "22222222-2222-4222-8222-222222222222" })).status,
		403,
	)
	assert.equal((await post(fresh, { changes: [] })).status, 400)
	assert.equal((await post("x".repeat(70000))).status, 400)
	assert.equal(state.settings.size, before)
	state.scores = new Map([[1, 4]])
	assert.equal((await post(fresh)).status, 200)
	assert.deepEqual([...state.scores.values()], [4, 9, 9, 9, 9])
	const rated = state.rated
	state.scores.set(2, 7)
	assert.equal((await post(fresh)).status, 200)
	assert.equal(state.scores.get(2), 7)
	assert.equal(state.rated, rated)
})

test("signup makes all twenty onboarding scores visible to the returning invitation in one refresh", async () => {
	state.scores = new Map()
	state.refreshes = 0
	const body = {
		accountId: "11111111-1111-4111-8111-111111111111",
		id: "44444444-4444-4444-8444-444444444444",
		changes: Array.from({ length: 20 }, (_, i) => ({
			id: "movie-" + (i + 1),
			kind: "score",
			media_type: "movie",
			tmdb_id: i + 1,
			value: "8",
			before: null,
		})),
	}
	const send = () =>
		action({
			request: new Request("http://test/api/import-guest-interactions", {
				method: "POST",
				body: JSON.stringify(body),
			}),
			params: {},
			context: {},
		})
	assert.equal((await send()).status, 200)
	assert.equal(state.scores.size, 20)
	assert.equal((await send()).status, 200)
	assert.equal(state.refreshes, 1)
})

test("a guest transfer cannot journal more than twenty scores", async () => {
	const before = state.settings.size
	const response = await action({
		request: new Request("http://test/api/import-guest-interactions", {
			method: "POST",
			body: JSON.stringify({
				accountId: "11111111-1111-4111-8111-111111111111",
				id: "55555555-5555-4555-8555-555555555555",
				changes: Array.from({ length: 21 }, (_, i) => ({
					id: "movie-" + (i + 1),
					kind: "score",
					media_type: "movie",
					tmdb_id: i + 1,
					value: "8",
					before: null,
				})),
			}),
		}),
		params: {},
		context: {},
	})
	assert.equal(response.status, 400)
	assert.equal(state.settings.size, before)
})
