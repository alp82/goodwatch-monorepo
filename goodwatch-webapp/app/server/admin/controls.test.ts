import assert from "node:assert/strict"
import { test } from "node:test"
import { type ControlDeps, type LogRow, Refused, createControls, titleOf } from "./controls.ts"

function setup(over: Partial<ControlDeps> = {}) {
	const calls: string[] = []
	const lines = new Map<string, LogRow>()
	let n = 0
	const run = createControls({
		now: () => 1000,
		newId: () => `line${++n}`,
		log: {
			async add(row) {
				calls.push(`log ${row.action}`)
				lines.set(row.id, { ...row })
			},
			get: async (id) => lines.get(id) ?? null,
			async finish(id, state, detail) {
				Object.assign(lines.get(id)!, { state, detail })
			},
			async undone(id, at) {
				Object.assign(lines.get(id)!, { undone_at: at })
				return true
			},
		},
		report: async (id) =>
			id === "gone"
				? null
				: {
						status: "new",
						kind: id === "post" ? "talk" : "bug",
						message: "It broke.\nTwice.",
						to: id === "guest" ? null : "a@b.c",
					},
		setStatus: async (id, status) => void calls.push(`status ${id} ${status}`),
		mail: async (to, _, text) => void calls.push(`mail ${to} ${JSON.stringify(text)}`),
		talk: {
			async decide(id, action) {
				calls.push(`talk ${id} ${action}`)
				return { seq: 3 }
			},
			undo: async (id, seq) => void calls.push(`talk undo ${id} ${seq}`),
		},
		deletePhoto: async () => true,
		sendAccountMail: async () => "sent",
		refreshTitle: async (type, id) => void calls.push(`refresh ${type} ${id}`),
		...over,
	})
	const act = (fields: Record<string, string>) => {
		const form = new FormData()
		for (const [key, value] of Object.entries(fields)) form.set(key, value)
		return run("owner", form)
	}
	return { act, calls, lines }
}

test("the line is written before the action runs, and undo puts the old status back once", async () => {
	const { act, calls, lines } = setup()
	const done = await act({ intent: "status", id: "r1", status: "done" })
	assert.deepEqual(calls, ["log status:done", "status r1 done"])
	assert.equal(lines.get("line1")?.state, "done")
	await act({ intent: "undo", line: done.undo! })
	assert.equal(calls.at(-1), "status r1 new")
	await assert.rejects(act({ intent: "undo", line: done.undo! }), Refused)
})

test("nothing runs when the line can't be written", async () => {
	const calls: string[] = []
	const { act } = setup({
		log: {
			add: async () => {
				throw new Error("no table")
			},
			get: async () => null,
			finish: async () => {},
			undone: async () => true,
		},
		deletePhoto: async () => {
			calls.push("deleted")
			return true
		},
	})
	await assert.rejects(act({ intent: "photo", member: "m" }), /no table/)
	assert.deepEqual(calls, [])
})

test("a reply quotes the message, closes the report, and stays open when the mail fails", async () => {
	const ok = setup()
	await ok.act({ intent: "reply", id: "r1", text: " Fixed. " })
	assert.deepEqual(ok.calls.slice(1), [
		'mail a@b.c "Fixed.\\n\\n> It broke.\\n> Twice.\\n"',
		"status r1 done",
	])
	const bad = setup({
		mail: async () => {
			throw new Error("smtp")
		},
	})
	await assert.rejects(bad.act({ intent: "reply", id: "r1", text: "Fixed." }), /smtp/)
	assert.deepEqual(bad.calls, ["log reply"])
	assert.equal(bad.lines.get("line1")?.state, "failed")
})

test("what can't be done is refused without a line", async () => {
	const { act, calls } = setup()
	const refused: Record<string, string>[] = [
		{ intent: "reply", id: "guest", text: "Hi" },
		{ intent: "reply", id: "r1", text: "  " },
		{ intent: "status", id: "gone", status: "done" },
		{ intent: "status", id: "post", status: "done" },
		{ intent: "status", id: "r1", status: "nope" },
		{ intent: "talk", id: "post", action: "toString" },
		{ intent: "constructor" },
		{ intent: "refresh", title: "Fight Club" },
	]
	for (const fields of refused) await assert.rejects(act(fields), Refused)
	assert.deepEqual(calls, [])
})

test("a decision on a post is undone by its number on the report", async () => {
	const { act, calls } = setup()
	const done = await act({ intent: "talk", id: "post", action: "hide" })
	await act({ intent: "undo", line: done.undo! })
	assert.deepEqual(calls.slice(1), ["talk post hide", "talk undo post 3"])
})

test("a title is read from its address", () => {
	assert.deepEqual(titleOf("https://goodwatch.app/movie/550-fight-club?x=1"), {
		type: "movie",
		id: 550,
	})
	assert.deepEqual(titleOf("/show/1396"), { type: "show", id: 1396 })
	assert.equal(titleOf("/person/5"), null)
	assert.equal(titleOf("movie/0"), null)
})
