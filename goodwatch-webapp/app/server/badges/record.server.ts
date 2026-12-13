import { AsyncLocalStorage } from "node:async_hooks"
export const badgeSurface = new AsyncLocalStorage<string>()
import type { Change } from "./activity.ts"
// Installed by the server entry so domain writers have no dependency on the web worker or its stores.
type Sink = {
	write: (user: string, rows: Change[]) => Promise<void>
	evaluate: (user: string) => Promise<unknown>
}
let sink: Sink | undefined
export function installBadges(worker: Sink) {
	sink = worker
}
export async function record(user: string, rows: Change[]) {
	await sink?.write(user, rows)
}
/** Coalesce rapid writes. The durable activity queue also runs after the minute closes. */
const scheduled = new Set<string>()
export function schedule(user: string) {
	if (
		scheduled.has(user) ||
		process.env.NODE_ENV !== "production" ||
		!/^[a-f0-9]{40}$/.test(process.env.SOURCE_COMMIT ?? "")
	)
		return
	scheduled.add(user)
	setTimeout(async () => {
		scheduled.delete(user)
		try {
			await sink?.evaluate(user)
		} catch {
			console.warn("Badge count deferred to reconciliation")
		}
	}, 1500).unref()
}
