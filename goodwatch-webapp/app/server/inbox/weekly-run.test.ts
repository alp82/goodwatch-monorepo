import assert from "node:assert/strict"
import { test } from "node:test"
import { weeklyProduction } from "./weekly.server.ts"
import { scheduleWeekly, dueWeek, runWeekly, weeklyAudience } from "./weekly-run.server.ts"

test("only Wednesday from 14:00 Berlin, including the weeks on either side of DST", () => {
	for (const [date, hour] of [
		["2026-03-25", 13],
		["2026-04-01", 12],
		["2026-10-21", 12],
		["2026-10-28", 13],
	] as const) {
		const start = Date.parse(date + "T" + hour + ":00:00Z")
		assert.equal(dueWeek(start - 1), null)
		assert.ok(dueWeek(start))
		assert.ok(dueWeek(start + 9 * 3600000))
		assert.equal(dueWeek(start + 10 * 3600000), null)
		assert.equal(dueWeek(start - 86400000), null)
	}
})

test("one of two workers wins, pages in order and marks completion despite a member failure", async () => {
	const keys = new Map<string, string>()
	const redis = {
		async get(key: string) {
			return keys.get(key) ?? null
		},
		async set(key: string, value: string) {
			if (keys.has(key)) return null
			keys.set(key, value)
			return "OK" as const
		},
		async eval(_script: string, _n: number, key: string, token: string) {
			return keys.get(key) === token ? 1 : 0
		},
		async setex(key: string, _ttl: number, value: string) {
			keys.set(key, value)
			return "OK" as const
		},
	}
	const seen: string[] = []
	const run = () =>
		runWeekly(Date.parse("2026-12-16T13:00Z"), redis, {
			page: async (after) =>
				weeklyAudience(after, async (sql, args) => {
					assert.match(
						sql,
						/key = 'weekly_email' AND value = 'weekly' AND user_id > \? ORDER BY user_id LIMIT 50/,
					)
					return ["a", "b", "c"]
						.filter((id) => id > args[0])
						.slice(0, 2)
						.map((user_id) => ({ user_id }))
				}),
			send: async (id, week) => {
				seen.push(id + week)
				if (id === "b") throw Error()
			},
			pause: async () => {},
		})
	await Promise.all([run(), run()])
	assert.ok(keys.has("inbox:weekly:2026-W51"))
	keys.delete("inbox:weekly:2026-W51:lock")
	await run()
	assert.deepEqual(seen, ["a2026-W51", "b2026-W51", "c2026-W51"])
})

const production = {
	NODE_ENV: "production",
	SOURCE_COMMIT: "a".repeat(40),
	BETTER_AUTH_URL: "https://goodwatch.app",
	WEBAPP_ROLE: "page",
}
const hosts = "goodwatch.app,www.goodwatch.app,static.goodwatch.app"
const origins = "https://goodwatch.app,https://www.goodwatch.app,https://static.goodwatch.app"

test("Weekly requires the exact public host in either Coolify list", () => {
	assert.equal(weeklyProduction(production), false)
	for (const name of ["COOLIFY_URL", "COOLIFY_FQDN"]) {
		for (const list of [
			hosts,
			origins,
			"www.goodwatch.app, goodwatch.app ",
			"https://static.goodwatch.app, http://goodwatch.app/",
		]) {
			assert.equal(weeklyProduction({ ...production, [name]: list }), true, name + " " + list)
		}
		for (const list of [
			"",
			"www.goodwatch.app,static.goodwatch.app",
			"https://preview.goodwatch.app",
			"goodwatch.app.example.org",
			"https://goodwatch.app@preview.example.org",
			"https://example.org/goodwatch.app",
		]) {
			assert.equal(weeklyProduction({ ...production, [name]: list }), false, name + " " + list)
		}
	}
	assert.equal(
		weeklyProduction({ ...production, COOLIFY_URL: "www.goodwatch.app", COOLIFY_FQDN: origins }),
		true,
	)
})

test("only production schedules a check, never immediately on startup", (t) => {
	t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.parse("2026-12-16T13:07Z") })
	const prod = { ...production, COOLIFY_URL: hosts, COOLIFY_FQDN: origins }
	const started = t.mock.method(console, "info", () => {})
	let checks = 0
	const tick = async () => {
		checks++
	}
	for (const override of [
		{ NODE_ENV: "development" },
		{ NODE_ENV: "test" },
		{ NODE_TEST_CONTEXT: "child-v8" },
		{ SOURCE_COMMIT: "" },
		{ COOLIFY_URL: "", COOLIFY_FQDN: "" },
		{ COOLIFY_URL: "preview.goodwatch.app", COOLIFY_FQDN: "https://preview.goodwatch.app" },
		{ APP_ORIGIN: "https://preview.goodwatch.app" },
		{ AUTH_LOCAL_SERVICES: "true" },
	]) {
		scheduleWeekly({ ...prod, ...override }, tick)
	}
	scheduleWeekly(prod, tick)
	assert.deepEqual(
		started.mock.calls.map((call) => call.arguments),
		[["Weekly email scheduler started"]],
	)
	t.mock.timers.tick(8 * 60000 - 1)
	assert.equal(checks, 0)
	t.mock.timers.tick(1)
	assert.equal(checks, 1)
	t.mock.timers.tick(15 * 60000)
	assert.equal(checks, 2)
})

test("a long run keeps its lease and a replacement skips claims after a crash", async () => {
	const now = Date.parse("2026-12-16T13:00Z")
	let time = 0,
		expires = 0,
		owner = "",
		done = false
	const redis = {
		async get(key: string) {
			return key.endsWith(":lock") ? (time < expires ? owner : null) : done ? "1" : null
		},
		async set(_key: string, token: string, _mode: string, ttl: number) {
			if (time < expires) return null
			owner = token
			expires = time + ttl
			return "OK"
		},
		async eval(_script: string, _n: number, _key: string, token: string, ttl: number) {
			if (token !== owner || time >= expires) return 0
			expires = time + ttl
			return 1
		},
		async setex() {
			done = true
			return "OK"
		},
	}
	const sent: string[] = []
	const job = {
		page: async (after: string) => ["a", "b", "c", "d"].filter((id) => id > after),
		send: async (id: string) => {
			if (sent.includes(id)) return "already"
			sent.push(id)
			time += 400
			return "sent"
		},
		pause: async () => {},
	}
	await assert.rejects(
		runWeekly(now, redis, {
			...job,
			pause: async () => {
				throw Error("crash")
			},
		}),
	)
	assert.equal(done, false)
	await runWeekly(now, redis, job)
	assert.deepEqual(sent, ["a"])
	time += 901
	await runWeekly(now, redis, job)
	assert.deepEqual(sent, ["a", "b", "c", "d"])
	assert.equal(done, true)
})
