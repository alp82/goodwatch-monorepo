// Isolated HTTP component replay. Fixture work only: no app boot, dotenv, DB, DNS or external requests.
import { createServer } from "node:http"
import { once } from "node:events"
import { setTimeout as delay } from "node:timers/promises"
import assert from "node:assert/strict"
import { createFilterAdmission } from "../../app/server/filter-admission.server.ts"
import { createPublicFilterCache } from "../../app/server/filter-result.server.ts"
import { parseFilterTarget } from "../../app/server/filter-query.server.ts"

const duration = Number(process.argv[2] ?? 65)
const instances = Array.from({ length: 2 }, () => {
	const admission = createFilterAdmission()
	const cache = createPublicFilterCache({ admit: admission.enter })
	let active = 0,
		maximum = 0,
		computes = 0
	const server = createServer(async (req, res) => {
		try {
			const target = parseFilterTarget(req.url ?? "/")
			if (!target?.filtered) {
				res.end("canonical fixture")
				return
			}
			const value = await cache.run(target.location, async () => {
				computes++
				active++
				maximum = Math.max(maximum, active)
				try {
					await delay(20)
					return { ids: [1, 2, 3] }
				} finally {
					active--
				}
			})
			res.setHeader("content-type", "application/json")
			res.end(JSON.stringify(value))
		} catch (error) {
			res.writeHead(error instanceof Response ? error.status : 500)
			res.end("busy")
		}
	})
	return { server, cache, admission, stats: () => ({ computes, maximum }) }
})
try {
	for (const instance of instances) {
		instance.server.listen(0, "localhost")
		await once(instance.server, "listening")
	}
	const origins = instances.map(
		(i) => `http://localhost:${(i.server.address() as { port: number }).port}`,
	)
	for (const origin of origins) {
		const r = await fetch(origin + "/movies/top?year=2020")
		assert.equal(r.status, 200)
		await r.text()
	}
	let sent = 0,
		success = 0,
		busy = 0,
		canonicalErrors = 0,
		canonical = 0,
		maxCanonical = 0,
		maxWarm = 0
	const inflight = new Set<Promise<void>>()
	const started = performance.now(),
		memory = process.memoryUsage().rss
	async function request(index: number) {
		const origin = origins[index % 2]
		const kind = index % 10
		const path =
			kind === 0
				? "/movie/fixture"
				: kind === 1
					? "/movies/top?year=2020&_data=routes%2Fx"
					: "/movies/top?year=" +
						(1870 + (index % 150)) +
						"&with=genre:" +
						[
							"drama",
							"comedy",
							"action",
							"romance",
							"thriller",
							"horror",
							"mystery",
							"adventure",
							"animation",
							"fantasy",
						][Math.floor(index / 150) % 10]
		const at = performance.now()
		const response = await fetch(origin + path, {
			headers: {
				cookie: index % 3 === 0 ? "gw.session_token=forged" : "gw_browser=1",
				"user-agent": index % 7 === 0 ? "Googlebot" : "Chrome",
			},
		})
		await response.text()
		const ms = performance.now() - at
		if (kind === 0) {
			canonical++
			maxCanonical = Math.max(maxCanonical, ms)
			if (response.status !== 200) canonicalErrors++
		}
		if (kind === 1) {
			maxWarm = Math.max(maxWarm, ms)
			assert.equal(response.status, 200)
		}
		if (response.status === 200) success++
		else if (response.status === 503) busy++
		else throw Error("unexpected status " + response.status)
	}
	while (performance.now() - started < duration * 1000) {
		const tick = performance.now()
		for (let n = 0; n < 20; n++) {
			const index = sent++
			const p = request(index).finally(() => inflight.delete(p))
			inflight.add(p)
		}
		await delay(Math.max(0, 100 - (performance.now() - tick)))
	}
	await Promise.all(inflight)
	const seconds = (performance.now() - started) / 1000
	assert.equal(canonicalErrors, 0)
	for (const i of instances) {
		assert.ok(i.stats().maximum <= 4)
		assert.ok(i.cache.stats().bytes <= 16_000_000)
	}
	console.log(
		JSON.stringify(
			{
				fixtureOnly: true,
				seconds,
				requests: sent,
				requestsPerMinute: (sent / seconds) * 60,
				success,
				busy,
				canonical,
				canonicalErrors,
				maxCanonicalMs: maxCanonical,
				maxWarmMs: maxWarm,
				rssDeltaBytes: process.memoryUsage().rss - memory,
				instances: instances.map((i) => ({
					...i.stats(),
					cache: i.cache.stats(),
					pressure: i.admission.state(),
				})),
			},
			null,
			2,
		),
	)
} finally {
	for (const i of instances) {
		i.server.close()
		i.server.closeAllConnections()
	}
}
