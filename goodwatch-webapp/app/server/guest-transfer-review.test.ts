import "zod"
import assert from "node:assert/strict"
import { test } from "node:test"
import { stubModules } from "./rating-onboarding.test-support.ts"

// One account row for The Matrix: a review whose score was cleared, which a guest score should fill in.
const state = {
	settings: new Map<string, string>(),
	score: { score: null as number | null, review: "Kept from before." },
	rated: 0,
}
Object.assign(globalThis, { reviewTransfer: state })
stubModules({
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
	   if (sql.includes('FROM user_score')) return [{ score: s().score.score }]
	   throw new Error(sql) }
	 export const upsert = async ({ table, data }) => {
	   for (const r of data) {
	     if (table === 'user_setting') { if (!s().settings.has(r.key)) s().settings.set(r.key, r.value) }
	     else if (table === 'user_score') throw new Error('The insert does nothing on an existing row')
	     else throw new Error(table) }
	   return { rowcount: 1 } }
	 export const execute = async (sql, p) => {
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
