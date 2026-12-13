import { AsyncLocalStorage } from "node:async_hooks"
export const badgeSurface = new AsyncLocalStorage<string>()
import { type Change, untilMinuteCloses } from "./activity.ts"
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
/** Coalesce rapid writes and count once their minute has closed, when bulk runs are known. The durable activity
 * queue retries anything this misses. */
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
	}, untilMinuteCloses(Date.now())).unref()
}
