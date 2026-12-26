import assert from "node:assert/strict"
import { test } from "node:test"
import type { InboxLineView } from "../../domain/inbox.ts"
import {
	type ToldPremiere,
	type WeeklyPremiere,
	lastDays,
	weekWindow,
} from "../../domain/weekly-email.ts"
import {
	type SentState,
	type WeeklyDeps,
	PREMIERES_IN_WEEKLY_EMAIL,
	appWeeklyDeps,
	crateSentLog,
	sendTest,
	sendWeek,
	sentLogWeeks,
	weekFor,
	weeklyEnabled,
	weeklyAddress,
	weeklyAiRating,
} from "./weekly.server.ts"

const secret = "a-test-secret-that-is-long-enough-000"
const inWeek = Date.parse("2026-12-12T10:00:00Z")
const follow: InboxLineView = {
	id: "follow::2026-12-12",
	kind: "follow",
	at: inWeek,
	unread: true,
	actors: [{ handle: "ana", avatar: { url: null, color: "amber" } }],
	handles: ["ana"],
	total: 1,
	href: "/u/ana",
}

function deps({
	owner,
	week,
	...over
}: Partial<WeeklyDeps> & { owner?: string; week?: InboxLineView[] } = {}) {
	const sent: {
		to: string
		subject: string
		headers: Record<string, string>
		html: string
		text: string
	}[] = []
	const log = new Map<string, { state: SentState | "sent-untracked"; lines: number }>()
	const asked: { userId: string; before: number }[] = []
	const d: WeeklyDeps = {
		enabled: async (id) => id === "owner",
		sent: async () => {},
		aiRating: async () => null,
		picks: async () => [],
		record: async () => {},
		premieresInWeeklyEmail: true,
		premieres: async () => [],
		told: { before: async () => [], add: async () => {}, remove: async () => {} },
		env: {
			FEEDBACK_STAFF_MEMBER_IDS: ` ${owner ?? "owner"} , staff-2`,
			BETTER_AUTH_SECRET: secret,
		},
		site: "https://goodwatch.app",
		now: () => Date.parse("2026-12-13T18:00:00Z"),
		lines: async (userId, window) => {
			asked.push({ userId, before: window.end })
			return week ?? [follow]
		},
		address: async (userId) => (userId === "owner" ? "owner-address" : `${userId}-address`),
		send: async (message) => {
			sent.push(message)
		},
		pause: async () => {},
		log: {
			claim: async (userId, week) => {
				const key = `${userId}:${week}`
				if (log.has(key)) return false
				log.set(key, { state: "claimed", lines: 0 })
				return true
			},
			finish: async (userId, week, state, lines) => {
				log.set(`${userId}:${week}`, { state, lines })
			},
		},
		...over,
	}
	return { d, sent, log, asked }
}

test("weekly requires explicit opt-in, even for the owner", async () => {
	for (const value of [undefined, "off", "on", "weekly"]) {
		const enabled = (id: string) =>
			weeklyEnabled(id, async (sql, args) => {
				assert.match(sql, /FROM doc.user_setting WHERE user_id = \? AND key = 'weekly_email'/)
				assert.deepEqual(args, ["owner"])
				return value ? [{ value }] : []
			})
		const { d, sent } = deps({ enabled })
		assert.equal(
			await sendWeek("owner", "2026-W51", d),
			value === "weekly" ? "sent" : "not-in-audience",
		)
		assert.equal(sent.length, value === "weekly" ? 1 : 0)
	}
})

test("concurrent processes share only the primary-key claim and report a single accepted email", async () => {
	const events: unknown[] = []
	const { d, sent } = deps({
		enabled: async () => true,
		sent: async (...args) => {
			events.push(args)
		},
	})
	const results = await Promise.all([
		sendWeek("member", "2026-W51", d),
		sendWeek("member", "2026-W51", { ...d }),
	])
	assert.deepEqual(results.sort(), ["already", "sent"])
	assert.equal(sent.length, 1)
	assert.deepEqual(events, [["member", 1, ["follow"]]])
})

