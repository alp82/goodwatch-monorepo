// How it works on the start page (HowItWorksCorner.tsx): what a crawler reads in the server's HTML, that the intro's
// code stays off the page's first load, and Try it's hand-off (the support file asserts it in happy-dom).
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"
import { staticImportGraph } from "../../../utils/static-imports.test-support.ts"

const { html } = JSON.parse(
	execFileSync(
		"node_modules/.bin/vite-node",
		[
			"--config",
			"app/ui/imports/source-import-test-vite.config.ts",
			"app/ui/start/how/how-render.test-support.tsx",
		],
		{ encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30000 },
	)
		.split("__HOW_RENDER__")
		.at(-1) ?? "",
) as { html: string }

test("an H2 section with a real link to /how-it-works and no H1", () => {
	assert.doesNotMatch(html, /<h1\b/)
	assert.match(html, /<section aria-labelledby="start-how-heading"[^>]*>/)
	assert.match(html, /<h2 id="start-how-heading"[^>]*>How GoodWatch works<\/h2>/)
	assert.match(html, /<a [^>]*href="\/how-it-works"[^>]*>Read how it works/)
	for (const title of [
		"One score from all the big sites",
		"Search by mood or anything",
		"Picks for your taste",
	])
		assert.ok(html.includes(title), title)
})

test("the TV corner is one button named Watch the intro; its picture isn't in the server's HTML", () => {
	const buttons = html.match(/<button\b[^>]*>/g) ?? []
	assert.equal(buttons.length, 1)
	assert.match(buttons[0], /type="button"/)
	assert.match(html, /<button[^>]*>[\s\S]*Watch the intro<\/span><\/span><\/button>/)
	// A lazy picture this near the first view is fetched with the room: it joins once the page has started.
	assert.equal((html.match(/<img\b[^>]*>/g) ?? []).length, 0)
	assert.doesNotMatch(html, /tv-corner/)
})

test("without scripts, the intro's chapters are links instead (a noscript, so the corner never moves)", () => {
	const reading = html.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1] ?? ""
	assert.match(reading, /Inside the GoodWatch intro/)
	for (const chapter of ["score", "streaming", "ai", "tracking"])
		assert.ok(reading.includes(`href="/how-it-works#${chapter}"`), chapter)
})

test("the film's code and intro.css load only on press", () => {
	const { modules, imports } = staticImportGraph("app/routes/_index.tsx")
	assert.ok(modules.has("app/ui/start/how/HowItWorksCorner.tsx"))
	assert.ok(!modules.has("app/ui/start/how/IntroTheater.tsx"))
	// Nothing of the TV home loads with the page (its start titles' type is only a type).
	for (const path of modules)
		assert.doesNotMatch(path, /ui\/living-room\/(?!living-room-data\.ts$)/, path)
	assert.ok(!imports.some(({ spec }) => spec.includes("intro.css")))
})
