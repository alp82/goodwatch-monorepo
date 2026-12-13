import { classify, type Change, receipt } from "./activity.ts"
import type { Counts } from "./rules.ts"
import { sharesWithMembers, type ProfileVisibility } from "../../domain/profile.ts"
type Score = Change & { maxVotes?: number | null; sources?: number }
const title = (r: Change) => r.type + ":" + r.id
/** Good calls feed rankings, so even a short explicit batch stays off them (#823), unlike other badge steps. */
const BATCH_SOURCES = ["library_batch", "mcp_batch", "import"]
function firstScores(rows: Score[], minimum: number) {
	const seen = new Set<string>()
	const quiet = new Set(
		classify(rows)
			.filter((r) => r.quiet)
			.map(receipt),
	)
	return rows.filter((r) => {
		if (r.kind || r.watch || r.part || !r.score || seen.has(title(r))) return false
		seen.add(title(r))
		return (
			!r.previous &&
			!quiet.has(receipt(r)) &&
			!BATCH_SOURCES.includes(r.source) &&
			r.score >= minimum
		)
	})
}
// One private ledger row per (picker, follower, canonical title). logged_at is the follower score time.
export function calls(follower: string, since: number, picks: Score[], answers: Score[]): Change[] {
	const byTitle = new Map(firstScores(picks, 8).map((p) => [title(p), p]))
	return firstScores(answers, 6).flatMap(({ type, id, at }) => {
		const p = byTitle.get(type + ":" + id)
		if (!p || p.at >= at || since > at) return []
		return [
			{
				kind: "call",
				source: "follow",
				token: follower,
				type,
				id,
				at,
				gem: !!p.sources && !!p.maxVotes && p.maxVotes > 0 && p.maxVotes < 10000,
			},
		]
	})
}
/** The follower's new 6+ scores that may credit a pick: none when members can't see their scores (or they opted out). */
export function callAnswers(pending: Change[], visibility: ProfileVisibility) {
	if (!sharesWithMembers(visibility, "scores")) return new Set<string>()
	return new Set(
		pending.filter((r) => !r.kind && !r.part && !r.previous && Number(r.score) >= 6).map(receipt),
	)
}
/** Splits one read of every followed member's journal: their calls back to this member (for trading picks) and the
 * new good calls this member's pending answers earn each of them. */
export function peerCalls(
	follower: string,
	peers: { id: string; since: number }[],
	rows: { user: string; row: Score }[],
	actions: Change[],
	answers: Set<string>,
) {
	const byPeer = new Map<string, Score[]>()
	for (const { user, row } of rows) byPeer.set(user, [...(byPeer.get(user) ?? []), row])
	const reverse: Change[] = []
	const earned = new Map<string, Change[]>()
	for (const { id, since } of peers) {
		const own = byPeer.get(id) ?? []
		for (const r of own)
			if (r.kind === "call" && r.token === follower) reverse.push({ ...r, token: id })
		if (!answers.size) continue
		const credit = calls(follower, since, own, actions).filter((r) =>
			actions.some(
				(a) => a.at === r.at && a.id === r.id && a.type === r.type && answers.has(receipt(a)),
			),
		)
		if (!credit.length) continue
		earned.set(id, credit)
		reverse.push(...credit.map((r) => ({ ...r, token: id })))
	}
	return { earned, reverse }
}
export function callCounts(ledger: Change[], reverse: Change[]): Counts {
	const followers = new Map<string, Set<string>>()
	const people = new Set<string>(),
		gems = new Set<string>(),
		fans = new Set<string>()
	for (const row of ledger) {
		const k = title(row),
			person = row.token!
		const group = followers.get(k) ?? new Set<string>()
		group.add(person)
		followers.set(k, group)
		people.add(person)
		if (row.gem) {
			gems.add(k)
			fans.add(person)
		}
	}
	const exchanges = new Set(
		reverse
			.filter((r) => ledger.some((l) => l.token === r.token && title(l) !== title(r)))
			.map((r) => r.token),
	)
	const count = (have: number) => ({ have, titles: [] })
	return {
		"community-good-call": count(followers.size),
		"community-trusted-taste": count(people.size),
		"community-trading-picks": count(exchanges.size),
		"community-gem-finder": count(gems.size),
		"milestone-community-favorite": count(
			Math.max(0, ...Array.from(followers.values(), (g) => g.size)),
		),
		"milestone-hidden-treasure": count(Number(gems.size >= 100 && fans.size >= 25)),
	}
}
