// Run inside the pinned Lighthouse image, with ORIGIN and VARIANT set and /out writable.
// Compare real emitted CSS with native keyboard input, including a sibling card that must stay at rest.
import { createRequire } from "node:module"
import { writeFile } from "node:fs/promises"
import assert from "node:assert/strict"
const require = createRequire("/usr/local/lib/node_modules/lighthouse/")
const puppeteer = require("puppeteer-core")
const browser = await puppeteer.launch({
	executablePath: "/usr/bin/chromium",
	headless: true,
	args: ["--no-sandbox", "--ignore-certificate-errors"],
})
try {
	const page = await browser.newPage()
	await page.setViewport({ width: 1650, height: 962 })
	await page.setRequestInterception(true)
	page.on("request", (r) => {
		const u = new URL(r.url())
		if (
			r.method() !== "GET" ||
			r.resourceType() === "script" ||
			!["127.0.0.1", "image.tmdb.org", "artworks.thetvdb.com"].includes(u.hostname)
		)
			void r.abort()
		else void r.continue()
	})
	await page.goto(process.env.ORIGIN)
	const css = await page.evaluate(() =>
		[...document.querySelectorAll("link[rel=stylesheet]")]
			.map((e) => e.href)
			.find((h) => h.includes("/tailwind-")),
	)
	const stylesheet = await page.evaluate(
		(href) => fetch(href).then((response) => response.text()),
		css,
	)
	await page.goto("about:blank")
	const variant = process.env.VARIANT
	const prefix = variant === "baseline" ? "group-has-[a:focus-visible]/card:" : "card-focus:"
	const fan = `${prefix}[transform:translate(var(--fx),var(--fy))_rotate(var(--fr))]`
	const poster = `${prefix}-translate-y-1`
	await page.setContent(
		`<style>${stylesheet}</style><main style="padding:80px;color:white;background:#101828;height:962px"><input aria-label="Unrelated search"><div class="group/card" style="padding:80px"><a href="#one">First card</a><span id="fan" class="${fan}" style="display:block;--fx:9px;--fy:-14px;--fr:9deg">Fan</span><span id="poster" class="${poster}" style="display:block">Poster</span></div><div class="group/card" style="padding:80px"><a href="#two">Second card</a><span id="other" class="${fan}" style="display:block;--fx:9px;--fy:-14px;--fr:9deg">Other fan</span></div></main>`,
	)
	assert.ok(stylesheet.includes("box-sizing:border-box"))
	const states = []
	for (const name of ["rest", "unrelated-focus", "first-card-focus", "second-card-focus"]) {
		if (name !== "rest") await page.keyboard.press("Tab")
		const state = await page.evaluate(() =>
			Object.fromEntries(
				["fan", "poster", "other"].map((id) => {
					const s = getComputedStyle(document.getElementById(id))
					return [id, { transform: s.transform, translate: s.translate }]
				}),
			),
		)
		states.push({ name, state })
		await page.screenshot({ path: `/out/${variant}-card-${name}.png` })
	}
	assert.deepEqual(states[0].state, states[1].state)
	assert.notEqual(states[2].state.fan.transform, "none")
	assert.notEqual(states[2].state.poster.translate, "none")
	assert.equal(states[2].state.other.transform, "none")
	assert.equal(states[3].state.fan.transform, "none")
	assert.notEqual(states[3].state.other.transform, "none")
	await writeFile(`/out/${variant}-card-focus.json`, JSON.stringify(states, null, 2))
} finally {
	await browser.close()
}
