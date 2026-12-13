import { onShutdown } from "../server/lifecycle.server.ts"
import { nativeFetch } from "../server/native-fetch.server.ts"
import type { ProductEnvelope } from "./product-analytics.server.ts"
import { fitProperties, RYBBIT_API, RYBBIT_SITE } from "./rybbit.ts"

type Properties = Record<string, unknown>
export function rybbitRequests(userId: string, event: string, properties: Properties) {
	// Keep separate members on separate server-side identities even behind one IP.
	const base = { site_id: RYBBIT_SITE, user_id: userId, anonymous_id: "server:" + userId }
	const requests = []
	const { $set, ...fields } = properties
	if ($set && typeof $set === "object")
		requests.push({
			path: "identify",
			body: { ...base, is_new_identify: false, traits: fitProperties($set as Properties) },
		})
	if (event !== "$set") {
		const values = Object.fromEntries(
			Object.entries(fields).filter(([key]) => !key.startsWith("$") && key !== "distinct_id"),
		)
		requests.push({
			path: "track",
			body: {
				...base,
				hostname: "goodwatch.app",
				pathname: fields.source === "mcp" ? "/mcp" : "/",
				type: "custom_event",
				event_name: event,
				properties: JSON.stringify(
					fitProperties({
						user_id: userId,
						is_guest: false,
						is_internal: fields.is_internal,
						...values,
					}),
				),
			},
		})
	}
	return requests
}

// Independent bounded delivery. Rybbit has no PostHog UUID deduplication,
// so a PostHog retry must never replay a Rybbit event.
const pending = new Set<Promise<void>>()
const waiting: ReturnType<typeof rybbitRequests> = []
function drain(key: string) {
	while (pending.size < 4 && waiting.length) {
		const request = waiting.shift()
		if (!request) break
		const send = async () => {
			const response = await nativeFetch(`${RYBBIT_API}/${request.path}`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
				body: JSON.stringify(request.body),
				signal: AbortSignal.timeout(2000),
			})
			await response.text()
			if (!response.ok) throw new Error("Rybbit rejected event")
		}
		const task = send()
			.catch(() => console.warn("Rybbit delivery failed"))
			.finally(() => {
				pending.delete(task)
				drain(key)
			})
		pending.add(task)
	}
}
function queue(userId: string, event: string, properties: Properties) {
	const key = process.env.RYBBIT_INGEST_KEY
	if (
		!key ||
		process.env.NODE_ENV !== "production" ||
		process.env.POSTHOG_DISABLED === "true" ||
		waiting.length >= 2000
	)
		return
	waiting.push(...rybbitRequests(userId, event, properties))
	drain(key)
}
export function mirrorProductEvent(envelope: ProductEnvelope) {
	queue(String(envelope.properties.user_id), envelope.event, {
		event_id: envelope.uuid,
		occurred_at: envelope.timestamp,
		...envelope.properties,
	})
}
export function mirrorMcpEvent(userId: string, event: string, properties: Properties) {
	if (!event.startsWith("$mcp_")) return
	queue(userId, event, mcpProperties(properties))
}
export function mcpProperties(properties: Properties) {
	const safe: Properties = { source: "mcp", is_internal: properties.is_internal }
	for (const field of [
		"tool_name",
		"duration_ms",
		"is_error",
		"error_type",
		"client_name",
		"client_version",
		"server_version",
		"protocol_version",
		"interface",
		"resource_name",
		"intent_source",
	]) {
		const value = properties["$mcp_" + field]
		if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
			safe[field] = value
	}
	return safe
}
onShutdown("Rybbit", async () => {
	while (pending.size) await Promise.all(pending)
})
