// Run only in the isolated browser container. All external traffic and writes are blocked.
import { createRequire } from "node:module"
import { readFile, writeFile } from "node:fs/promises"
const require = createRequire("/usr/local/lib/node_modules/lighthouse/")
const puppeteer = require("puppeteer-core")
const config = JSON.parse(await readFile(process.argv[2], "utf8"))
const browser = await puppeteer.launch({
	executablePath: "/usr/bin/chromium",
	headless: true,
	acceptInsecureCerts: true,
	args: [
		"--no-sandbox",
		"--disable-dev-shm-usage",
		"--disable-background-networking",
		"--ignore-certificate-errors",
		`--host-resolver-rules=MAP goodwatch.app ${config.resolveAddress}`,
	],
})
const results = []
let page
try {
	page = await browser.newPage()
	await page.setViewport({ width: 1650, height: 962, deviceScaleFactor: 1 })
	await page.setRequestInterception(true)
	page.on("request", (request) => {
		const url = new URL(request.url())
		if (url.origin !== config.origin || !["GET", "HEAD"].includes(request.method()))
			return request.abort()
		return request.continue()
	})
	for (const [index, path] of config.paths.entries()) {
		const start = Date.now()
		const response = await page.goto(config.origin + path, {
			waitUntil: "domcontentloaded",
			timeout: 30000,
		})
		await new Promise((resolve) => setTimeout(resolve, 1000))
		await page.screenshot({
			path: `/screenshots/application-replay-${config.phase}-${index}.png`,
			fullPage: false,
		})
		results.push({
			path,
			status: response.status(),
			elapsed_ms: Date.now() - start,
			title: await page.title(),
			url: new URL(page.url()).pathname + new URL(page.url()).search,
		})
	}
	await writeFile(
		`/screenshots/application-replay-${config.phase}-navigation.json`,
		JSON.stringify(results, null, 2),
	)
	console.log(
		JSON.stringify({
			phase: config.phase,
			navigations: results.length,
			statuses: results.map((row) => row.status),
			elapsed_ms: results.map((row) => row.elapsed_ms),
		}),
	)
} catch (error) {
	if (page)
		await page.screenshot({
			path: `/screenshots/application-replay-${config.phase}-failure.png`,
			fullPage: false,
		})
	throw error
} finally {
	await browser.close()
}
