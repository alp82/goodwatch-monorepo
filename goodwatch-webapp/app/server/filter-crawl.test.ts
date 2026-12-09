import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { once } from "node:events"
import { putGateFirst } from "./browser-gate.server.ts"

const robots = readFileSync(new URL("../../public/robots.txt", import.meta.url), "utf8")
// Google wildcard matching for this repo's route patterns. '*' is wildcard; '?' is literal.
const disallows = robots
	.split("User-agent: Applebot-Extended")[0]
	.split("\n")
	.filter((l) => l.startsWith("Disallow: "))
	.map(
		(l) =>
			new RegExp(
				"^" +
					l
						.slice(10)
						.split("*")
						.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
						.join(".*"),
			),
	)
test("robots excludes query permutations and preserves clean routes, files and unrelated routes", () => {
	for (const path of [
		"/movies?with=genre:drama",
		"/shows/top?year=2020",
		"/all/moods/cozy?_data=x&tone=3",
		"/person/example?genre=Drama",
	])
		assert.ok(
			disallows.some((r) => r.test(path)),
			path,
		)
	for (const path of [
		"/",
		"/movies",
		"/movies/moods/cozy",
		"/shows/top",
		"/all",
		"/movie/example",
		"/show/example",
		"/person/example",
		"/robots.txt",
		"/sitemap.xml",
		"/sitemaps/sitemap.xml",
		"/assets/main.js",
		"/movies-other?with=genre:drama",
	])
		assert.ok(!disallows.some((r) => r.test(path)), path)
})
test("successful filtered documents and loaders get noindex follow; canonical pages and sitemap do not", async () => {
	const server = createServer((_, response) => response.end("fixture SSR title links"))
	putGateFirst(
		server,
		() => false,
		async () => null,
		async () => null,
	)
	server.listen(0, "localhost")
	await once(server, "listening")
	const origin = `http://localhost:${(server.address() as { port: number }).port}`
	try {
		for (const path of [
			"/movies/top?year=2020",
			"/movies/top?_data=x&year=2020",
			"/movies/moods/scary?page=2&sort=top",
			"/movies/moods/funny?at=10&sort=top&_data=routes%2F%24type.%24",
			"/person/example?genre=Drama",
		]) {
			const response = await fetch(origin + path, { headers: { cookie: "gw_browser=1" } })
			assert.equal(response.status, 200)
			assert.equal(response.headers.get("x-robots-tag"), "noindex, follow")
			await response.text()
		}
		for (const path of [
			"/",
			"/movies",
			"/shows/top",
			"/person/example",
			"/movie/example",
			"/show/example",
			"/robots.txt",
			"/sitemaps/sitemap.xml",
			"/movies/top?_data=x",
			"/movies/moods/scary?page=2",
			"/shows/genres/drama?page=3&_data=routes",
		]) {
			const response = await fetch(origin + path)
			assert.equal(response.status, 200)
			assert.equal(response.headers.get("x-robots-tag"), null)
			await response.text()
		}
	} finally {
		server.close()
		server.closeAllConnections()
	}
})
