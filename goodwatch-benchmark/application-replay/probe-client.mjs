import { readFile, writeFile } from "node:fs/promises"
import http from "node:http"
import { setTimeout as sleep } from "node:timers/promises"
const config = JSON.parse(await readFile(process.argv[2], "utf8"))
const base = new URL(config.target)
if (!config.isolated || base.protocol !== "http:" || base.port !== "8080")
	throw new Error("Isolated proxy required")
const agent = new http.Agent({ keepAlive: true, maxSockets: 4 })
const rows = []
function get(path, member, redirects = 0) {
	return new Promise((resolve, reject) => {
		const request = http.request(
			new URL(path, base),
			{
				agent,
				headers: {
					Host: "goodwatch.app",
					Accept: "text/html",
					"User-Agent": "Mozilla/5.0 (Fixture navigation)",
					...(member ? { Cookie: member.cookie } : {}),
				},
			},
			(response) => {
				if (
					[301, 302, 307, 308].includes(response.statusCode) &&
					response.headers.location &&
					redirects < 3
				) {
					const location = response.headers.location
					response.resume()
					if (!location.startsWith("/") || location.startsWith("//"))
						return reject(new Error("External redirect forbidden"))
					return resolve(get(location, member, redirects + 1))
				}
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
		request.setTimeout(8000, () => request.destroy(new Error("Probe timed out")))
		request.on("error", reject)
		request.end()
	})
}
const started = performance.now()
for (let index = 0; performance.now() - started < config.seconds * 1000; index++) {
	const member = index % 8 >= 6 ? config.members[index % 2] : null
	const path = member ? "/?_data=root" : config.paths[index % config.paths.length]
	const at = performance.now()
	try {
		const response = await get(path, member)
		let privacy = true,
			authAvailable = true,
			wrongUser = false
		if (member) {
			const payload = response.status === 200 ? JSON.parse(response.body) : null
			authAvailable = payload?.user?.id === member.id
			wrongUser = Boolean(payload?.user && payload.user.id !== member.id)
			privacy =
				Boolean(response.headers["cache-control"]?.includes("private")) &&
				!["hit", "stale", "joined"].includes(response.headers["gw-page-cache"]) &&
				!wrongUser
		}
		rows.push({
			kind: member ? "member" : "anonymous",
			path,
			status: response.status,
			elapsed_ms: performance.now() - at,
			privacy,
			auth_available: authAvailable,
			wrong_user: wrongUser,
			cache_control: response.headers["cache-control"],
			page_cache: response.headers["gw-page-cache"],
		})
	} catch (error) {
		rows.push({
			kind: member ? "member" : "anonymous",
			path,
			status: 0,
			error: error.name,
			elapsed_ms: performance.now() - at,
			privacy: false,
		})
	}
	const due = started + (index + 1) * 500
	if (performance.now() < due) await sleep(due - performance.now())
}
agent.destroy()
await writeFile(config.output, JSON.stringify(rows))
console.log(
	JSON.stringify({
		probes: rows.length,
		failed: rows.filter((r) => r.status !== 200).length,
		privacy_failures: rows.filter((r) => !r.privacy).length,
	}),
)
