import "node-crate"
import "ioredis"
import "react"
import "@remix-run/node"
import "zod"
import ts from "typescript"
import "./title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import * as nodeModule from "node:module"
import { afterEach, beforeEach, test } from "node:test"
import { CacheTestRedis } from "../utils/cache-test-redis.ts"
import { FakeTrackingCrate } from "./tracking-fake-crate.ts"

// Keep the real settings schema and reset implementations, without loading UI or auth.
const { registerHooks } = nodeModule as unknown as {
	registerHooks(hooks: {
		load(url: string, context: unknown, next: (url: string, context: unknown) => unknown): unknown
	}): void
}
registerHooks({
	load(url, context, next) {
		let source: string | undefined
		if (url.endsWith("/routes/api.user-settings.get.tsx")) {
			const original = readFileSync(new URL(url), "utf8")
			source =
				original.slice(
					original.indexOf("// type definitions"),
					original.indexOf("// API endpoint"),
				) +
				original.slice(
					original.indexOf("export const queryKeyUserSettings"),
					original.indexOf("export const useUserSettings"),
				)
		} else if (url.endsWith("/routes/api.onboarding.media.tsx"))
			source = 'export const queryKeyOnboardingMedia = ["onboarding-media"]'
		else if (url.endsWith("/utils/auth.ts"))
			source = `
				export function getUserIdFromRequest({ request }) {
					if (request.url === "https://goodwatch.test/api/update-scores" ||
						request.url === "https://goodwatch.test/api/update-scores-batch") return "member-A"
					throw new Error("Unexpected auth")
				}
				export const getAuthFromRequest = getUserIdFromRequest
			`
		else if (url.endsWith("/title-snapshot/format.server.ts"))
			source = `${readFileSync(new URL(url), "utf8")}\nexport const getTitleSnapshot = () => null`
		else if (
			url.endsWith("/imdb-import/file.server.ts") ||
			url.endsWith("/routes/api.update-scores.tsx")
		)
			source = readFileSync(new URL(url), "utf8")
		if (source !== undefined)
			return {
				format: "module",
				source: ts.transpileModule(source, {
					compilerOptions: {
						module: ts.ModuleKind.ESNext,
						target: ts.ScriptTarget.ESNext,
					},
				}).outputText,
				shortCircuit: true,
			}
		return next(url, context)
	},
})
process.env.REDIS_HOST = ""
process.env.TASTE_REDIS_URL = ""
// No scheduled taste rebuild: it would read Crate after the test's own writes.
const { holdTasteRebuildsForTest } = await import("./taste/member.server.ts")
holdTasteRebuildsForTest()
const { setCrateClientForTest, execute, upsert } = await import("../utils/crate.ts")
const { setRedisClusterForTest, resetPendingResetsForTest, cacheEntryKey } =
	await import("../utils/cache.ts")
const { getUserData, resetUserDataCache } = await import("./userData.server.ts")
const {
	getUserSettings,
	setUserSettings,
	resetUserSettingsCache,
	USER_SETTINGS_CACHE_NAME,
	LEGACY_USER_SETTINGS_CACHE_NAME,
} = await import("./user-settings.server.ts")
const { updateScores } = await import("./scores.server.ts")
const { updateWishList } = await import("./wishList.server.ts")
const { updateFavorites } = await import("./favorites.server.ts")
const { updateSkipped } = await import("./skipped.server.ts")
const { updateWatchHistory } = await import("./watchHistory.server.ts")
const { finishTitle, undoFinishTitle } = await import("./finish-title.server.ts")
const { ratingsChanged } = await import("./imdb-import/apply.server.ts")
const { resetGuestImportCaches } = await import("./guest-import.server.ts")
const { renderMetrics, resetMetricsForTest } = await import("./metrics/registry.server.ts")

