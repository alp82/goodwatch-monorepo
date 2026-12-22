// The start page in the server's HTML (guest/GuestStart.tsx, member/MemberStart.tsx): what a crawler reads, and what
// the first paint shows before any script runs.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

type Member = "full" | "few" | "noShows" | "noWishlist" | "new"

const rendered = JSON.parse(
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/start/start-render.test-support.tsx",
		],
		{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 },
	)
		.split("__START_RENDER__")
		.at(-1) ?? "",
) as {
	activity: string
	emptyActivity: string
	guest: string
	warming: string
	members: Record<Member, string>
	later: string
	plain: string
}

const { guest, warming, members } = rendered
const everyPage: [string, string][] = [
	["guest", guest],
	["warming", warming],
	["later", rendered.later],
	["plain", rendered.plain],
	...Object.entries(members),
]
const imgs = (html: string) => [...html.matchAll(/<img\b[^>]*>/g)].map(([tag]) => tag)
const links = (html: string) =>
	[...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map(([, href]) => href)
/** The stage's HTML: the page up to what stands under it. */
const stage = (html: string) => html.slice(0, html.indexOf("</section>"))
const tabs = (html: string) =>
	[
		...html.matchAll(
			/<button type="button" role="radio" aria-checked="(true|false)"[^>]*>(?:<svg[\s\S]*?<\/svg>)?([^<]*)</g,
		),
	].map(([, on, label]) => ({ on: on === "true", label }))

test("one H1 on every page, the same words, hidden from sight; no other H1 and nothing below H3", () => {
	for (const [name, html] of everyPage) {
		assert.equal(html.match(/<h1\b/g)?.length, 1, name)
		assert.match(html, /<h1 id="start-heading" class="sr-only">Find something to watch<\/h1>/, name)
		assert.match(
			html,
			/<section aria-labelledby="start-heading" class="start-stage roll-stage"/,
			name,
		)
		assert.ok(!/<h[4-6]\b/.test(html), name)
	}
})

test("both paintings are in the HTML at full opacity, each blanked where the other one is drawn", () => {
	for (const [name, html] of everyPage) {
		const pictures = imgs(html).filter((tag) => /start-room/.test(tag))
		assert.equal(pictures.length, 2, name)
		for (const tag of pictures) {
			assert.match(tag, /fetchpriority="high"/)
			assert.match(tag, /elementtiming="hero"/)
			assert.doesNotMatch(tag, /opacity/)
		}
	}
})

test("no search field, no way to Discover from the stage, and no match percentages anywhere", () => {
	for (const [name, html] of everyPage) {
		assert.doesNotMatch(html, /<(input|textarea)\b/, name)
		assert.ok(
			!links(stage(html)).some((href) => href.startsWith("/discover")) || name === "warming",
			name,
		)
		assert.doesNotMatch(html, /\d+\s?% match|match_percentage|taste match/i, name)
	}
})

test("a guest's roll: its tags are the headline, each a button to its menu, with the dice and the intro", () => {
	assert.match(guest, /role="group" aria-label="How about: Dark \+ Comedy"/)
	assert.match(guest, />How about<\/p>/)
	const tagButtons = [
		...guest.matchAll(
			/<button type="button" class="roll-tag"[^>]*aria-haspopup="dialog"[^>]*>[\s\S]*?<\/button>/g,
		),
	].map(([button]) => button)
	assert.equal(tagButtons.length, 2)
	assert.match(tagButtons[0], />Dark<\/span>[\s\S]*?>Mood<svg/)
	assert.match(tagButtons[1], />Comedy<\/span>[\s\S]*?>Genre<svg/)
	assert.match(guest, /class="roll-tag roll-tag-add"[^>]*aria-label="Add a third tag"/)
	// A tag with a color wears it; a genre has none.
	assert.match(tagButtons[0], /style="--roll-tag-hue:#6d5bd0"/)
	assert.doesNotMatch(tagButtons[1], /--roll-tag-hue/)
	assert.match(
		guest,
		/<button type="button" class="roll-dice" data-start-dice="">[\s\S]*?Roll again/,
	)
	// The intro works without scripts: a real link to the page that explains GoodWatch.
	assert.match(guest, /<a href="\/how-it-works" aria-haspopup="dialog"[^>]*class="roll-intro"/)
	assert.match(guest, />How it works<\/span><\/a>/)
	// A guest has no tabs.
	assert.deepEqual(tabs(guest), [])
})

test("a guest's results: every title of the roll as a love toggle with a real link, and the roll's own page", () => {
	const cards = guest.match(/<li class="roll-rail-card"/g) ?? []
	assert.equal(cards.length, 18)
	// The heart and info glyphs are CSS backgrounds. Each card still needs its badge and info link.
	assert.equal(
		(guest.match(/class="roll-love-badge" aria-hidden="true"/g) ?? []).length,
		cards.length,
	)
	const info = guest.match(/<a [^>]*class="roll-love-info"[^>]*>/g) ?? []
	assert.equal(info.length, cards.length)
	for (let i = 0; i < 18; i++) {
		const href = `/movie/${1000 + i}-roll-title-${1000 + i}`
		assert.deepEqual(links(info[i]), [href])
	}
	assert.equal((guest.match(/class="roll-love-tap" aria-pressed="false"/g) ?? []).length, 18)
	assert.match(guest, />Tap the ones you loved<\/p>/)
	const deal =
		guest.match(/<nav[^>]*aria-label="Browse this deal"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? ""
	assert.deepEqual(links(deal), [
		"/movies/moods/dark/comedy",
		"/shows/moods/cozy?with=trope%3Afound-family",
	])
	// The forward pill is a real link to the roll's page; the back one waits at the row's start.
	assert.match(
		guest,
		/<a href="\/movies\/moods\/dark\/comedy" class="roll-pill roll-pill-amber roll-step roll-step-more"[^>]*>More<span class="sr-only"> Dark comedies<\/span>/,
	)
	assert.match(
		guest,
		/<button type="button" class="roll-pill roll-step roll-step-back"[^>]*disabled=""/,
	)
	// The first row's posters are asked for with the page at low priority (the room's painting is the LCP); the rest
	// wait.
	const posters = imgs(guest).filter((tag) => /\/roll1\d{3}\.jpg/.test(tag))
	assert.equal(posters.length, 18)
	assert.ok(
		posters
			.slice(0, 7)
			.every((tag) => /fetchpriority="low"/.test(tag) && !/loading="lazy"/.test(tag)),
	)
	assert.ok(posters.slice(7).every((tag) => /loading="lazy"/.test(tag)))
	// One roll so far: no trail yet.
	assert.doesNotMatch(guest, /Rolled so far/)
})

test("phone poster sources omit desktop sizes while the fallback image keeps them", () => {
	const pairs = [
		...guest.matchAll(
			/<source media="\(max-width: 479px\)" sizes="([^"]*)"[^>]*\/><img[^>]* sizes="([^"]*)"/g,
		),
	]
	assert.ok(pairs.length > 0)
	for (const [, phone, fallback] of pairs) {
		assert.match(fallback, /min-width: 1280px/)
		assert.doesNotMatch(phone, /min-width: 1280px/)
		assert.match(phone, /min-resolution:/)
		assert.ok(fallback.endsWith(phone))
	}
})

test("a guest's taste: the band and the recommendations wait empty, hidden without scripts", () => {
	assert.match(guest, /Tap a poster you loved and your taste takes shape here\./)
	assert.match(guest, /Recommended <span>for you<\/span>/)
	assert.match(guest, /<noscript><style>\.taste\{display:none\}<\/style><\/noscript>/)
	assert.match(guest, /data-start-dock-door=""/)
	// How GoodWatch works follows the stage for a guest.
	assert.match(guest, /<h2 id="start-how-heading"[^>]*>How GoodWatch works<\/h2>/)
})

test("without a roll yet the page is not empty: popular titles stand in and the dice waits", () => {
	assert.match(warming, />One moment<\/p>/)
	assert.match(
		warming,
		/<button type="button" class="roll-dice" data-start-dice="" aria-busy="true" data-busy="">/,
	)
	assert.equal((warming.match(/<li class="roll-rail-card"/g) ?? []).length, 16)
	assert.match(warming, /aria-label="Popular right now"/)
	assert.ok(links(warming).includes("/movie/900-popular-1"))
	// No tag buttons while there is no roll.
	assert.doesNotMatch(warming, /class="roll-tag /)
})

test("a member's tabs: Something new is open, then the lists, the ones with titles first", () => {
	const order = (name: Member) => tabs(members[name]).map((tab) => tab.label)
	assert.deepEqual(order("full"), [
		"Something new",
		"Your shows",
		"Want to See",
		"For you",
		"Popular now",
	])
	assert.deepEqual(order("noShows"), [
		"Something new",
		"Want to See",
		"For you",
		"Popular now",
		"Your shows",
	])
	assert.deepEqual(order("noWishlist"), [
		"Something new",
		"Your shows",
		"For you",
		"Popular now",
		"Want to See",
	])
	assert.deepEqual(order("new"), [
		"Something new",
		"Popular now",
		"Your shows",
		"Want to See",
		"For you",
	])
	for (const html of [...Object.values(members), rendered.later])
		assert.deepEqual(
			tabs(html)
				.filter((tab) => tab.on)
				.map((tab) => tab.label),
			["Something new"],
		)
	// Lists still on their way keep their tabs and their place.
	assert.deepEqual(
		tabs(rendered.later).map((tab) => tab.label),
		order("full"),
	)
})

test("a member's page opens on a roll of their own taste, as two rows of the site's cards with the way to its page", () => {
	const html = members.full
	assert.match(html, />From your taste<\/p>/)
	assert.match(html, /role="group" aria-label="From your taste: Cozy \+ Found Family \+ Japan"/)
	// Three tags: nothing to add.
	assert.doesNotMatch(html, /Add a third tag/)
	assert.match(
		html,
		/<ul class="roll-grid" aria-label="Warm, hopeful stories" data-start-base="" data-start-roll="">/,
	)
	assert.equal((html.match(/<li style="--i:\d+">/g) ?? []).length, 16)
	assert.ok(links(html).includes("/movie/2000-roll-title-2000"))
	assert.match(html, /<a [^>]*href="\/shows\/moods\/cozy\?with=trope%3Afound-family"[^>]*>Show all/)
	// A roll from the deal says "How about".
	assert.match(rendered.plain, />How about<\/p>/)
})

test("a member's page has no taste quiz, no dock, no intro button, and no How it works", () => {
	for (const html of [...Object.values(members), rendered.later]) {
		assert.doesNotMatch(html, /roll-love-tap/)
		assert.doesNotMatch(html, /class="taste/)
		assert.doesNotMatch(html, /data-start-dock-door/)
		assert.doesNotMatch(html, /class="roll-intro"/)
		assert.doesNotMatch(html, /start-how-heading/)
	}
})

test("only a member with nothing on any list gets the first steps, under the stage", () => {
	assert.match(members.new, /<section class="roll-wrap roll-first" aria-label="First steps">/)
	assert.match(members.new, /Rate a few titles you&#x27;ve seen/)
	assert.match(members.new, /0<!-- --> of <!-- -->10<!-- --> ratings/)
	for (const name of ["full", "few", "noShows", "noWishlist"] as const)
		assert.doesNotMatch(members[name], /roll-first/, name)
	// While For you is still on its way nobody is told they have nothing yet.
	assert.doesNotMatch(rendered.later, /roll-first/)
})

test("only members reserve space for activity before Where to start, without embedding any activity", () => {
	for (const html of [guest, warming])
		assert.doesNotMatch(html, /data-start-activity|Community this week/)
	for (const html of [...Object.values(members), rendered.later, rendered.plain]) {
		assert.match(
			html,
			/class="roll-after">[\s\S]*data-start-activity="" aria-hidden="true" class="h-80"><\/div>[\s\S]*Try YepWatch[\s\S]*Where to start/,
		)
		assert.doesNotMatch(html, /Community this week/)
	}
})

test("Community this week links to Community, the profile and the title, and disappears when empty", () => {
	assert.equal(rendered.emptyActivity, "")
	assert.match(rendered.activity, /Community this week/)
	assert.match(rendered.activity, /aria-label="See all community activity"/)
	assert.match(rendered.activity, />See all<\/a>/)
	assert.deepEqual(
		[...new Set(links(rendered.activity))],
		["/community/activity", "/u/ana", "/movie/1-dune"],
	)
	assert.match(rendered.activity, /Scored 8/)
})

test("Try YepWatch opens the website directly in a new tab, beside member activity or on the guest stage", () => {
	for (const [name, html] of everyPage) {
		const direct = "https://yepwatch.com/"
		assert.deepEqual(
			links(html).filter((href) => href.includes("yepwatch")),
			[direct],
			name,
		)
		assert.match(
			html,
			/<a [^>]*href="https:\/\/yepwatch\.com\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
			name,
		)
		assert.equal(links(stage(html)).includes(direct), name === "guest" || name === "warming", name)
	}
})
