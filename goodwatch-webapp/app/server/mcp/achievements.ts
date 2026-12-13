import { badges } from "../../domain/badges.ts"
import { DEFAULT_VISIBILITY } from "../../domain/profile.ts"
import { present } from "../badges/view.ts"
import { type RecapData, RECAP_VERSION, recapFor, recapOpen } from "../recap/model.ts"
import type { ReadArgs } from "./tools.server.ts"

type Read = (sql: string, args: string[]) => Promise<Record<string, unknown>[]>
type Progress = { badge: string; step: number; have: number }

// Read only the authenticated subject's materialized records. No page loader, acknowledgement or freeze.
export async function readAchievements(
	read: Read,
	user: string,
	name: "get_badges" | "get_recap",
	args: ReadArgs,
	now = Date.now(),
) {
	if (name === "get_recap") {
		const year = Number(args.year)
		if (recapOpen(year, now, false) !== "open")
			return {
				year,
				status: "closed",
				message: "Recaps start in 2026 and open on January 1 UTC of the next year.",
			}
		const [row] = await read("SELECT value FROM doc.user_setting WHERE user_id=? AND key=?", [
			user,
			"recap:" + year,
		])
		const missing = {
			year,
			status: "not_saved",
			message: "Open this year on GoodWatch to save your recap.",
		}
		if (typeof row?.value !== "string") return missing
		let saved: RecapData
		try {
			saved = JSON.parse(row.value)
		} catch {
			return missing
		}
		if (saved?.v !== RECAP_VERSION || saved.year !== year) return missing
		// The other member's identity and comparison require live two-way visibility checks on the page.
		const view = recapFor(saved, {
			viewer: "owner",
			visibility: DEFAULT_VISIBILITY,
			twinVisible: false,
		})
		return { year, short: saved.short, cards: view?.cards.filter((c) => c.kind !== "share") ?? [] }
	}
	const [progress, fresh] = await Promise.all([
		read("SELECT badge,step,have FROM doc.user_badge WHERE user_id=? LIMIT 500", [user]) as Promise<
			Progress[]
		>,
		read(
			"SELECT badge,step FROM doc.user_badge_step WHERE user_id=? AND seen_at IS NULL ORDER BY reached_at DESC,badge,step LIMIT 5000",
			[user],
		) as Promise<Pick<Progress, "badge" | "step">[]>,
	])
	const byId = new Map(progress.map((r) => [r.badge, r]))
	const cards = badges
		.map((b) => {
			const row = byId.get(b.id)
			return present(
				b,
				row?.step ?? 0,
				row?.have ?? 0,
				fresh.filter((r) => r.badge === b.id).length,
				true,
			)
		})
		.sort((a, b) => b.fresh - a.fresh || b.step - a.step || (b.have ?? 0) - (a.have ?? 0))
	const new_steps = fresh.flatMap((r) => {
		const card = cards.find((c) => c.id === r.badge)
		return card && r.step <= card.step ? [{ badge: card.id, name: card.name, step: r.step }] : []
	})
	const start = Number(args.cursor?.slice(7) ?? 0),
		end = start + (args.limit ?? 20)
	return {
		new_steps,
		total: cards.length,
		items: cards.slice(start, end),
		next_cursor: end < cards.length ? "offset:" + end : null,
	}
}