type Row = Record<string, unknown>
const TRACKING_TABLES = ["user_watch_log", "user_watch_state", "episode"]
class FakeCrate {
	tracking = new FakeTrackingCrate()
	rows = new Map<string, Row[]>()
	visible = new Map<string, Row[]>()
	statements: string[] = []
	failRefresh = false
	pause: (() => Promise<void>) | undefined
	async execute(raw: string, params: unknown[] = []) {
		const sql = raw.trim().replace(/\s+/g, " ")
		this.statements.push(sql)
		events.push(sql)
		if (sql.startsWith("REFRESH TABLE")) {
			if (this.failRefresh) throw new Error("refresh failed")
			for (const table of sql.slice("REFRESH TABLE ".length).split(", "))
				if (TRACKING_TABLES.includes(table)) this.tracking.refresh(table)
				else this.visible.set(table, structuredClone(this.rows.get(table) ?? []))
			return { json: [], rowcount: 1 }
		}
		const table = sql.match(/(?:FROM|INTO|UPDATE) (\w+)/)?.[1]
		assert.ok(table, sql)
		// The watch log and the watch state live in the fake that knows their statements.
		if (TRACKING_TABLES.includes(table)) {
			const result = await this.tracking.execute(raw, params)
			if (this.pause && sql.startsWith("SELECT")) {
				const pause = this.pause
				this.pause = undefined
				await pause()
			}
			return result
		}
		const rows = this.rows.get(table) ?? []
		if (sql.startsWith("SELECT")) {
			const primary = sql.includes("tmdb_id = ?") || sql.includes("key = ?")
			const snapshot = structuredClone(
				(primary ? rows : (this.visible.get(table) ?? [])).filter(
					(r) => r.user_id === params[0] && (!primary || r.tmdb_id === params[1]),
				),
			)
			if (this.pause) {
				const pause = this.pause
				this.pause = undefined
				await pause()
			}
			return { json: snapshot, rowcount: snapshot.length }
		}
		if (sql.startsWith("INSERT")) {
			const columns = sql
				.match(/\(([^)]+)\) VALUES/)?.[1]
				.replace(/"/g, "")
				.split(", ")
			assert.ok(columns, sql)
			const row = Object.fromEntries(columns.map((c, i) => [c, params[i]]))
			const old = rows.find(
				(r) =>
					r.user_id === row.user_id &&
					(table === "user_setting"
						? r.key === row.key
						: r.tmdb_id === row.tmdb_id && r.media_type === row.media_type),
			)
			if (!old) rows.push(row)
			else if (!sql.includes("DO NOTHING")) {
				const created = old.created_at
				Object.assign(old, row, { created_at: created })
			}
			this.rows.set(table, rows)
		} else if (sql.startsWith("UPDATE")) {
			const [assignments, where] = sql.split(" SET ")[1].split(" WHERE ")
			let index = 0
			const changes: Row = {}
			for (const assignment of assignments.split(", ")) {
				const [column, value] = assignment.split(" = ")
				changes[column] = value === "CURRENT_TIMESTAMP" ? new Date() : params[index++]
			}
			for (const row of rows) {
				let param = index
				if (
					where
						.split(" AND ")
						.every((condition) => row[condition.split(" = ")[0]] === params[param++])
				)
					Object.assign(row, changes)
			}
		} else if (sql.startsWith("DELETE")) {
			this.rows.set(
				table,
				rows.filter(
					(r) =>
						!(r.user_id === params[0] && r.tmdb_id === params[1] && r.media_type === params[2]),
				),
			)
		} else throw new Error(`Unhandled: ${sql}`)
		return { json: [], rowcount: 1 }
	}
}
class Redis extends CacheTestRedis {
	async set(key: string, value: string) {
		this.values.set(key, value)
	}
	override async gwCacheReset(key: string, marker: string, token: string, ttl: number) {
		events.push(`reset ${key}`)
		return super.gwCacheReset(key, marker, token, ttl)
	}
}
let events: string[]
let db: FakeCrate
let redis: Redis
const user = "member-A"
const params = { user_id: user, tmdb_id: 123, media_type: "movie" as const }
const key = (id = user) => cacheEntryKey("user-data-v2", { user_id: id })
const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
beforeEach(() => {
	events = []
	db = new FakeCrate()
	redis = new Redis()
	setCrateClientForTest(db)
	setRedisClusterForTest(redis)
	resetPendingResetsForTest()
	resetMetricsForTest()
})
afterEach(() => {
	setCrateClientForTest(null)
	setRedisClusterForTest(null)
	resetPendingResetsForTest()
})

function lastEventIndex(predicate: (event: string) => boolean) {
	for (let i = events.length - 1; i >= 0; i--) if (predicate(events[i])) return i
	return -1
}

