import { createRequire } from "node:module"
import assert from "node:assert/strict"
import { writeFile } from "node:fs/promises"
const require = createRequire("/usr/local/lib/node_modules/lighthouse/")
const puppeteer = require("puppeteer-core")
const browser = await puppeteer.launch({
	executablePath: "/usr/bin/chromium",
	headless: true,
	args: ["--no-sandbox", "--ignore-certificate-errors", "--window-size=1650,962"],
})
try {
	const page = await browser.newPage()
	await page.emulate({
		viewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
		userAgent:
			"Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
	})
	const cdp = await page.createCDPSession()
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 })
	await page.setRequestInterception(true)
	let release = false
	const held = []
	page.on("request", (r) => {
		const u = new URL(r.url())
		if (
			r.method() !== "GET" ||
			!["127.0.0.1", "image.tmdb.org", "artworks.thetvdb.com"].includes(u.hostname) ||
			/\/api\/(og-image-warm|poster-impressions|update-)/.test(u.pathname)
		)
			return r.abort()
		if (r.resourceType() === "script" && !release) held.push(r)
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
	const snap = async (label) => {
		const s = await cdp.send("Page.captureScreenshot", {
			format: "png",
			clip: { x: 0, y: 0, width: 390, height: 844, scale: 5 },
			captureBeyondViewport: false,
		})
		await writeFile(`/out/menu-handoff-${label}.png`, Buffer.from(s.data, "base64"))
	}
	await page.goto(process.env.ORIGIN, { waitUntil: "domcontentloaded" })
	await page.waitForSelector("[data-mobile-dock] [data-account-key]")
	await snap("before")
	const tap = async (selector) => {
		const e = await page.$(selector)
		const b = await e.boundingBox()
		await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
	}
	await tap("[data-mobile-dock] [data-account-key]")
	assert.equal(
		await page.$eval("[data-mobile-dock] [data-account-key]", (e) =>
			e.hasAttribute("data-replay-pending"),
		),
		true,
	)
	await snap("pending")
	release = true
	for (const r of held) await r.continue()
	await page.waitForSelector("#account-menu", { timeout: 30000 })
	await new Promise((r) => setTimeout(r, 500))
	assert.equal(
		await page.$eval("[data-mobile-dock] [data-account-key]", (e) =>
			e.getAttribute("aria-expanded"),
		),
		"true",
	)
	assert.equal(
		await page.$eval("[data-mobile-dock] [data-account-key]", (e) =>
			e.hasAttribute("data-replay-pending"),
		),
		false,
	)
	await snap("open")
	await page.keyboard.press("Escape")
	await new Promise((r) => setTimeout(r, 1000))
	assert.equal(await page.$("#account-menu"), null)
	await snap("closed")
	await page.evaluate(() => {
		const key = document.querySelector("[data-mobile-dock] [data-account-key]")
		key.click()
		key.click()
	})
	await new Promise((r) => setTimeout(r, 500))
	assert.equal(await page.$("#account-menu"), null, "Two rapid toggles must leave the menu closed")
	await snap("rapid-toggle-closed")
	assert.deepEqual(errors, [])
	await writeFile("/out/menu-handoff.json", JSON.stringify({ pass: true, errors }, null, 2))
} finally {
	await browser.close()
}
