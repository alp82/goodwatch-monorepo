import { createRequire } from "node:module"
import { mkdir, writeFile } from "node:fs/promises"
const require = createRequire("/usr/local/lib/node_modules/lighthouse/")
const puppeteer = require("puppeteer-core")
const cpu = Number(process.env.CPU || 6),
	runs = Number(process.env.RUNS || 3),
	variant = process.env.VARIANT
const cases = {
	header: '[data-site-header] button[aria-label="Search titles, people, moods"]',
	search: "#start-search-input",
	menu: "[data-mobile-dock] [data-account-key]",
	mood: ".start-moods button[aria-expanded]",
	intro: ".start-how-room",
	browse: ".sb-tabs button:last-child",
}
const selected = (process.env.CONTROLS || "search,menu,mood,intro,browse").split(",")
const browser = await puppeteer.launch({
	executablePath: "/usr/bin/chromium",
	headless: true,
	args: ["--no-sandbox", "--ignore-certificate-errors", "--window-size=1650,962"],
})
const results = []
try {
	for (let run = 1; run <= runs; run++)
		for (const control of selected) {
			const context = await browser.createBrowserContext()
			const page = await context.newPage()
			await page.emulate({
				viewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
				userAgent:
					"Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
			})
			const errors = []
			page.on("pageerror", (e) => errors.push(e.message))
			page.on("console", (m) => {
				if (
					m.type() === "error" &&
					/hydration|Minified React error|TypeError|ReferenceError/.test(m.text())
				)
					errors.push(m.text())
			})
			const cdp = await page.createCDPSession()
			await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu })
			await page.setCacheEnabled(false)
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
			await page.evaluateOnNewDocument(() => {
				window.measure = { events: [], trusted: [], readyAt: 0 }
				new PerformanceObserver((l) =>
					window.measure.events.push(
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
				window.addEventListener(
					"pointerdown",
					(e) => {
						if (e.isTrusted)
							window.measure.trusted.push({ time: e.timeStamp, target: e.target.tagName })
					},
					true,
				)
			})
			await page.goto(process.env.ORIGIN, { waitUntil: "domcontentloaded" })
			await page.evaluate((control) => {
				const ready = () => {
					switch (control) {
						case "header":
							return !!document.querySelector('[role=dialog][aria-label="Search or go to"]')
						case "search":
							return document.activeElement?.id === "start-search-input"
						case "menu":
							return !!document.querySelector("#account-menu")
						case "mood":
							return !!document.querySelector("[role=dialog][aria-label=Picks] [data-choice]")
						case "intro":
							return !!document.querySelector('[aria-label="The GoodWatch intro"]')
						case "browse":
							return !!document.querySelector(".sb-tabs button:last-child[aria-selected=true]")
					}
				}
				const check = () => {
					if (!window.measure.readyAt && ready()) window.measure.readyAt = performance.now()
				}
				new MutationObserver(check).observe(document.documentElement, {
					subtree: true,
					childList: true,
					attributes: true,
					attributeFilter: ["aria-selected", "aria-expanded"],
				})
				window.addEventListener("focusin", check, true)
			}, control)
			let success = false,
				error
			try {
				const el = await page.waitForSelector(cases[control], { visible: true })
				if (control === "header") {
					await page.waitForFunction((selector) => {
						const e = document.querySelector(selector), b = e?.getBoundingClientRect()
						return b && b.y >= 0 && b.bottom <= innerHeight && Number(getComputedStyle(e.closest("[data-site-header]")).opacity) > 0.9 && e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
					}, { timeout: 20000, polling: 25 }, cases[control])
				}
				let b = await el.boundingBox()
				if (control !== "header" && (b.y < 64 || b.y + b.height > 768)) {
					await el.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }))
					b = await el.boundingBox()
				}
				await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
				await page.waitForFunction(() => window.measure.readyAt > 0, {
					timeout: 20000,
					polling: 25,
				})
				await new Promise((r) => setTimeout(r, 500))
				success = true
			} catch (e) {
				error = e.message
			}
			const data = await page.evaluate(() => window.measure)
			const row = {
				variant,
				control,
				run,
				cpu,
				success,
				error,
				errors,
				...data,
				contentReadyMs: data.readyAt - (data.trusted[0]?.time || 0),
				maxEventMs: Math.max(0, ...data.events.map((e) => e.duration)),
			}
			results.push(row)
			console.log(
				JSON.stringify({
					variant,
					control,
					run,
					success,
					maxEventMs: row.maxEventMs,
					contentReadyMs: row.contentReadyMs,
					errors,
				}),
			)
			const shot = await cdp.send("Page.captureScreenshot", {
				format: "png",
				clip: { x: 0, y: 0, width: 390, height: 844, scale: 5 },
				captureBeyondViewport: false,
			})
			await writeFile(`/out/${variant}-${control}-${run}.png`, Buffer.from(shot.data, "base64"))
			await context.close()
		}
} finally {
	await browser.close()
	await writeFile(`/out/${variant}-startup.json`, JSON.stringify(results, null, 2))
}
if (results.some((r) => !r.success || r.errors.length || r.maxEventMs > 200)) process.exitCode = 1
