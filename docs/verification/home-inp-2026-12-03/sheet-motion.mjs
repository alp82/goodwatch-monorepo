import { createRequire } from "node:module"
import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
const require = createRequire("/usr/local/lib/node_modules/lighthouse/")
const puppeteer = require("puppeteer-core")
const browser = await puppeteer.launch({
	executablePath: "/usr/bin/chromium",
	headless: true,
	args: ["--no-sandbox", "--ignore-certificate-errors"],
})
try {
	const page = await browser.newPage()
	await page.emulate({
		viewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
		userAgent:
			"Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
	})
	await page.setRequestInterception(true)
	page.on("request", (r) => {
		const u = new URL(r.url())
		if (
			r.method() !== "GET" ||
			!["127.0.0.1", "image.tmdb.org", "artworks.thetvdb.com"].includes(u.hostname) ||
			/\/api\/(og-image-warm|poster-impressions|update-)/.test(u.pathname)
		)
			r.abort()
		else r.continue()
	})
	const errors = []
	page.on("console", (m) => {
		if (
			m.type() === "error" &&
			/hydration|Minified React error|TypeError|ReferenceError/.test(m.text())
		)
			errors.push(m.text())
	})
	page.on("pageerror", (e) => errors.push(e.message))
	const cdp = await page.createCDPSession()
	const snap = async (label) => {
		const s = await cdp.send("Page.captureScreenshot", {
			format: "png",
			clip: { x: 0, y: 0, width: 390, height: 844, scale: 5 },
			captureBeyondViewport: false,
		})
		await writeFile(`/out/sheet-${process.env.VARIANT}-${label}.png`, Buffer.from(s.data, "base64"))
	}
	await page.goto(process.env.ORIGIN, { waitUntil: "domcontentloaded" })
	await page.waitForFunction(() =>
		Object.keys(document.querySelector("#start-search-input")).some((k) =>
			k.startsWith("__reactProps"),
		),
	)
	await new Promise((r) => setTimeout(r, 1500))
	await snap("before")
	const tap = async (selector) => {
		const e = await page.waitForSelector(selector, { visible: true })
		const b = await e.boundingBox()
		await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
	}
	await tap("[data-mobile-dock] [data-area-key=watch]")
	await page.waitForSelector("[role=dialog][aria-modal=true]", { visible: true })
	const frames = await page.evaluate(
		() =>
			new Promise((resolve) => {
				const rows = []
				const next = () => {
					const p = document.querySelector("[role=dialog][aria-modal=true]")
					rows.push({
						height: p.offsetHeight,
						y: p.getBoundingClientRect().top,
						transform: getComputedStyle(p).transform,
					})
					if (rows.length < 75) requestAnimationFrame(next)
					else resolve(rows)
				}
				requestAnimationFrame(next)
			}),
	)
	await snap("open")
	const dialog = await page.$("[role=dialog][aria-modal=true]")
	const box = await dialog.boundingBox()
	assert.ok(
		await page.evaluate(() =>
			document.querySelector("[role=dialog][aria-modal=true]").contains(document.activeElement),
		),
	)
	await page.keyboard.press("Escape")
	await new Promise((r) => setTimeout(r, 700))
	await snap("closed")
	assert.equal(
		await page.$eval("[role=dialog][aria-modal=true]", (e) => e.getAttribute("aria-hidden")),
		"true",
	)
	assert.equal(
		await page.evaluate(() => document.activeElement?.getAttribute("data-area-key")),
		"watch",
	)
	assert.deepEqual(errors, [])
	if (process.env.VARIANT !== "baseline")
		assert.ok(
			new Set(frames.map((f) => f.height)).size <= 4,
			"The fitted sheet must not animate its layout height",
		)
	await writeFile(
		`/out/sheet-${process.env.VARIANT}.json`,
		JSON.stringify({ box, frames, errors }, null, 2),
	)
} finally {
	await browser.close()
}
