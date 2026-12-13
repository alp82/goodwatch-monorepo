// Which badge steps a member is told about right after their own write: as banners on the web page they scored on,
// and as a line in MCP rate_title. Each channel tells a step once. Steps reached by an import or a bulk write, steps
// already opened, and steps counted before the write never celebrate, so another member's action or a nightly recount
// never brings a banner. The stores come in as `deps` so the rules are tested without them.
import { type Rarity, badges, ladder } from "../../domain/badges.ts"
import { badgePath, previewShows, stepWords } from "../../domain/badge-moment.ts"
import { EDIT_PROFILE_PATH } from "../../domain/member-paths.ts"
import type { ProfileVisibility } from "../../domain/profile.ts"
import { type Card, present } from "./view.ts"

export type MomentDeps = {
	/** Unseen steps reached at or after `since`, with how they were reached. */
	reached: (
		user: string,
		since: Date,
	) => Promise<
		{
			badge: string
			step: number
			reached_at: Date | string
			seen_at: Date | string | null
			by_import: boolean
		}[]
	>
	/** Whether writes from closed minutes still wait to be counted. */
	pending: (user: string) => Promise<boolean>
	/** Counts the member now. Absent where this role doesn't count (the search roles). */
	evaluate?: (user: string) => Promise<unknown>
	/** True the first time a key is claimed. */
	claim: (key: string) => Promise<boolean>
	profile: (user: string) => Promise<{ handle: string | null; visibility: ProfileVisibility }>
}

export type Moment = {
	key: string
	card: Card
	words: string | null
	rarity: Rarity
	/** The badge page to copy, or null when it can't be shared (no handle, or the Badges part isn't public). */
	sharePath: string | null
	seePath: string
}

export async function deliver(
	deps: MomentDeps,
	user: string,
	{ channel, since }: { channel: "web" | "mcp"; since: number },
): Promise<{ steps: Moment[]; pending: boolean }> {
	let pending = await deps.pending(user)
	if (pending && channel === "web" && deps.evaluate) {
		await deps.evaluate(user)
		pending = await deps.pending(user)
	}
	const rows = (await deps.reached(user, new Date(since))).filter(
		(r) => !r.by_import && !r.seen_at && +new Date(r.reached_at) >= since,
	)
	if (!rows.length) return { steps: [], pending }
	const { handle, visibility } = await deps.profile(user)
	const steps: Moment[] = []
	for (const row of rows.sort((a, b) => +new Date(a.reached_at) - +new Date(b.reached_at))) {
		const b = badges.find((x) => x.id === row.badge)
		const reached = b && ladder(b, row.step)[row.step - 1]
		if (!b || !reached) continue
		const key = `${row.badge}:${row.step}`
		if (!(await deps.claim(`badges:moment:${channel}:${user}:${key}`))) continue
		const shown = present(b, row.step, reached.goal, 1, true)
		steps.push({
			key,
			card: { ...shown, titles: [], following: [], rarity: [] },
			words: stepWords(b, reached.goal),
			rarity: reached.rarity,
			sharePath: handle && previewShows(visibility, row.step) ? badgePath(handle, b.id) : null,
			// Without a handle there is no Badges tab yet: Edit profile, where they pick one, comes first.
			seePath: handle ? badgePath(handle, b.id) : EDIT_PROFILE_PATH,
		})
	}
	return { steps, pending }
}
