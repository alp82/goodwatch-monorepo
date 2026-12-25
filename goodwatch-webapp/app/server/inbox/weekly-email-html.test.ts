import assert from "node:assert/strict"
import { test } from "node:test"
import type { InboxLineView } from "../../domain/inbox.ts"
import { type WeeklyPremiere, weekWindow, weeklyContent } from "../../domain/weekly-email.ts"
import { weeklyEmail } from "./weekly-email-html.ts"

const window = weekWindow("2026-W51") as { start: number; end: number }
const at = Date.parse("2026-12-12T10:00:00Z")
const site = "https://goodwatch.app"
const offUrl = "https://goodwatch.app/email/weekly-off?u=me&t=signed"
const face = (handle: string) => ({ handle, avatar: { url: null, color: "rose" as const } })
const line = (over: Partial<InboxLineView> & Pick<InboxLineView, "kind">): InboxLineView => ({
	id: over.kind,
	at,
	unread: false,
	actors: (over.handles ?? []).slice(0, 2).map(face),
	handles: [],
	total: 0,
	href: "/x",
	...over,
})
const render = (lines: InboxLineView[]) => {
	const c = weeklyContent(lines, window)
	assert.ok(c)
	return weeklyEmail(c, { site, offUrl })
}
const arrival = line({
	kind: "available",
	href: "/movie/1-wildwood",
	title: { name: "Wildwood", poster: "/w.jpg" },
	service: "Netflix",
})

test("parts come in the owner's order: arrivals, among members, badges", () => {
	const { html, text } = render([
		line({
			kind: "badge",
			badge: { index: 3, label: "Took a chance: 25 titles" },
			href: "/u/me/badges?badge=x",
		}),
		line({ kind: "follow", handles: ["ana"] }),
		arrival,
	])
	const order = ["Landed on your services", "Among members", "Badges"].map((h) =>
		html.indexOf(`>${h}</h2>`),
	)
	assert.ok(order.every((i) => i > 0))
	assert.deepEqual(
		[...order].sort((a, b) => a - b),
		order,
	)
	assert.match(html, /https:\/\/image\.tmdb\.org\/t\/p\/w92\/w\.jpg/)
	assert.match(html, /href="https:\/\/goodwatch\.app\/movie\/1-wildwood"/)
	assert.match(text, /LANDED ON YOUR SERVICES[\s\S]*AMONG MEMBERS[\s\S]*BADGES/)
})

test("empty parts are left out, and a week with only arrivals says it was quiet", () => {
	const { html, text } = render([arrival])
	assert.doesNotMatch(html, />Among members</)
	assert.doesNotMatch(html, />Badges</)
	assert.match(
		html,
		/A quiet week among members, but something you wanted landed on your services\./,
	)
	assert.match(text, /A quiet week among members/)
	const badgesOnly = render([
		line({ kind: "badge", badge: { index: 1, label: "Seen it: 10 titles" } }),
	])
	assert.doesNotMatch(badgesOnly.html, /Landed on your services|Among members|A quiet week/)
})

test("replies are quoted, covered replies show the cover instead, and reactions add up into one emoji row", () => {
	const { html, text } = render([
		line({
			kind: "reply",
			handles: ["ana"],
			about: "your comment on",
			title: { name: "Severance", poster: null },
			detail: "S2 E4",
			quote: "That ending!",
		}),
		line({
			kind: "reply",
			handles: ["ben"],
			about: "your comment on",
			title: { name: "Severance", poster: null },
			detail: "S2 E5",
			covered: "Covered until you've watched S2 E5",
		}),
		line({
			kind: "reaction",
			handles: ["cy", "dee"],
			about: "your review of",
			title: { name: "Dune", poster: null },
			reactions: [
				["🔥", 2],
				["😂", 1],
			],
		}),
		line({
			kind: "reaction",
			handles: ["ana"],
			about: "your comment on",
			title: { name: "Arcane", poster: null },
			reactions: [["😂", 2]],
		}),
	])
	assert.match(html, /That ending!/)
	assert.match(html, /Covered until you&#39;ve watched S2 E5/)
	assert.match(html, /5 reactions<\/b> on your review of/)
	assert.ok(html.indexOf("😂</span>&nbsp;3") < html.indexOf("🔥</span>&nbsp;2"))
	assert.match(text, /your review of Dune and your comment on Arcane/)
	assert.match(text, /5 reactions: 😂 3 {2}🔥 2/)
})

test("member-written words are escaped", () => {
	const { html, subject } = render([
		line({
			kind: "reply",
			handles: ["ana"],
			about: "your comment on",
			title: { name: "<b>Dune</b>", poster: null },
			quote: "<script>alert(1)</script>",
		}),
	])
	assert.doesNotMatch(html, /<script>alert/)
	assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
	assert.match(html, /&lt;b&gt;Dune&lt;\/b&gt;/)
	assert.equal(subject, "GoodWatch Weekly · A new reply")
})

test("every email links to Settings › Inbox and email and turns off with the signed link", () => {
	const { html, text } = render([line({ kind: "follow", handles: ["ana"] })])
	assert.match(
		html,
		/href="https:\/\/goodwatch\.app\/settings\/inbox"[^>]*>Choose what&#39;s in it</,
	)
	assert.match(
		html,
		/href="https:\/\/goodwatch\.app\/email\/weekly-off\?u=me&amp;t=signed"[^>]*>Turn it off</,
	)
	for (const part of [html, text]) {
		assert.doesNotMatch(part, /You get this because|It never tells you/)
	}
	assert.match(text, /Choose what's in it: https:\/\/goodwatch\.app\/settings\/inbox/)
	assert.match(html, /href="https:\/\/goodwatch\.app\/inbox"[^>]*>Open your Inbox</)
	assert.match(text, /Turn it off: https:\/\/goodwatch\.app\/email\/weekly-off\?u=me&t=signed/)
	assert.match(html, /@media \(prefers-color-scheme: dark\)/)
})

test("the headline only promises visible arrivals and both parts identify Wishlist titles", () => {
	const tracked = Array.from({ length: 6 }, (_, i) => ({
		...arrival,
		at: at + i + 1,
		onWishlist: false,
		title: { name: "Show " + i, poster: null },
		href: "/show/" + i,
	}))
	const { subject, preheader, html, text } = render([...tracked, arrival])
	assert.equal(subject, "GoodWatch Weekly · Now streaming")
	assert.doesNotMatch(preheader + html + text, /Wildwood|Wishlist/)
	for (const part of [html, text]) assert.match(part, /1 more arrival in/)
	assert.match(render([arrival]).text, /It's on your Want to See list/)
})

test("a premiere stands among the arrivals with its tag, and is never one of those counted in the Inbox", () => {
	const premiere: WeeklyPremiere = {
		...arrival,
		id: "available:show:224377",
		at: at - 1000,
		title: { name: "Harry Potter", poster: "/p.jpg" },
		service: "HBO Max",
		premiere: true,
		serviceIds: [1899],
	}
	const lines = Array.from({ length: 7 }, (_, i) => ({ ...arrival, id: `available:movie:${i}` }))
	const c = weeklyContent(lines, window, { premieres: [premiere] })
	assert.ok(c)
	const { html, text } = weeklyEmail(c, { site, offUrl })
	assert.match(html, /Harry Potter<\/a> is on HBO Max now\. <span[^>]*>Premiere<\/span>/)
	assert.equal(html.match(/>Premiere</g)?.length, 1)
	assert.match(text, /- Premiere: Harry Potter is on HBO Max now\. It's on your Want to See list\./)
	for (const part of [html, text]) assert.match(part, /And 2 more arrivals in/)
})
