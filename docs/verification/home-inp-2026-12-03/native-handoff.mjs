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
const results = []
try {
	for (const submit of [false, true]) {
		const context = await browser.createBrowserContext()
		const page = await context.newPage()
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
		await page.goto(process.env.ORIGIN, { waitUntil: "domcontentloaded" })
		await page.waitForSelector("#start-search-input")
		const snap = async (label) => {
			const s = await cdp.send("Page.captureScreenshot", {
				format: "png",
				clip: { x: 0, y: 0, width: 390, height: 844, scale: 5 },
				captureBeyondViewport: false,
			})
			await writeFile(`/out/handoff-${submit}-${label}.png`, Buffer.from(s.data, "base64"))
		}
		await snap("before")
		await page.tap("#start-search-input")
		await page.keyboard.type("funny sci-fi", { delay: 30 })
		await snap("typed")
		assert.equal(await page.$eval("#start-search-input", (e) => e.value), "funny sci-fi")
		assert.equal(await page.evaluate(() => !!window.__gwNativeStartSearch), true)
		if (submit) {
			await page.keyboard.press("Enter")
			await snap("submitted")
			assert.equal(new URL(page.url()).search, "")
		}
		release = true
		for (const r of held) await r.continue()
		await page.waitForFunction(
			() =>
				!window.__gwNativeStartSearch &&
				new URLSearchParams(location.search).get("q") === "funny sci-fi",
			{ timeout: 30000 },
		)
		assert.equal(await page.$eval("#start-search-input", (e) => e.value), "funny sci-fi")
		if (submit)
			assert.equal(await page.$eval(".start-stage", (e) => e.hasAttribute("data-open")), true)
		assert.deepEqual(errors, [])
		await snap("hydrated")
		results.push({ submit, pass: true })
		await context.close()
	}
} finally {
	await browser.close()
	await writeFile("/out/native-handoff.json", JSON.stringify(results, null, 2))
}