function ordered(table: string, cacheKey = key()) {
	const write = lastEventIndex((e) => /^(INSERT|DELETE|UPDATE)/.test(e) && e.includes(table))
	const refresh = lastEventIndex((e) => e.startsWith("REFRESH TABLE") && e.includes(table))
	const reset = events.lastIndexOf(`reset ${cacheKey}`)
	assert.ok(write >= 0 && refresh > write && reset > refresh, events.join("\n"))
	assert.equal(redis.values.has(cacheKey), false)
	assert.ok(redis.calls.some((c) => c.command === "gwCacheReset" && c.args[0] === cacheKey))
}

test("warm member reads cost one MGET and no Crate; dates survive JSON", async () => {
	await updateScores({ ...params, score: 7 })
	// Before Want to See: a watch takes the title off the Wishlist.
	await updateWatchHistory({ ...params, action: "add" })
	await updateWishList({ ...params, action: "add" })
	await updateFavorites({ ...params, action: "add" })
	await updateSkipped({ ...params, action: "add" })
	db.statements.length = 0
	const first = await getUserData({ user_id: user })
	// Scores, Want to See, the states, the grouped query over the watch log, favorites, skipped, Not interested.
	assert.equal(db.statements.length, 7)
	assert.ok(db.statements.every((s) => s.startsWith("SELECT")))
	assert.equal(db.statements.filter((s) => s.includes("user_watch_history")).length, 0)
	db.statements.length = 0
	redis.calls.length = 0
	const second = await getUserData({ user_id: user })
	assert.deepEqual(second, first)
	assert.equal(db.statements.length, 0)
	assert.deepEqual(
		redis.calls.map((c) => c.command),
		["mget"],
	)
	for (const data of [first, second]) {
		for (const collection of [data.scores, data.wishlist, data.favorites, data.skipped])
			assert.ok(collection["movie-123"].updatedAt instanceof Date)
		assert.ok(data.wishlist["movie-123"].createdAt instanceof Date)
		assert.ok(data.wishlist["movie-123"].updatedAt instanceof Date)
		assert.ok(data.watchState["movie-123"].watchedAt instanceof Date)
		assert.ok(data.watchState["movie-123"].lastActivityAt instanceof Date)
	}
})
test("anonymous data and settings bypass Crate, Redis and metrics", async () => {
	const metrics = renderMetrics()
	assert.deepEqual(await getUserData({}), {
		scores: {},
		wishlist: {},
		watchState: {},
		favorites: {},
		skipped: {},
		notInterested: {},
	})
	assert.deepEqual(await getUserSettings({}), {})
	assert.equal(db.statements.length, 0)
	assert.equal(redis.calls.length, 0)
	assert.equal(renderMetrics(), metrics)
})
test("two warm members remain isolated even concurrently", async () => {
	await updateScores({ ...params, score: 7 })
	await updateScores({ ...params, user_id: "member-B", score: 3 })
	const a = await getUserData({ user_id: user })
	const b = await getUserData({ user_id: "member-B" })
	assert.notDeepEqual(a, b)
	assert.notEqual(key(), key("member-B"))
	assert.ok(redis.values.has(cacheEntryKey("user-data-v2", { user_id: user })))
	assert.ok(redis.values.has(cacheEntryKey("user-data-v2", { user_id: "member-B" })))
	assert.deepEqual(
		await Promise.all([getUserData({ user_id: user }), getUserData({ user_id: "member-B" })]),
		[a, b],
	)
})
test("updateScores set, change and remove refresh before resetting", async () => {
	for (const score of [7, 4, undefined] as const) {
		await getUserData({ user_id: user })
		await updateScores({ ...params, score })
		ordered("user_score")
		assert.equal((await getUserData({ user_id: user })).scores["movie-123"]?.score, score)
	}
})
for (const [name, table, field, write] of [
	["wishlist", "user_wishlist", "wishlist", updateWishList],
	["favorites", "user_favorite", "favorites", updateFavorites],
	["skipped", "user_skipped", "skipped", updateSkipped],
	["watchHistory", "user_watch_log", "watchState", updateWatchHistory],
] as const)
	test(`${name} add and remove refresh before resetting`, async () => {
		for (const action of ["add", "remove"] as const) {
			await getUserData({ user_id: user })
			await write({ ...params, action })
			ordered(table)
			assert.equal(
				Boolean((await getUserData({ user_id: user }))[field]["movie-123"]),
				action === "add",
			)
		}
	})
