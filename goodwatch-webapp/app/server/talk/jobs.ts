// Talk's background work on the page role: every minute the check runs again on posts it couldn't answer, and every
// hour reviews on scores that have no Talk row are adopted. Each slot runs in one process: `claim` takes a shared key
// (Valkey SET NX) so two page processes never ask Jev twice or tell the Inbox twice about the same post.

const MINUTE = 60_000
const HOUR = 3_600_000

export interface TalkTickDeps {
	/** True for the one process that takes this key first. */
	claim: (key: string, seconds: number) => Promise<boolean>
	retryHeld: () => Promise<void>
	adopt: () => Promise<void>
	now: () => number
}

export async function talkTick(deps: TalkTickDeps) {
	const now = deps.now()
	let failed: unknown = null
	if (await deps.claim(`talk:held:${Math.floor(now / MINUTE)}`, 120))
		await deps.retryHeld().catch((error: unknown) => {
			failed = error
		})
	if (await deps.claim(`talk:adopt:${Math.floor(now / HOUR)}`, 7200)) await deps.adopt()
	if (failed) throw failed
}
