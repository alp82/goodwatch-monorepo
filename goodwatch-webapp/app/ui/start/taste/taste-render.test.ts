// The taste section and the dock in the server's HTML (TasteSection.tsx, TasteDock.tsx): what a guest's page holds
// before any script runs, and the markup the loved states stand on.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"

const rendered = JSON.parse(
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/start/taste/taste-render.test-support.tsx",
		],
		// The router's server render warnings go to stderr; a failure still throws with them.
		{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
	)
		.split("__TASTE_RENDER__")
		.pop() ?? "",
) as { empty: string; one: string; three: string; failed: string }

const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0

test("nothing loved: the band asks for a tap, and every place waits empty", () => {
	const html = rendered.empty
	assert.match(
		html,
		/<section class="taste" aria-labelledby="taste-recommended" data-start-taste="empty"/,
	)
	assert.match(html, /Tap a poster you loved and your taste takes shape here\./)
	// Three dashed places in the band (and three in the dock's tray); a wide screen's seven and a phone's eight for
	// the recommendations.
	const band = html.slice(html.indexOf('class="taste-band"'), html.indexOf('class="taste-cool"'))
	assert.equal(count(band, /class="taste-loved taste-loved-ghost"/g), 3)
	assert.equal(count(html, /class="taste-loved taste-loved-ghost"/g), 6)
	assert.equal(count(html, /<li class="taste-rec"/g), 7)
	assert.equal(count(html, /<li class="taste-small-item"/g), 8)
	assert.equal(count(html, /<img\b/g), 0)
	assert.doesNotMatch(html, /sign-up/)
})

test("the section's heading is an H2, and the page's H1 is not here", () => {
	for (const html of Object.values(rendered)) {
		assert.equal(count(html, /<h1\b/g), 0)
		assert.equal(count(html, /<h2 id="taste-recommended"/g), 1)
		assert.match(html, /Recommended <span>for you<\/span>/)
	}
})

test("without scripts nothing can be loved: the section and the dock are hidden", () => {
	assert.match(rendered.empty, /<noscript><style>\.taste\{display:none\}<\/style><\/noscript>/)
	assert.match(rendered.empty, /<noscript><style>\.taste-dock\{display:none\}<\/style><\/noscript>/)
})

test("the dock is away until the page has been read, out of the keyboard's and a screen reader's way", () => {
	for (const html of Object.values(rendered)) {
		const dock = html.match(/<aside[^>]*class="taste-dock"[^>]*>/)?.[0] ?? ""
		assert.match(dock, /data-start-dock="off"/)
		assert.match(dock, /inert=""/)
		assert.match(dock, /aria-hidden="true"/)
	}
	assert.match(rendered.empty, /Tap what you loved/)
})

test("a loved title: its poster is a button that takes it back, and the taste is said in columns", () => {
	const html = rendered.one
	assert.match(html, /data-start-taste="some"/)
	assert.match(html, /aria-label="Title 1, loved\. Take it back"/)
	// Said once for a screen reader, politely; and as one button per trait.
	assert.match(
		html,
		/<p class="sr-only" aria-live="polite">You go for dark stories, mostly witty\.<\/p>/,
	)
	assert.equal(count(html, /<button type="button" class="taste-say"/g), 2)
	assert.match(html, /class="taste-pre">You go for<\/span>/)
	assert.match(html, /<b class="taste-word font-display">dark<\/b>/)
	assert.match(html, /class="taste-post">stories<\/span>/)
	assert.match(html, /class="taste-pre">mostly<\/span>/)
	// Not enough to save yet: the count, no way to sign up.
	assert.match(html, /Two more make a taste worth keeping\./)
	assert.doesNotMatch(html, /sign-up/)
})

test("recommendations are plain cards that open their title pages", () => {
	const html = rendered.one
	for (const href of ["/movie/11-title-11", "/show/12-title-12", "/movie/13-title-13"])
		assert.ok(html.includes(`href="${href}"`), href)
	assert.equal(count(html, /class="taste-pick"/g), 3)
	// The dock draws its cards only once it has risen.
	assert.equal(count(html, /class="taste-tray-pick"/g), 0)
})

test("three loved: what saves the taste leads into sign-up, in the band, at the section's foot and in the tray", () => {
	const html = rendered.three
	assert.match(html, /data-start-taste="enough"/)
	const links = html.match(/<a\b[^>]*href="\/sign-up"[^>]*>/g) ?? []
	// Band, foot, the dock's tray; the pill's small one shows once the dock is on.
	assert.equal(links.length, 3)
	for (const link of links)
		assert.match(link, /aria-label="Save your taste: create a free account"/)
	assert.match(html, /Save your taste/)
	assert.match(html, /It&#x27;s free/)
	assert.match(html, /Create account/)
})

test("recommendations that couldn't be read: the places stay and the row offers to try again", () => {
	const html = rendered.failed
	assert.equal(count(html, /Couldn’t read them\. Try again/g), 2)
	assert.equal(count(html, /<li class="taste-rec"/g), 7)
})

test("no match percentages anywhere", () => {
	for (const [state, html] of Object.entries(rendered)) {
		// What a visitor reads: the text between the tags.
		const text = html.replace(/<style>.*?<\/style>/g, "").replace(/<[^>]*>/g, " ")
		assert.equal(/\d\s?%|\bmatch\b/i.test(text), false, state)
	}
})