test("opting out during preparation or the retry pause stops delivery", async () => {
	for (const during of ["address", "pause"]) {
		let on = true,
			attempts = 0
		const { d } = deps({
			enabled: async () => on,
			address: async () => {
				if (during === "address") on = false
				return "address"
			},
			send: async () => {
				attempts++
				throw Object.assign(new Error(), { responseCode: 451 })
			},
			pause: async () => {
				on = false
			},
		})
		await sendWeek("owner", "2026-W51", d)
		assert.equal(attempts, during === "pause" ? 1 : 0)
	}
})

test("a week is sent once: claimed in the sent log, then marked sent with its line count", async () => {
	const { d, sent, log } = deps()
	assert.equal(await sendWeek("owner", "2026-W51", d), "sent")
	assert.equal(sent.length, 1)
	assert.equal(sent[0].to, "owner-address")
	assert.deepEqual(log.get("owner:2026-W51"), { state: "sent", lines: 1 })
	assert.equal(await sendWeek("owner", "2026-W51", d), "already")
	assert.equal(sent.length, 1)
})

test("the mail carries one-click List-Unsubscribe headers signed for that member", async () => {
	const { d, sent } = deps()
	await sendWeek("owner", "2026-W51", d)
	const [message] = sent
	assert.equal(message.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click")
	const url = /^<(https:[^>]+)>$/.exec(message.headers["List-Unsubscribe"])?.[1] as string
	assert.equal(new URL(url).searchParams.get("u"), "owner")
	assert.ok(message.html.includes(url.replace(/&/g, "&amp;")))
	assert.equal(message.subject, "GoodWatch Weekly · ana followed you")
})

test("an empty week is logged as empty and nothing is sent", async () => {
	const { d, sent, log } = deps({ week: [{ ...follow, at: Date.parse("2026-12-01T10:00:00Z") }] })
	assert.equal(await sendWeek("owner", "2026-W51", d), "empty")
	assert.equal(sent.length, 0)
	assert.deepEqual(log.get("owner:2026-W51"), { state: "empty", lines: 0 })
})

test("the week's lines are read up to the end of the week, through the Inbox reader", async () => {
	const { d, asked } = deps()
	await sendWeek("owner", "2026-W51", d)
	assert.deepEqual(asked, [
		{ userId: "owner", before: (weekWindow("2026-W51") as { end: number }).end },
	])
})

test("a failed send is retried once, then logged as failed", async () => {
	let tries = 0
	const flaky = deps({
		send: async () => {
			tries++
			if (tries === 1) throw Object.assign(new Error("SMTP down"), { responseCode: 451 })
		},
	})
	assert.equal(await sendWeek("owner", "2026-W51", flaky.d), "sent")
	assert.equal(tries, 2)
	tries = 0
	const down = deps({
		send: async () => {
			tries++
			throw Object.assign(new Error("SMTP down"), { responseCode: 451 })
		},
	})
	assert.equal(await sendWeek("owner", "2026-W51", down.d), "failed")
	assert.equal(tries, 2)
	assert.equal(down.log.get("owner:2026-W51")?.state, "failed")
})

test("nobody outside the audience gets a week, and nothing is claimed for them", async () => {
	const { d, sent, log } = deps()
	assert.equal(await sendWeek("staff-2", "2026-W51", d), "not-in-audience")
	assert.equal(await sendWeek("member", "2026-W51", d), "not-in-audience")
	assert.equal(sent.length, 0)
	assert.equal(log.size, 0)
})

test("a member without a confirmed address is logged as failed, never sent", async () => {
	const { d, sent, log } = deps({ address: async () => null })
	assert.equal(await sendWeek("owner", "2026-W51", d), "failed")
	assert.equal(sent.length, 0)
	assert.equal(log.get("owner:2026-W51")?.state, "failed")
})

test("the owner's test sends the last 7 days to the owner only, without the sent log, as often as asked", async () => {
	const { d, sent, log, asked } = deps()
	assert.deepEqual(await sendTest("owner", d), {
		sent: true,
		subject: "GoodWatch Weekly · ana followed you",
	})
	assert.deepEqual(await sendTest("owner", d), {
		sent: true,
		subject: "GoodWatch Weekly · ana followed you",
	})
	assert.equal(sent.length, 2)
	assert.ok(sent.every((m) => m.to === "owner-address"))
	assert.equal(log.size, 0)
	assert.equal(asked[0].before, d.now())
	await assert.rejects(sendTest("staff-2", d), /owner/)
	await assert.rejects(sendTest("member", d), /owner/)
	assert.equal(sent.length, 2)
	const quiet = deps({ week: [] })
	assert.deepEqual(await sendTest("owner", quiet.d), { sent: false, reason: "empty" })
	assert.equal(quiet.sent.length, 0)
})

test("a dry run renders any member's week without sending or logging", async () => {
	const { d, sent, log } = deps()
	const week = await weekFor("member", weekWindow("2026-W51") as { start: number; end: number }, d)
	assert.ok(week)
	assert.match(week.email.html, /Your week on GoodWatch/)
	assert.equal(sent.length, 0)
	assert.equal(log.size, 0)
	assert.equal(await weekFor("member", { start: 0, end: 1 }, deps({ week: [] }).d), null)
})

test("the sent log claims a week with an insert that does nothing on conflict", async () => {
	const statements: [string, unknown[]][] = []
	let rowcount = 1
	const log = crateSentLog(async (sql, args) => {
		statements.push([sql, args])
		return { rowcount }
	})
	assert.equal(await log.claim("me", "2026-W51"), true)
	rowcount = 0
	assert.equal(await log.claim("me", "2026-W51"), false)
	assert.match(
		statements[0][0],
		/^INSERT INTO doc\.user_weekly_email .*ON CONFLICT \(user_id, week\) DO NOTHING$/,
	)
	assert.deepEqual(statements[0][1], ["me", "2026-W51"])
	await log.finish("me", "2026-W51", "sent", 3)
	assert.deepEqual(statements[2], ["REFRESH TABLE doc.user_weekly_email", []])
	assert.match(
		statements[3][0],
		/^UPDATE doc\.user_weekly_email SET state = \?, lines = \?, sent_at = \? WHERE user_id = \? AND week = \?$/,
	)
	assert.deepEqual(statements[3][1].slice(0, 2), ["sent", 3])
	assert.ok(statements[3][1][2] instanceof Date)
	await log.finish("me", "2026-W52", "failed", 0)
	assert.deepEqual(statements[4], ["REFRESH TABLE doc.user_weekly_email", []])
	assert.equal(statements[5][1][2], null)
})

test("a failed send logs no address, even when the mail server's error names the recipient", async () => {
	const warned: string[] = []
	const warn = console.warn
	console.warn = (...args: unknown[]) => {
		warned.push(args.map(String).join(" "))
	}
	try {
		const { d } = deps({
			send: async () => {
				throw Object.assign(
					new Error(
						"Can't send mail - all recipients were rejected: 550 5.1.1 <owner-address>: no such user",
					),
					{ code: "EENVELOPE", responseCode: 550 },
				)
			},
		})
		assert.equal(await sendWeek("owner", "2026-W51", d), "failed")
		assert.deepEqual(await sendTest("owner", d), { sent: false, reason: "failed" })
		const malformed = deps({
			send: async () => {
				throw { code: "owner-address", responseCode: "owner-address" }
			},
		})
		assert.deepEqual(await sendTest("owner", malformed.d), { sent: false, reason: "failed" })
	} finally {
		console.warn = warn
	}
	assert.ok(warned.length > 0)
	assert.ok(
		warned.every((w) => !w.includes("owner-address")),
		warned.join("\n"),
	)
	assert.ok(
		warned.some((w) => w.includes("EENVELOPE")),
		warned.join("\n"),
	)
})

test("the sent log's recent weeks: counts per state, newest first, read without ids or addresses", async () => {
	const asked: [string, unknown[]][] = []
	const weeks = await sentLogWeeks(async (sql, args) => {
		asked.push([sql, args])
		return [
			{ week: "2026-W49", state: "sent", n: 1 },
			{ week: "2026-W51", state: "failed", n: 2 },
			{ week: "2026-W51", state: "sent", n: 4 },
			{ week: "2026-W51", state: "sent-untracked", n: 1 },
			{ week: "2026-W51", state: "claimed", n: 1 },
			{ week: "2026-W50", state: "empty", n: 3 },
			{ week: "2026-W50", state: "bogus", n: 9 },
		]
	}, Date.parse("2026-12-16T15:00:00Z"))
	assert.deepEqual(weeks, [
		{ week: "2026-W51", claimed: 1, sent: 5, empty: 0, failed: 2 },
		{ week: "2026-W50", claimed: 0, sent: 0, empty: 3, failed: 0 },
		{ week: "2026-W49", claimed: 0, sent: 1, empty: 0, failed: 0 },
	])
	const [sql, args] = asked[0]
	assert.match(
		sql,
		/^SELECT week, state, count\(\*\) AS n FROM doc\.user_weekly_email WHERE week IN \(/,
	)
	assert.doesNotMatch(sql.split(" FROM ")[0], /user_id|email|address/i)
	assert.match(sql, /state IN /)
	assert.deepEqual(
		args.slice(0, 8),
		Array.from({ length: 8 }, (_, i) => `2026-W${51 - i}`),
	)
	assert.deepEqual(args.slice(8), ["claimed", "sent", "empty", "failed", "sent-untracked"])
})

test("the eight Berlin weeks stay exact just after the spring clock change", async () => {
	await sentLogWeeks(async (_, args) => {
		assert.equal(args[0], "2026-W14")
		assert.equal(args[7], "2026-W07")
		return []
	}, Date.parse("2026-03-29T22:30Z"))
})

const badge = {
	...follow,
	kind: "badge" as const,
	handles: [],
	actors: [],
	badge: { index: 3, label: "AI connected" },
}
const picks = [1, 2, 3, 4].map((key) => ({
	key,
	title: "Film <" + key + ">",
	href: "/movie/" + key,
	poster: "/p.jpg",
	backdrop: "/b.jpg",
	match: 91,
	service: key === 2 ? "Amazon Prime Video" : "A & B",
	detail: "2026 · Drama",
}))

test("preview and test use next Wednesday's picks without consuming them, only a successful claim records slots", async () => {
	const events: (string | number[])[][] = []
	const { d, sent } = deps({
		week: [badge],
		picks: async (user, week) => {
			events.push([user, week])
			return picks
		},
		record: async (user, week, keys) => {
			assert.equal(sent.length, 2)
			events.push([user, week, keys])
		},
	})
	const preview = await weekFor("owner", lastDays(d.now()), d)
	assert.ok(preview)
	await sendTest("owner", d)
	assert.deepEqual(events, [
		["owner", "2026-W51"],
		["owner", "2026-W51"],
	])
	assert.equal(sent[0].html, preview.email.html)
	assert.equal(await sendWeek("owner", "2026-W51", d), "sent")
	assert.equal(await sendWeek("owner", "2026-W51", d), "already")
	assert.deepEqual(events.slice(2), [
		["owner", "2026-W51"],
		["owner", "2026-W51", [1, 2, 3, 4]],
	])
	const { html, text } = sent[1]
	assert.ok(html.indexOf("Open your Inbox") < html.indexOf("Watch next"))
	assert.match(html, /Film &lt;1&gt;/)
	assert.match(html, /A &amp; B/)
	assert.match(html, />Prime Video</)
	assert.match(text, /Amazon Prime Video/)
	assert.equal(html.match(/w780\/b.jpg/g)?.length, 1)
	assert.equal(html.match(/w185\/p.jpg/g)?.length, 3)
	for (const p of picks) assert.ok(text.includes(p.title) && text.includes(d.site + p.href))
})

test("no history on failed delivery and no picks lookup for empty weeks, arrivals or member news", async () => {
	let reads = 0,
		writes = 0
	for (const week of [[], [follow], [badge, { ...follow, kind: "available" as const }], [badge]]) {
		const { d } = deps({
			week,
			picks: async () => {
				reads++
				return picks
			},
			record: async () => {
				writes++
			},
			send: async () => {
				throw Error()
			},
		})
		await sendWeek("owner", "2026-W51", d)
	}
	assert.equal(reads, 1)
	assert.equal(writes, 0)
})

test("failed pick reads keep the badge news and a transient write retries only the history", async () => {
	const fallback = deps({
		week: [badge],
		picks: async () => {
			throw new Error("unavailable")
		},
	})
	assert.equal(await sendWeek("owner", "2026-W51", fallback.d), "sent")
	assert.match(fallback.sent[0].html, /AI connected/)
	assert.doesNotMatch(fallback.sent[0].html, /Watch next/)
	let attempts = 0
	const { d, sent, log } = deps({
		week: [badge],
		picks: async () => picks,
		record: async () => {
			if (++attempts === 1) throw new Error("timeout")
		},
	})
	assert.equal(await sendWeek("owner", "2026-W51", d), "sent")
	assert.equal(attempts, 2)
	assert.equal(sent.length, 1)
	assert.deepEqual(log.get("owner:2026-W51"), { state: "sent", lines: 1 })
})

test("a permanent history failure marks delivered mail as untracked without allowing a resend", async () => {
	const { d, sent, log } = deps({
		week: [badge],
		picks: async () => picks,
		record: async () => {
			throw new Error("unavailable")
		},
	})
	await assert.rejects(sendWeek("owner", "2026-W51", d), /unavailable/)
	assert.equal(log.get("owner:2026-W51")?.state, "sent-untracked")
	assert.equal(await sendWeek("owner", "2026-W51", d), "already")
	assert.equal(sent.length, 1)
})

test("owner week uses a verified AI rating, never infers a show from an earned badge", async () => {
	const week = [
		{
			...badge,
			badge: { index: 4, id: "apps-in-conversation", label: "In conversation: 1 title" },
		},
		{ ...badge, at: badge.at - 1 },
	]
	const { d } = deps({
		week,
		aiRating: async (user, w) => {
			assert.equal(user, "owner")
			assert.deepEqual(w, lastDays(d.now()))
			return "show"
		},
	})
	const preview = await weekFor("owner", lastDays(d.now()), d)
	assert.equal(preview?.email.subject, "GoodWatch Weekly · New badges")
	assert.equal(preview?.email.preheader, "You rated a show through an AI app.")
	assert.match(preview!.email.html, /<title>GoodWatch Weekly · New badges<\/title>/)
	assert.match(preview!.email.html, /mso-hide:all;">You rated a show through an AI app\./)
	d.aiRating = async () => {
		throw new Error("unavailable")
	}
	const fallback = await weekFor("owner", lastDays(d.now()), d)
	assert.equal(fallback?.email.preheader, "You earned a badge for rating through an AI app.")
})

test("only whole-title AI scores in the member’s week verify the media type", async () => {
	const rows = [
		{ source: "web", type: "movie", score: 7 },
		{ source: "mcp", part: "episode", type: "show", score: 9 },
		{ source: "mcp", type: "show", score: null },
	]
	const read = () =>
		weeklyAiRating("owner", lastDays(inWeek), async (sql, args) => {
			assert.match(
				sql,
				/user_id = \? AND kind = 'score' AND by_import = false AND logged_at >= \? AND logged_at < \?.*LIMIT 64/,
			)
			assert.deepEqual(args, ["owner", lastDays(inWeek).start, inWeek])
			return rows.map((row) => ({ payload: JSON.stringify(row) }))
		})
	assert.equal(await read(), null)
	rows.push({ source: "mcp_batch", type: "movie", score: 8 })
	assert.equal(await read(), "movie")
})

test("ambiguous SMTP outcomes keep the claim and never record picks or sent events", async () => {
	for (const error of [
		{ code: "ETIMEDOUT", timeoutType: "SOCKET_TIMEOUT" },
		{ code: "ETIMEDOUT" },
		{ code: "ECONNECTION" },
		{ code: "EPIPE" },
		new Error("Connection closed"),
	]) {
		let attempts = 0,
			records = 0,
			events = 0
		const { d, log } = deps({
			week: [badge],
			picks: async () => picks,
			record: async () => {
				records++
			},
			sent: async () => {
				events++
			},
			send: async () => {
				attempts++
				throw error
			},
		})
		assert.equal(await sendWeek("owner", "2026-W51", d), "failed")
		assert.equal(await sendWeek("owner", "2026-W51", d), "already")
		assert.equal(log.get("owner:2026-W51")?.state, "claimed")
		assert.deepEqual([attempts, records, events], [1, 0, 0])
	}
})

test("a retry cannot go to a removed, unverified or replaced address", async () => {
	for (const next of [null, "new-address"]) {
		let attempts = 0
		const { d } = deps({
			address: async () => (attempts ? next : "old-address"),
			send: async () => {
				attempts++
				throw { responseCode: 451 }
			},
		})
		await sendWeek("owner", "2026-W51", d)
		assert.equal(attempts, 1)
	}
})

test("delivery requires a live, verified, unblocked recipient looked up only by ID", async () => {
	const active = { id: "owner", email: "fixture@example.invalid", emailVerified: true }
	for (const account of [
		null,
		active,
		{ ...active, blocked: true },
		{ ...active, banned: true },
		{ ...active, emailVerified: false },
		{ ...active, id: "other" },
	]) {
		const result = await weeklyAddress(
			"owner",
			async (id) => {
				assert.equal(id, "owner")
				return account
			},
			async (sql, args) => {
				assert.match(sql, /FROM doc.user_profile WHERE user_id = \? AND deleted_at IS NOT NULL/)
				assert.deepEqual(args, ["owner"])
				return []
			},
		)
		assert.equal(result, account === active ? active.email : null)
	}
	assert.equal(
		await weeklyAddress(
			"owner",
			async () => active,
			async () => [{ user_id: "owner" }],
		),
		null,
	)
})

// ---------- Premieres ----------

const potter = (at = "2026-12-25T00:00:00Z"): WeeklyPremiere => ({
	...arrival(at),
	premiere: true,
	serviceIds: [1899],
})
function arrival(at: string, serviceId = 1899): InboxLineView {
	return {
		id: "available:show:224377",
		kind: "available",
		at: Date.parse(at),
		unread: false,
		actors: [],
		handles: [],
		total: 0,
		href: "/show/224377-harry-potter",
		title: { name: "Harry Potter", poster: "/p.jpg" },
		service: serviceId === 1899 ? "HBO Max" : "Netflix",
		serviceId,
		onWishlist: true,
	}
}

/** A told log in memory, shared by the weeks of one test. */
function toldLog() {
	const rows: (ToldPremiere & { week: string })[] = []
	return {
		rows,
		before: async (_: string, week: string) => rows.filter((r) => r.week < week),
		add: async (_: string, week: string, premieres: readonly WeeklyPremiere[]) => {
			rows.push(...premieres.map(({ id, serviceIds }) => ({ id, serviceIds, week })))
		},
		remove: async (_: string, week: string) => {
			rows.splice(0, rows.length, ...rows.filter((r) => r.week !== week))
		},
	}
}

test("a premiere is told once: its own offer is no news in a later week", async () => {
	const told = toldLog()
	const first = deps({ week: [], premieres: async () => [potter()], told })
	assert.equal(await sendWeek("owner", "2026-W53", first.d), "sent")
	assert.match(first.sent[0].text, /Harry Potter is on HBO Max now/)
	assert.deepEqual(told.rows, [
		{ id: "available:show:224377", serviceIds: [1899], week: "2026-W53" },
	])

	const next = deps({ week: [arrival("2026-12-31T00:00:00Z")], told })
	assert.equal(await sendWeek("owner", "2027-W01", next.d), "empty")
	assert.equal(next.sent.length, 0)

	const other = deps({ week: [arrival("2026-12-31T00:00:00Z", 8)], told })
	assert.equal(await sendWeek("owner", "2027-W01", other.d), "sent")
	assert.match(other.sent[0].text, /Harry Potter is on Netflix now/)
})

test("a premiere that moved to a later day isn't told again", async () => {
	const told = toldLog()
	const { d } = deps({ week: [], premieres: async () => [potter()], told })
	await sendWeek("owner", "2026-W53", d)
	const moved = deps({ week: [], premieres: async () => [potter("2026-12-31T00:00:00Z")], told })
	assert.equal(await sendWeek("owner", "2027-W01", moved.d), "empty")
})

test("an offer that arrives in the premiere's week is one line, the arrival", async () => {
	const told = toldLog()
	const { d, sent } = deps({
		week: [arrival("2026-12-27T00:00:00Z")],
		premieres: async () => [potter()],
		told,
	})
	assert.equal(await sendWeek("owner", "2026-W53", d), "sent")
	assert.equal(sent[0].text.match(/Harry Potter is on HBO Max now/g)?.length, 1)
	assert.doesNotMatch(sent[0].html, /Premiere/)
	assert.deepEqual(told.rows, [])
})

test("a premiere is told exactly once, whatever day its offer arrives", async () => {
	const DAY = 86_400_000
	const told: Record<string, string> = {}
	for (let offer = Date.parse("2026-12-26"); offer <= Date.parse("2027-01-08"); offer += DAY) {
		const log = toldLog()
		const mails: string[] = []
		for (const week of ["2026-W53", "2027-W01", "2027-W02"]) {
			// Sent on Wednesday at 14:00: the offer of that very day has ended the hint, and is the next week's news.
			const { end } = weekWindow(week) as { end: number }
			const arrived = offer < end + 14 * 3_600_000
			const { d, sent } = deps({
				week: arrived && offer < end ? [arrival(new Date(offer).toISOString())] : [],
				premieres: async () => (arrived ? [] : [potter()]),
				told: log,
			})
			await sendWeek("owner", week, d)
			for (const { html } of sent)
				mails.push(`${week} ${/Premiere/.test(html) ? "premiere" : "arrival"}`)
		}
		told[new Date(offer).toISOString().slice(5, 10)] = mails.join(", ")
	}
	assert.deepEqual(told, {
		"12-26": "2026-W53 arrival",
		"12-27": "2026-W53 arrival",
		"12-28": "2026-W53 arrival",
		"12-29": "2026-W53 arrival",
		"12-30": "2027-W01 arrival",
		"12-31": "2026-W53 premiere",
		"01-01": "2026-W53 premiere",
		"01-02": "2026-W53 premiere",
		"01-03": "2026-W53 premiere",
		"01-04": "2026-W53 premiere",
		"01-05": "2026-W53 premiere",
		"01-06": "2026-W53 premiere",
		"01-07": "2026-W53 premiere",
		"01-08": "2026-W53 premiere",
	})
})

test("a premiere waits for its day", async () => {
	const { d } = deps({ week: [], premieres: async () => [potter("2026-12-30T00:00:00Z")] })
	assert.equal(await sendWeek("owner", "2026-W53", d), "empty")
})

test("an email that surely didn't go out leaves the offer's arrival to be told; one that may have doesn't", async () => {
	for (const [error, kept] of [
		[Object.assign(new Error("no"), { responseCode: 550 }), 0],
		[Object.assign(new Error("lost"), { code: "ETIMEDOUT" }), 1],
	] as const) {
		const told = toldLog()
		const { d } = deps({
			week: [],
			premieres: async () => [potter()],
			told,
			send: async () => {
				throw error
			},
		})
		assert.equal(await sendWeek("owner", "2026-W53", d), "failed")
		assert.equal(told.rows.length, kept)
	}
	const told = toldLog()
	const { d } = deps({
		week: [],
		premieres: async () => [potter()],
		told,
		address: async () => null,
	})
	assert.equal(await sendWeek("owner", "2026-W53", d), "failed")
	assert.equal(told.rows.length, 0)
})

test("premieres that can't be noted, or checked against the history, are left out of the email", async () => {
	const broken = async () => {
		throw new Error("no table")
	}
	for (const over of [{ add: broken }, { before: broken }]) {
		const { d, sent } = deps({
			premieres: async () => [potter()],
			told: { ...toldLog(), ...over },
			week: [{ ...follow, at: Date.parse("2026-12-25T10:00:00Z") }],
		})
		assert.equal(await sendWeek("owner", "2026-W53", d), "sent")
		assert.doesNotMatch(sent[0].text, /Harry Potter/)
		assert.match(sent[0].text, /followed you/)
	}
})

test("the owner's test and a preview note nothing", async () => {
	const told = toldLog()
	const { d } = deps({
		week: [],
		premieres: async () => [potter("2026-12-13T00:00:00Z")],
		told,
	})
	assert.deepEqual((await sendTest("owner", d)).sent, true)
	assert.deepEqual(told.rows, [])
})

test("members' emails tell premieres", () => {
	assert.equal(PREMIERES_IN_WEEKLY_EMAIL, true)
	assert.equal(appWeeklyDeps.premieresInWeeklyEmail, PREMIERES_IN_WEEKLY_EMAIL)
})

test("switched off, no member's email tells or notes a premiere, and an offer's arrival is news as before", async () => {
	const never = async () => assert.fail("read or wrote a premiere")
	const off = {
		premieresInWeeklyEmail: false,
		premieres: never,
		told: { before: never, add: never, remove: never },
	}
	const alone = deps({ ...off, week: [] })
	assert.equal(await sendWeek("owner", "2026-W53", alone.d), "empty")

	// An email with the switch off is the one a member without premieres gets, to the letter.
	const week = [
		{ ...follow, at: Date.parse("2026-12-26T10:00:00Z") },
		arrival("2026-12-27T00:00:00Z"),
	]
	const [before, now] = [deps({ week }), deps({ ...off, week })]
	assert.equal(await sendWeek("owner", "2026-W53", before.d), "sent")
	assert.equal(await sendWeek("owner", "2026-W53", now.d), "sent")
	assert.deepEqual(now.sent, before.sent)
	assert.match(now.sent[0].text, /Harry Potter is on HBO Max now/)

	const failed = deps({
		...off,
		week,
		send: async () => {
			throw Object.assign(new Error("no"), { responseCode: 550 })
		},
	})
	assert.equal(await sendWeek("owner", "2026-W53", failed.d), "failed")
})

test("the owner's test and preview show a premiere even when members' emails don't", async () => {
	const { d, sent, log } = deps({
		premieresInWeeklyEmail: false,
		week: [],
		premieres: async () => [potter("2026-12-13T00:00:00Z")],
	})
	assert.match((await weekFor("owner", lastDays(d.now()), d))?.email.text ?? "", /Harry Potter/)
	assert.equal((await sendTest("owner", d)).sent, true)
	assert.match(sent[0].html, /Premiere/)
	assert.equal(log.size, 0)
})
