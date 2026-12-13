// The staff Discord thread for a Talk report or spam hold, and the staff presses on it (community-talk spec, section 6).
import assert from "node:assert/strict"
import { test } from "node:test"
import {
	type PostReport,
	detailsMessage,
	duplicateComponents,
	reportComponents,
	threadName,
} from "./discord-post.ts"
import { parseTalkButton } from "./talk-buttons.ts"
import { talkReviewInteraction } from "./talk-review.server.ts"

const id = "ab".repeat(32)
const createdAt = 1800000000000
const report: PostReport = {
	id,
	kind: "talk",
	message: "The sandworm ride is huge on a big screen",
	metadata: {
		target: "post:01KCZ0000000000000000000AA",
		url: "/movie/438631-dune-part-two#post-01KCZ0000000000000000000AA",
		where: "Dune: Part Two",
		post: "comment",
		author: { id: "u1", handle: "ana", joinedAt: createdAt - 90 * 86_400_000 },
		postedAt: createdAt - 3_600_000,
		spoiler: "check",
		check: {
			verdict: "live",
			answers: { dig: 0.05, spoiler: 0.81, spam: 0.02 },
			model: "jev-1.13.0",
			undone_by_author: "2026-12-14T12:00:00.000Z",
		},
		reason: "other",
		note: "Reads like an ad",
	},
	memberId: "u2",
	createdAt,
	dedupeKey: "talk:post:01KCZ0000000000000000000AA",
}
const options = { origin: "https://goodwatch.app", memberHandle: "bob", screenshotInline: true }
const texts = (components: unknown) =>
	JSON.stringify(components)
		.match(/"content":"((?:[^"\\]|\\.)*)"/g)!
		.join("\n")
const buttons = (components: unknown): { custom_id?: string; url?: string; label: string }[] =>
	JSON.parse(JSON.stringify(components))
		.flatMap((c: { type: number; components?: unknown[] }) => (c.type === 1 ? c.components : []))
		.filter(Boolean)

test("a Talk thread shows the post, where and who, the check, the reason, the count and a link to the post", () => {
	const components = reportComponents(report, { ...options, interactive: true })
	const text = texts(components)
	assert.match(text, /🚩 Talk report · Dune\\+: Part Two/)
	assert.match(text, /Comment by @​ana · joined <t:\d+:R> · posted <t:\d+:R>/)
	assert.match(text, /The sandworm ride is huge on a big screen/)
	assert.match(
		text,
		/Check\*\* `live` · dig 0\.05 · spoiler 0\.81 · spam 0\.02 · `jev-1\.13\.0` · covered by the check · the author took the check's cover off/,
	)
	assert.match(text, /Reason\*\* Something else: Reads like an ad/)
	assert.match(text, /Reported by\*\* 1 member/)
	const row = buttons(components)
	assert.equal(
		row.find((b) => b.label === "Open post")?.url,
		"https://goodwatch.app/movie/438631-dune-part-two#post-01KCZ0000000000000000000AA",
	)
	assert.deepEqual(
		row.filter((b) => b.custom_id).map((b) => [b.label, b.custom_id]),
		[
			["Keep", `feedback:talk:keep:${id}`],
			["Cover", `feedback:talk:cover:${id}`],
			["Hide", `feedback:talk:hide:${id}`],
			["Hide and block posting for 7 days", `feedback:talk:block:${id}`],
		],
	)
	assert.equal(threadName(report), "Talk report: The sandworm ride is huge on a big screen")
	assert.equal(
		buttons(reportComponents(report, options)).filter((b) => b.custom_id).length,
		0,
		"webhook posts carry no staff buttons",
	)
})

test("a spam hold's thread says so and offers Release and Hide", () => {
	const held: PostReport = {
		...report,
		memberId: null,
		metadata: { ...report.metadata, held: true, reason: undefined, note: undefined },
	}
	const components = reportComponents(held, { ...options, interactive: true })
	assert.match(texts(components), /Held as spam · Dune\\+: Part Two/)
	assert.match(texts(components), /Only its author sees it until you release or hide it/)
	assert.deepEqual(
		buttons(components)
			.filter((b) => b.custom_id)
			.map((b) => b.label),
		["Release", "Hide"],
	)
	assert.match(threadName(held), /^Held as spam: /)
	assert.match(texts(detailsMessage(held, options.origin).components), /Opened by\*\* the check/)
})

test("another report is a short reply with the new reason and the total, not the post again", () => {
	const reply = duplicateComponents(
		{ ...report, metadata: { ...report.metadata, reason: "spam", note: undefined } },
		3,
		options,
	)
	const text = texts(reply)
	assert.match(text, /\+1 report\*\* \(3 total\) · Member @​bob/)
	assert.match(text, /> Spam or ads/)
	assert.doesNotMatch(text, /sandworm/)
	const details = texts(detailsMessage(report, options.origin).components)
	assert.match(details, /Reporter id\*\* `u2`/)
	assert.match(details, /Post\*\* `post:01KCZ0000000000000000000AA`/)
	assert.match(details, /Author id\*\* `u1`/)
})

test("staff buttons parse strictly", () => {
	assert.deepEqual(parseTalkButton(`feedback:talk:hide:${id}`), { action: "hide", reportId: id })
	assert.deepEqual(parseTalkButton(`feedback:talk:undo:${id}:2`), {
		action: "undo",
		reportId: id,
		seq: 2,
	})
	assert.equal(parseTalkButton(`feedback:talk:undo:${id}`), null)
	assert.equal(parseTalkButton(`feedback:talk:hide:${id}:2`), null)
	assert.equal(parseTalkButton(`feedback:talk:delete:${id}`), null)
	assert.equal(parseTalkButton(`feedback:approve:${id}`), null)
})

test("a press answers in the thread with what was decided and an Undo for it", async () => {
	const calls: unknown[] = []
	const deps = {
		decide: async (reportId: string, action: "block", actor: string) => {
			calls.push(["decide", reportId, action, actor])
			return { action, seq: 3, until: createdAt + 7 * 86_400_000 }
		},
		undo: async (reportId: string, seq: number, actor: string) => {
			calls.push(["undo", reportId, seq, actor])
			if (seq === 1) throw Response.json({ error: "Undo “Hide” first." }, { status: 409 })
			return { action: "cover" as const, seq }
		},
	}
	const press = (customId: string) => ({
		type: 3,
		data: { custom_id: customId },
		member: { user: { id: "42", global_name: "Alp" } },
	})
	const decided = await talkReviewInteraction(
		press(`feedback:talk:block:${id}`),
		deps as never,
		() => createdAt,
	)
	assert.equal(decided.flags & 64, 0, "public in the thread")
	assert.match(texts(decided.components), /Hidden, and posting blocked\*\* until <t:\d+:D>/)
	assert.match(texts(decided.components), /By Alp · <t:1800000000:R>/)
	assert.deepEqual(
		buttons(decided.components).map((b) => b.custom_id),
		[`feedback:talk:undo:${id}:3`],
	)
	const undone = await talkReviewInteraction(press(`feedback:talk:undo:${id}:2`), deps as never)
	assert.match(texts(undone.components), /Undone:\*\* Cover\./)
	const refused = await talkReviewInteraction(press(`feedback:talk:undo:${id}:1`), deps as never)
	assert.match(texts(refused.components), /Undo “Hide” first\./)
	assert.deepEqual(calls[0], ["decide", id, "block", "42"])
})
