// Real HTTP contracts against the owned internal fixture. Never follows an external redirect.
import assert from "node:assert/strict"
import { readFile, writeFile } from "node:fs/promises"
import { execFileSync } from "node:child_process"
import http from "node:http"
import { setTimeout as sleep } from "node:timers/promises"
const [resourceFile, memberFile, output] = process.argv.slice(2)
const config = JSON.parse(await readFile(resourceFile, "utf8")),
	members = JSON.parse(await readFile(memberFile, "utf8"))
const network = JSON.parse(
	execFileSync("docker", ["--host", config.docker_host, "network", "inspect", config.network], {
		encoding: "utf8",
	}),
)[0]
assert.ok(network.Internal && config.network.startsWith("gw-application-replay-"))
const proxy = JSON.parse(
	execFileSync("docker", ["--host", config.docker_host, "inspect", config.proxy.name], {
		encoding: "utf8",
	}),
)[0]
assert.equal(
	new URL(config.proxy.url).hostname,
	proxy.NetworkSettings.Networks[config.network].IPAddress,
)
const agent = new http.Agent({ keepAlive: true, maxSockets: 4 })
function get(path, cookie = "", base = config.proxy.url, headers = {}) {
	return new Promise((resolve, reject) => {
		const request = http.request(
			new URL(path, base),
			{
				agent,
				headers: {
					Host: "goodwatch.app",
					Accept: "text/html",
					"User-Agent": "Mozilla/5.0 (Fixture contracts)",
					Cookie: cookie,
					...headers,
				},
			},
			(response) => {
				const chunks = []
				response.on("data", (chunk) => chunks.push(chunk))
				response.on("end", () =>
					resolve({
						status: response.statusCode,
						headers: response.headers,
						body: Buffer.concat(chunks).toString(),
					}),
				)
			},
		)
		request.setTimeout(8000, () => request.destroy(new Error("Contract timeout")))
		request.on("error", reject)
		request.end()
	})
}
async function ready(path, cookie = "") {
	for (let attempt = 0; attempt < 4; attempt++) {
		const result = await get(path, cookie)
		if (result.status !== 503) return result
		await sleep(2100)
	}
	throw new Error("Fixture capacity did not recover")
}
async function counters() {
	const sum = {}
	for (const app of config.apps) {
		const response = await get("/metrics", "", app.metrics.replace("/metrics", ""))
		for (const line of response.body.split("\n")) {
			const match = line.match(/^goodwatch_filter_result_total\{result="([a-z]+)"\} ([0-9.]+)$/)
			if (match) sum[match[1]] = (sum[match[1]] ?? 0) + Number(match[2])
		}
	}
	return sum
}
const results = []
try {
	for (const path of [
		"/",
		"/movies",
		"/shows",
		"/movies/top",
		"/shows/top",
		"/movie/157336-interstellar",
	]) {
		const response = await ready(path)
		assert.equal(response.status, 200, path)
		assert.ok(!response.headers["x-robots-tag"]?.includes("noindex"), path)
		assert.match(response.body, /<meta name="robots" content="index,\s*follow"/i, path)
		results.push({ path, status: response.status, indexable: true })
	}
	for (const path of ["/robots.txt", "/sitemaps/sitemap.xml"]) {
		const response = await ready(path)
		assert.equal(response.status, 200, path)
		assert.ok(!response.headers["x-robots-tag"]?.includes("noindex"))
		results.push({ path, status: response.status, indexable: true })
	}
	const person = await get("/person/" + config.personId)
	const personPath = person.status === 301 ? person.headers.location : "/person/" + config.personId
	assert.ok(personPath.startsWith("/") && !personPath.startsWith("//"))
	const personDocument = await ready(personPath)
	assert.equal(personDocument.status, 200)
	assert.ok(!personDocument.headers["x-robots-tag"]?.includes("noindex"))
	const filtered = await ready("/movies/top?with=genre%3Adrama", "gw_browser=1")
	assert.equal(filtered.status, 200)
	assert.equal(filtered.headers["x-robots-tag"].replaceAll(" ", "").toLowerCase(), "noindex,follow")
	const normalized = await get("/movies/top?page=1&utm_source=fixture")
	assert.equal(normalized.status, 308)
	assert.equal(normalized.headers.location, "/movies/top")
	const loaderRedirect = await get("/movies/top?_data=routes%2F%24type.top&utm_source=fixture")
	assert.equal(loaderRedirect.status, 204)
	assert.equal(loaderRedirect.headers["x-remix-status"], "308")
	assert.ok(loaderRedirect.headers["x-remix-redirect"].startsWith("/movies/top"))
	for (const query of [
		"page=51",
		"with=genre:drama&without=genre:drama",
		"with=%ZZ",
		"with=genre:drama&with=genre:comedy",
	]) {
		const response = await get("/movies/top?" + query)
		assert.equal(response.status, 400, query)
	}
	for (const [index, member] of members.entries())
		for (const app of config.apps) {
			const response = await get("/?_data=root", member.cookie, app.url)
			assert.equal(response.status, 200)
			assert.match(response.headers["cache-control"], /private/)
			const data = JSON.parse(response.body)
			assert.equal(data.user.id, member.id)
			const userData = data.dehydratedState.queries.find(
				(query) => query.queryKey[0] === "user-data",
			).state.data
			assert.deepEqual(
				Object.values(userData.scores).map((value) => value.score),
				[[9], [2]][index],
			)
		}
	const privateBefore = await counters()
	for (let index = 0; index < 16; index++) {
		const response = await ready(
			"/movies/top?_data=routes%2F%24type.top&with=genre%3Adrama",
			members[index % 2].cookie,
		)
		assert.equal(response.status, 200)
		assert.match(response.headers["cache-control"], /private/)
		await sleep(300)
	}
	const privateAfter = await counters()
	assert.equal((privateAfter.private ?? 0) - (privateBefore.private ?? 0), 16)
	assert.equal((privateAfter.hit ?? 0) - (privateBefore.hit ?? 0), 0)
	const publicBefore = await counters(),
		identities = []
	for (const [country, language] of [
		["US", "en"],
		["DE", "en"],
		["US", "de"],
		["DE", "de"],
	]) {
		const cookie =
			"gw_browser=1; gw_loc=" +
			encodeURIComponent(
				JSON.stringify({ schemaVersion: 1, version: "fixture", country, language }),
			)
		for (let turn = 0; turn < 4; turn++) {
			const response = await ready(
				"/movies/top?_data=routes%2F%24type.top&with=genre%3Adrama&without=genre%3Aromance&year=1994",
				cookie,
			)
			assert.equal(response.status, 200)
			if (response.headers["gw-cache-identity"])
				assert.equal(response.headers["gw-cache-identity"], `anon;${country};${language}`)
			await sleep(350)
		}
		const localized = JSON.parse((await get("/?_data=root", cookie)).body)
		assert.equal(localized.locale.country, country)
		assert.equal(localized.locale.language, language)
		identities.push(`anon;${country};${language}`)
	}
	const publicAfter = await counters()
	assert.equal((publicAfter.miss ?? 0) - (publicBefore.miss ?? 0), 8)
	assert.ok((publicAfter.hit ?? 0) - (publicBefore.hit ?? 0) >= 8)
	results.push({
		member_identities: 2,
		member_result_cache_bypasses: 16,
		locale_identities: identities,
		public_cold_misses: 8,
	})
	await writeFile(output, JSON.stringify({ passed: true, results }, null, 2))
	console.log(
		JSON.stringify({ contracts: "passed", member_result_cache_bypasses: 16, locale_identities: 4 }),
	)
} finally {
	agent.destroy()
}
