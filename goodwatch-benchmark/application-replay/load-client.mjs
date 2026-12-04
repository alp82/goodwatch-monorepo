// A rate-paced client run only in the internal replay network. No production URL is accepted.
import { readFile, writeFile } from "node:fs/promises"
import { setTimeout as sleep } from "node:timers/promises"
const config = JSON.parse(await readFile(process.argv[2], "utf8"))
if (config.target !== "http://goodwatch.app:8080" || !config.isolated)
	throw new Error("Isolated fixture target required")
const failures = [],
	counts = {},
	durations = [],
	pending = new Set()
let issued = 0,
	bytes = 0,
	peak = 0
const began = performance.now()
async function request(index) {
	const kind = index % 10,
		genre = ["drama", "comedy", "action", "thriller", "science-fiction"][
			Math.floor(index / 100) % 5
		]
	const params = new URLSearchParams({
		_data: "routes/$type.top",
		with: `genre:${genre}`,
		year: String(1880 + (index % 151)),
	})
	params.sort()
	let path = `/movies/top?${params}`,
		headers = {
			"User-Agent": `Fixture-load/${config.worker}`,
			Cookie: "gw_browser=1",
			Accept: "application/json",
			"X-Forwarded-For": `untrusted-${index}`,
		}
	if (kind === 4) {
		path = `/movies/top?with=genre%3A${genre}&year=${1880 + (index % 151)}`
		delete headers.Cookie
		headers.Accept = "text/html"
	}
	if (kind === 5) headers.Cookie = "gw_browser=1; gw.session_token=forged"
	if (kind === 6) headers.Cookie = config.memberCookie
	if (kind === 7) path = "/movies/top?_data=routes%2F%24type.top&page=999999"
	if (kind === 9) {
		path = index % 20 === 9 ? "/" : "/movie/157336-interstellar"
		headers = {
			"User-Agent": index % 20 === 9 ? "Googlebot" : "bingbot",
			"GW-Verified-Search": config.proof,
			Accept: "text/html",
		}
	}
	if ([1, 2, 6].includes(kind)) {
		params.delete("_data")
		path = `/movies/top?${params}`
		headers.Accept = "text/html"
		if (kind === 2) headers.Cookie = "gw_browser=1; gw.session_token=forged"
	}
	let received = false
	const controller = new AbortController(),
		at = performance.now()
	const timer = setTimeout(() => controller.abort(), kind === 8 ? 5 : 5000)
	try {
		const response = await fetch(config.target + path, {
			headers,
			redirect: "manual",
			signal: controller.signal,
		})
		received = true
		const key = `${kind}:${response.status}`
		counts[key] = (counts[key] ?? 0) + 1
		let failureBody = ""
		if (response.body)
			for await (const chunk of response.body) {
				bytes += chunk.byteLength
				if (kind === 9 && response.status !== 200 && failureBody.length < 2000)
					failureBody += Buffer.from(chunk)
						.toString()
						.slice(0, 2000 - failureBody.length)
			}
		if (kind === 9 && response.status !== 200)
			failures.push({
				status: response.status,
				path,
				headers: Object.fromEntries(
					[...response.headers].filter(([key]) =>
						[
							"gw-page-cache",
							"gw-overload",
							"cache-control",
							"x-robots-tag",
							"retry-after",
						].includes(key),
					),
				),
				body: failureBody,
			})
		durations.push(performance.now() - at)
	} catch (error) {
		const key = `${kind}:${received ? "body-" : ""}${error.name}`
		counts[key] = (counts[key] ?? 0) + 1
	} finally {
		clearTimeout(timer)
	}
}
const total = Math.floor(config.seconds * config.rate)
for (let index = 0; index < total; index++) {
	const due = began + (index * 1000) / config.rate
	if (performance.now() < due) await sleep(due - performance.now())
	while (pending.size >= 32) await Promise.race(pending)
	const job = request(index + config.worker * 100003).finally(() => pending.delete(job))
	pending.add(job)
	issued++
	peak = Math.max(peak, pending.size)
}
await Promise.all(pending)
durations.sort((a, b) => a - b)
const report = {
	worker: config.worker,
	issued,
	elapsed_seconds: (performance.now() - began) / 1000,
	peak_pending: peak,
	bytes,
	counts,
	failures,
	p50_ms: durations[Math.floor(durations.length * 0.5)],
	p95_ms: durations[Math.floor(durations.length * 0.95)],
}
await writeFile(config.output, JSON.stringify(report))
console.log(
	JSON.stringify({
		worker: config.worker,
		issued,
		elapsed_seconds: report.elapsed_seconds,
		counts,
	}),
)
