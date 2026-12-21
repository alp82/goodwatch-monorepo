import { randomUUID } from "node:crypto"

// Opaque per-process label so a public check can distinguish replicas without exposing hostnames.
const instance = randomUUID()
export function rolloutHeaders(): Record<string, string> {
	const commit = process.env.SOURCE_COMMIT
	if (!commit || !/^[a-f0-9]{40}$/.test(commit)) return {}
	return {
		"X-GoodWatch-Release":
			commit + "." + (process.env.WEBAPP_ROLE === "search" ? "search" : "page") + "." + instance,
	}
}