test("finishTitle refreshes both writes", async () => {
	await updateWishList({ ...params, action: "add" })
	await getUserData({ user_id: user })
	await finishTitle(user, 1_000_000_000_123)
	ordered("user_watch_log")
	ordered("user_wishlist")
	const data = await getUserData({ user_id: user })
	assert.equal(data.watchState["movie-123"].state, "seen")
	assert.equal(data.wishlist["movie-123"], undefined)
})
test("undoFinishTitle refreshes deletion and restores original wishlist date", async () => {
	await updateWishList({ ...params, action: "add" })
	const undo = await finishTitle(user, 1_000_000_000_123)
	await getUserData({ user_id: user })
	await undoFinishTitle(user, undo)
	ordered("user_watch_log")
	ordered("user_wishlist")
	const data = await getUserData({ user_id: user })
	assert.equal(data.watchState["movie-123"], undefined)
	assert.equal(data.wishlist["movie-123"].createdAt.toISOString(), undo.addedAt)
})
test("settings refresh before reset and return new settings immediately", async () => {
	await getUserSettings({ userId: user })
	await setUserSettings({ user_id: user, settings: { country_default: "DE" } })
	ordered("user_setting", cacheEntryKey(USER_SETTINGS_CACHE_NAME, { userId: user }))
	assert.deepEqual(await getUserSettings({ userId: user }), {
		country_default: "DE",
	})
})
test("IMDb ratingsChanged refreshes and resets; apply and undo invoke it", async () => {
	await getUserData({ user_id: user })
	await upsert({
		table: "user_score",
		data: [{ ...params, score: 8 }],
		conflictColumns: ["user_id", "tmdb_id", "media_type"],
	})
	await execute(
		"UPDATE user_score SET score = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND tmdb_id = ? AND media_type = ?",
		[8, user, 123, "movie"],
	)
	await ratingsChanged(user)
	ordered("user_score")
	assert.equal((await getUserData({ user_id: user })).scores["movie-123"].score, 8)
	const source = readFileSync(new URL("./imdb-import/apply.server.ts", import.meta.url), "utf8")
	assert.match(source, /if \(wrote && wroteTitles\) await ratingsChanged\(userId\)/)
	assert.match(
		source.slice(source.indexOf("async function undoImportStored")),
		/await ratingsChanged\(userId\)/,
	)
})
test("guest import finally refreshes both caches", async () => {
	await getUserData({ user_id: user })
	await getUserSettings({ userId: user })
	for (const table of ["user_score", "user_wishlist", "user_setting"])
		await upsert({
			table,
			data: [
				table === "user_setting"
					? { user_id: user, key: "country_default", value: "US" }
					: { ...params, score: 9 },
			],
			conflictColumns: ["user_id"],
		})
	await resetGuestImportCaches(user)
	ordered("user_score")
	ordered("user_wishlist")
	ordered("user_setting", cacheEntryKey(USER_SETTINGS_CACHE_NAME, { userId: user }))
	const data = await getUserData({ user_id: user })
	assert.equal(data.scores["movie-123"].score, 9)
	assert.ok(data.wishlist["movie-123"])
	assert.deepEqual(await getUserSettings({ userId: user }), {
		country_default: "US",
	})
	assert.match(
		readFileSync(new URL("../routes/api.import-guest-interactions.ts", import.meta.url), "utf8"),
		/finally\s*\{\s*await resetGuestImportCaches\(user.id\)/,
	)
})
test("in-flight pre-write data cannot repopulate the cache", async () => {
	let release = () => {}
	let started = () => {}
	const waiting = new Promise<void>((resolve) => {
		started = resolve
	})
	const blocked = new Promise<void>((resolve) => {
		release = resolve
	})
	db.pause = async () => {
		started()
		await blocked
	}
	const pending = getUserData({ user_id: user })
	await waiting
	await updateScores({ ...params, score: 8 })
	release()
	await pending
	assert.equal(redis.values.has(key()), false)
	db.statements.length = 0
	assert.equal((await getUserData({ user_id: user })).scores["movie-123"].score, 8)
	assert.equal(db.statements.length, 7)
})
for (const settings of [false, true])
	test(`failed refresh still resets and repeats after two seconds: settings=${settings}`, async (t) => {
		t.mock.timers.enable({ apis: ["setTimeout"] })
		t.mock.method(console, "error", () => {})
		const read = () =>
			settings ? getUserSettings({ userId: user }) : getUserData({ user_id: user })
		const cacheKey = settings ? cacheEntryKey(USER_SETTINGS_CACHE_NAME, { userId: user }) : key()
		await read()
		db.failRefresh = true
		await (settings
			? resetUserSettingsCache({ user_id: user })
			: resetUserDataCache({ user_id: user }))
		assert.equal(redis.values.has(cacheKey), false)
		await read()
		assert.equal(redis.values.has(cacheKey), true)
		t.mock.timers.tick(1999)
		await tick()
		assert.equal(redis.values.has(cacheKey), true)
		db.failRefresh = false
		await execute(settings ? "REFRESH TABLE user_setting" : "REFRESH TABLE user_score")
		t.mock.timers.tick(1)
		await tick()
		assert.equal(redis.values.has(cacheKey), false)
		assert.equal(
			redis.calls.filter((c) => c.command === "gwCacheReset" && c.args[0] === cacheKey).length,
			2,
		)
	})

test("cold profile headers read only library tables", async () => {
	const { readLibraryData } = await import("./userData.server.ts")
	const data = await readLibraryData(user)
	assert.deepEqual(Object.keys(data).sort(), ["scores", "watchState", "wishlist"])
	const tables = events
		.filter((sql) => sql.startsWith("SELECT"))
		.map((sql) => sql.match(/FROM (\w+)/)?.[1])
		.sort()
	assert.deepEqual(tables, ["user_score", "user_watch_log", "user_watch_state", "user_wishlist"])
})

test("a library edit invalidates the shared profile header before the next read", async () => {
	const { HEADER_LIBRARY_CACHE } = await import("./profile/header-cache.server.ts")
	const { cached } = await import("../utils/cache.ts")
	const params = { user_id: user }
	let builds = 0
	const read = () =>
		cached({ ...HEADER_LIBRARY_CACHE, params, target: async () => ({ rated: ++builds }) })
	assert.deepEqual(await read(), { rated: 1 })
	assert.deepEqual(await read(), { rated: 1 })
	await resetUserDataCache(params)
	assert.deepEqual(await read(), { rated: 2 })
})

test("the watch state from rows as the driver hands them over: Dates, and null for NULL", async () => {
	// The fake stores and returns milliseconds; the driver returns a Date per timestamp column. Two Dates of one
	// moment are not `===`, which made every dated watch "day"; and a NULL date was 1 January 1970, never "unknown".
	const moment = 1791438939443
	setCrateClientForTest({
		execute: async (raw: string, params: unknown[] = []) => {
			const sql = raw.trim().replace(/\s+/g, " ")
			if (sql.includes("FROM user_watch_state"))
				return {
					json: ["movie", "show"].flatMap((media_type) =>
						[1, 2].map((tmdb_id) => ({ tmdb_id, media_type, state: "seen", pass: 1 })),
					),
					rowcount: 4,
				}
			if (!sql.includes("GROUP BY tmdb_id, media_type, pass")) return db.execute(raw, params)
			const group = { pass: 1, watch_count: 1, episodes_watched: 0, furthest: null }
			return {
				json: [
					// Watched at a known moment.
					{
						...group,
						tmdb_id: 1,
						media_type: "movie",
						first_watched_at: new Date(moment),
						last_watched_at: new Date(moment),
						last_moment_at: new Date(moment),
						last_activity_at: new Date(moment),
					},
					// Watched on a known day.
					{
						...group,
						tmdb_id: 2,
						media_type: "movie",
						first_watched_at: new Date(moment),
						last_watched_at: new Date(moment),
						last_moment_at: null,
						last_activity_at: new Date(moment),
					},
					// Marked without a date by the member, a day later.
					{
						...group,
						tmdb_id: 1,
						media_type: "show",
						first_watched_at: null,
						last_watched_at: null,
						last_moment_at: null,
						last_activity_at: new Date(moment + 86_400_000),
					},
					// Imported without a date.
					{
						...group,
						tmdb_id: 2,
						media_type: "show",
						first_watched_at: null,
						last_watched_at: null,
						last_moment_at: null,
						last_activity_at: null,
					},
				],
				rowcount: 4,
			}
		},
	})
	for (const data of [await getUserData({ user_id: user }), await getUserData({ user_id: user })]) {
		const entry = (key: "movie-1" | "movie-2" | "show-1" | "show-2") => {
			const { watchedAt, precision, lastActivityAt } = data.watchState[key]
			return { watchedAt, precision, lastActivityAt }
		}
		assert.deepStrictEqual(entry("movie-1"), {
			watchedAt: new Date(moment),
			precision: "moment",
			lastActivityAt: new Date(moment),
		})
		assert.deepStrictEqual(entry("movie-2"), {
			watchedAt: new Date(moment),
			precision: "day",
			lastActivityAt: new Date(moment),
		})
		assert.deepStrictEqual(entry("show-1"), {
			watchedAt: null,
			precision: "unknown",
			lastActivityAt: new Date(moment + 86_400_000),
		})
		assert.deepStrictEqual(entry("show-2"), {
			watchedAt: null,
			precision: "unknown",
			lastActivityAt: null,
		})
	}
})

test("pair-aware settings are isolated from an older role's legacy cache; writes reset both", async () => {
	const pair = { country: "DE", language: "fr", schemaVersion: 1, version: "saved-version" }
	await upsert({
		table: "user_setting",
		data: [{ user_id: user, key: "media_preferences_v1", value: JSON.stringify(pair) }],
		conflictColumns: ["user_id", "key"],
	})
	await execute("REFRESH TABLE user_setting")
	const { serializeCacheEntry } = await import("../utils/cache.ts")
	const legacy = cacheEntryKey(LEGACY_USER_SETTINGS_CACHE_NAME, { userId: user })
	await redis.setex(legacy, 300, serializeCacheEntry({ country_default: "US" }))
	assert.equal((await getUserSettings({ userId: user })).country_default, "DE")
	assert.ok(redis.values.has(legacy))
	await resetUserSettingsCache({ user_id: user })
	assert.equal(redis.values.has(legacy), false)
	assert.equal(redis.values.has(cacheEntryKey(USER_SETTINGS_CACHE_NAME, { userId: user })), false)
})

test("changing a score keeps the member's review until an explicit edit or removal", async () => {
	await updateScores({ ...params, score: 7, review: "Worth watching again with friends." })
	await updateScores({ ...params, score: 9 })
	const read = async () => (await getUserData({ user_id: user })).scores["movie-123"]
	assert.equal((await read()).score, 9)
	assert.equal((await read()).review, "Worth watching again with friends.")
	await updateScores({ ...params, score: 9, review: "Better on a second watch." })
	assert.equal((await read()).review, "Better on a second watch.")
	await updateScores({ ...params, score: 9, review: "" })
	assert.equal((await read()).review, null)
})

function scoreRequest(body: unknown, batch = false) {
	return {
		request: new Request("https://goodwatch.test/api/update-scores" + (batch ? "-batch" : ""), {
			method: "POST",
			body: JSON.stringify(body),
		}),
		params: {},
		context: {},
	}
}

test("the score API accepts 2,000 Unicode characters and rejects invalid reviews before writing", async () => {
	const { action } = await import("../routes/api.update-scores.tsx")
	const item = { tmdb_id: 123, media_type: "movie", score: 8 }
	const text = "𐐀".repeat(2000)
	await action(scoreRequest({ ...item, review: text }))
	assert.equal((await getUserData({ user_id: user })).scores["movie-123"].review, text)
	await action(scoreRequest({ ...item, score: 9 }))
	assert.equal((await getUserData({ user_id: user })).scores["movie-123"].review, text)
	for (const review of [null, 0, false, {}, [], text + "a"]) {
		const response = await action(scoreRequest({ ...item, score: 1, review }))
		assert.ok(response instanceof Response && response.status === 400)
	}
	assert.equal((await getUserData({ user_id: user })).scores["movie-123"].score, 9)
})

test("a stale invitation cannot score on the account that replaced it", async () => {
	const { action } = await import("../routes/api.update-scores.tsx")
	const item = { tmdb_id: 123, media_type: "movie", score: 7 }
	await action(scoreRequest({ ...item, accountId: "member-A" }))
	const response = await action(scoreRequest({ ...item, accountId: "member-B", score: 1 }))
	assert.ok(response instanceof Response && response.status === 403)
	assert.equal((await getUserData({ user_id: user })).scores["movie-123"].score, 7)
})

test("a library batch only changes scores and cannot inject a review", async () => {
	const { action } = await import("../routes/api.update-scores-batch.ts")
	await updateScores({ ...params, score: 7, review: "Keep this." })
	const item = { tmdb_id: 123, media_type: "movie", score: 9 }
	await action(scoreRequest({ items: [item] }, true))
	const entry = async () => (await getUserData({ user_id: user })).scores["movie-123"]
	assert.equal((await entry()).score, 9)
	assert.equal((await entry()).review, "Keep this.")
	const invalid = await action(scoreRequest({ items: [{ ...item, review: "" }] }, true))
	assert.equal(invalid.status, 400)
	assert.equal((await entry()).review, "Keep this.")
})

test("MCP rate_title does not replay a stale review from its snapshot", async () => {
	const { snapshot, applyTitleWrite } = await import("./mcp/title-write.server.ts")
	const title = { ...params, title: "A Movie", release_year: 2001 }
	await updateScores({ ...params, score: 7, review: "First draft." })
	const before = await snapshot(user, title)
	await updateScores({ ...params, score: 7, review: "Newer review." })
	await applyTitleWrite(
		user,
		"https://goodwatch.test",
		"rate_title",
		{ action_id: "rate", score: 8 },
		title,
		before,
		"rate",
	)
	const entry = (await getUserData({ user_id: user })).scores["movie-123"]
	assert.equal(entry.score, 8)
	assert.equal(entry.review, "Newer review.")
})

test("clearing a score keeps the review without leaving a rating or score-owned watch", async () => {
	setCrateClientForTest(db.tracking)
	await updateScores({ ...params, score: 7, review: "A good movie." })
	const cleared = await updateScores({ ...params, score: null })
	assert.equal(cleared.status, "success")
	const data = await getUserData({ user_id: user })
	assert.equal(data.scores["movie-123"], undefined)
	assert.equal(data.watchState["movie-123"], undefined)
	await updateScores({ ...params, score: 6 })
	assert.equal((await getUserData({ user_id: user })).scores["movie-123"].review, "A good movie.")
})

test("MCP Undo can restore a cleared score and remove a new score without losing the review", async () => {
	const { restoreTitleMark } = await import("./mcp/title-mark-store.server.ts")
	setCrateClientForTest(db.tracking)
	await updateScores({ ...params, score: 7, review: "A good movie." })
	const clear = await updateScores({ ...params, score: null })
	assert.ok(clear.written)
	assert.equal(
		await restoreTitleMark({ ...params, mark: "score", expected: clear.written, value: 7 }),
		"restored",
	)
	assert.equal(db.tracking.table("user_score")[0].review, "A good movie.")
	assert.equal(db.tracking.table("user_score")[0].score, 7)
	await updateScores({ ...params, score: null })
	const rated = await updateScores({ ...params, score: 9 })
	assert.ok(rated.written)
	assert.equal(
		await restoreTitleMark({ ...params, mark: "score", expected: rated.written, value: null }),
		"restored",
	)
	assert.equal(db.tracking.table("user_score")[0]?.review, "A good movie.")
	assert.equal(db.tracking.table("user_score")[0].score, null)
})

test("a score clear cannot delete a review added after the initial read", async () => {
	setCrateClientForTest(db.tracking)
	await updateScores({ ...params, score: 7 })
	db.tracking.before = async ({ sql }) => {
		if (!sql.startsWith("DELETE FROM user_score")) return
		db.tracking.before = undefined
		await updateScores({ ...params, score: 7, review: "Just added." })
	}
	const cleared = await updateScores({ ...params, score: null })
	assert.equal(cleared.status, "failed")
	assert.equal((await getUserData({ user_id: user })).scores["movie-123"].review, "Just added.")
})
