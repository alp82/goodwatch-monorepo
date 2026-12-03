import { createRequire } from "node:module"
import { writeFile, mkdir } from "node:fs/promises"
const require = createRequire("/usr/local/lib/node_modules/lighthouse/")
const puppeteer = require("puppeteer-core")
const origin = process.env.ORIGIN,
	variant = process.env.VARIANT
const out = "/out"
await mkdir(out, { recursive: true })
const browser = await puppeteer.launch({
	executablePath: "/usr/bin/chromium",
	headless: true,
	args: ["--no-sandbox", "--ignore-certificate-errors", "--disable-dev-shm-usage"],
})
let results = []
try {
	for (let run = 1; run <= 4; run++)
		for (const stage of ["startup", "settled"]) {
			const ctx = await browser.createBrowserContext()
			const page = await ctx.newPage()
			await page.emulate({
				viewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
				userAgent:
					"Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
			})
			const cdp = await page.createCDPSession()
			await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.CPU || 6) })
			await page.setCacheEnabled(false)
			await page.setRequestInterception(true)
			page.on("request", (r) => {
				let u = new URL(r.url())
				if (
					r.method() !== "GET" ||
					!["127.0.0.1", "image.tmdb.org", "artworks.thetvdb.com"].includes(u.hostname) ||
					/\/api\/(og-image-warm|poster-impressions|update-)/.test(u.pathname)
				)
					r.abort()
				else r.continue()
			})
			await page.evaluateOnNewDocument(() => {
				window.ev = []
				new PerformanceObserver((l) =>
					window.ev.push(
						...l
							.getEntries()
							.filter((e) => e.interactionId)
							.map((e) => ({
								name: e.name,
								start: e.startTime,
								duration: e.duration,
								input: e.processingStart - e.startTime,
								processing: e.processingEnd - e.processingStart,
								presentation: Math.max(0, e.startTime + e.duration - e.processingEnd),
							})),
					),
				).observe({ type: "event", durationThreshold: 16, buffered: true })
			})
			await page.goto(origin, { waitUntil: "domcontentloaded" })
			if (stage === "settled") await new Promise((r) => setTimeout(r, 5000))
			const snap = async (label) => {
				if (run !== 4) return
				const s = await cdp.send("Page.captureScreenshot", {
					format: "png",
					clip: { x: 0, y: 0, width: 390, height: 844, scale: 5 },
					captureBeyondViewport: false,
				})
				await writeFile(`${out}/${variant}-${stage}-${label}.png`, Buffer.from(s.data, "base64"))
			}
			// Keep the first startup tap free of screenshot work.
			const tap = async (sel) => {
				let el = await page.waitForSelector(sel, { visible: true })
				await el.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }))
				let b = await el.boundingBox()
				await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
			}
			const action = async (name, sel) => {
				const start = await page.evaluate(() => performance.now())
				await tap(sel)
				await new Promise((r) => setTimeout(r, 600))
				const row = await page.evaluate(
					(start) => ({
						events: window.ev.filter((e) => e.start >= start),
						hydrated: !!Object.keys(document.querySelector("#start-search-input")).find((k) =>
							k.startsWith("__reactProps"),
						),
						dialogs: [...document.querySelectorAll("[role=dialog]")].map((e) =>
							e.getAttribute("aria-label"),
						),
						focus: document.activeElement?.id,
					}),
					start,
				)
				results.push({ variant, stage, run, name, ...row })
				console.log(variant, stage, run, name, Math.max(0, ...row.events.map((e) => e.duration)))
				await snap(name)
			}
			await action("first-search-focus", "#start-search-input")
			await page.waitForFunction(() =>
				Object.keys(document.querySelector("#start-search-input")).some((k) =>
					k.startsWith("__reactProps"),
				),
			)
			await new Promise((r) => setTimeout(r, 1500))
			await snap("hydrated")
			await action("menu-open", "[data-mobile-dock] [data-account-key]")
			await action("menu-close", '#account-menu [aria-label="Close"]')
			if (
				await page.evaluate(() => {
					const b = document
						.querySelector("[data-mobile-dock] [data-area-key=watch]")
						?.getBoundingClientRect()
					return b && b.width > 0 && b.height > 0
				})
			) {
				await action("watch-open", "[data-mobile-dock] [data-area-key=watch]")
				await page.keyboard.press("Escape")
				await snap("watch-closed")
			}
			await page.evaluate(() => {
				const el = [...document.querySelectorAll("[data-shelf-cover]")].find((e) => {
					let b = e.getBoundingClientRect()
					return (
						b.width > 0 &&
						b.height > 0 &&
						b.left >= 0 &&
						b.right <= innerWidth &&
						b.top >= 0 &&
						b.bottom < innerHeight
					)
				})
				el?.setAttribute("data-perf-shelf", "")
			})
			if (await page.$("[data-perf-shelf]")) {
				await action("shelf-preview", "[data-perf-shelf]")
				await action("shelf-dismiss", "#start-search-input")
			}
			await action("intro-open", ".start-how-room")
			await page.waitForSelector('[aria-label="Close the intro"]', {
				visible: true,
				timeout: 30000,
			})
			await new Promise((r) => setTimeout(r, 1500))
			await snap("intro-playing")
			await action("intro-close", '[aria-label="Close the intro"]')
			if (await page.$(".sb-tabs button")) await action("browse-tab", ".sb-tabs button:last-child")
			const controls = await page.evaluate(() =>
				[...document.querySelectorAll("button,a")]
					.filter((e) => {
						let r = e.getBoundingClientRect()
						return r.width && r.height
					})
					.map((e) => ({
						text: (e.textContent || "").trim().slice(0, 40),
						label: e.getAttribute("aria-label"),
						cls: typeof e.className === "string" ? e.className : "",
					})),
			)
			await writeFile(
				`${out}/${variant}-${stage}-${run}-controls.json`,
				JSON.stringify(controls, null, 2),
			)
			await ctx.close()
		}
} finally {
	await browser.close()
	await writeFile(`${out}/${variant}-extra.json`, JSON.stringify(results, null, 2))
}
