import { query } from "~/utils/crate"
import { isOptedOut, sharesWithMembers } from "~/domain/profile"
import { hiddenFrom } from "~/server/community/block.server"
import { getMemberMatch } from "~/server/taste/member-match.server"
import { getProfileSettings } from "~/server/profile/settings.server"
import { type Change, classify } from "./activity"
import { DAY } from "./rules"
import { schedule } from "./record.server"
import { growth, type Visit } from "./visits"

// One winner even when the member links several guest seats, or signs up on the web first.
async function firstVisit(id: string) {
	const [first] = await query<{ visitor_id: string; owner_id: string }>(
		"SELECT visitor_id,owner_id FROM doc.user_share_visit WHERE invitee_id=? ORDER BY landed_at,visitor_id LIMIT 1",
		[id],
	)
	return first
}
export async function scheduleInviter(id: string) {
	const first = await firstVisit(id)
	if (!first) return
	schedule(first.owner_id)
	const upstream = await firstVisit(first.owner_id)
	if (upstream) schedule(upstream.owner_id)
}

type VerifiedSince = (id: string) => Promise<number | null>
async function memberFacts(
	owner: string,
	v: Visit,
	id: string,
	joined: number,
	verifiedSince: VerifiedSince,
) {
	const visibility = (await getProfileSettings(id)).visibility
	if (isOptedOut(visibility)) return
	const read = <T extends {}>(sql: string) => query<T>(sql + " LIMIT 1000000", [id])
	const [events, follows, remixes, reactions, children, hidden] = await Promise.all([
		read<{ payload: string }>(
			"SELECT payload FROM doc.user_badge_activity WHERE user_id=? AND kind IN ('score','watch') AND by_import=false",
		),
		query<{ friend: string; since: Date }>(
			"SELECT a.followee_id AS friend,greatest(a.created_at,b.created_at) AS since FROM doc.user_follow a JOIN doc.user_follow b ON a.follower_id=b.followee_id AND a.followee_id=b.follower_id WHERE a.follower_id=? LIMIT 10000",
			[id],
		),
		v.source === "list"
			? query(
					"SELECT id FROM doc.user_list WHERE user_id=? AND remixed_from=? AND visibility='public' AND deleted_at IS NULL LIMIT 1",
					[id, v.item],
				)
			: [],
		read<{ actor_ids: string[] }>(
			"SELECT actor_ids FROM doc.user_inbox WHERE user_id=? AND kind='reaction' AND subject LIKE 'review:%'",
		),
		read<{ invitee_id: string; visitor_id: string; landed_at: number }>(
			"SELECT invitee_id,visitor_id,landed_at FROM doc.user_share_visit WHERE owner_id=? AND invitee_id IS NOT NULL",
		),
		hiddenFrom(id),
	])
	const now = Date.now()
	const actions = classify(events.map((e) => JSON.parse(e.payload) as Change)).filter(
		(e) =>
			!e.quiet &&
			!e.part &&
			e.at >= joined &&
			e.at < Math.floor(now / 60000) * 60000 &&
			(e.score || e.watch),
	)
	const key = (e: Change) => e.type + ":" + e.id
	const scores = new Set(actions.filter((e) => e.score && !e.watch).map(key)).size
	const match =
		v.source === "taste" && sharesWithMembers(visibility, "scores")
			? await getMemberMatch(owner, id)
			: null
	const friends = follows.filter((f) => !hidden.has(f.friend))
	const since = friends.find((f) => f.friend === owner)?.since
	const anniversary = new Date(joined)
	anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1)
	const months = since ? new Date(since) : null
	if (months) months.setUTCMonth(months.getUTCMonth() + 3)
	let passed = false
	for (const child of children) {
		if (hidden.has(child.invitee_id) || child.invitee_id === owner) continue
		const created = await verifiedSince(child.invitee_id)
		if (
			!created ||
			created < +new Date(child.landed_at) ||
			(await firstVisit(child.invitee_id))?.visitor_id !== child.visitor_id
		)
			continue
		const [row] = await query<{ n: number }>(
			"SELECT count(*) AS n FROM doc.user_score WHERE user_id=? AND score IS NOT NULL",
			[child.invitee_id],
		)
		if (Number(row.n) >= 10) {
			passed = true
			break
		}
	}
	return {
		scores,
		comparison: !!match && "percent" in match,
		twins: !!match && "percent" in match && match.shared >= 50 && match.percent >= 90,
		buddies: !!months && +months <= now,
		friends: friends.filter((f) => f.friend !== owner).length,
		weeks: new Set(actions.map((e) => Math.floor((e.at + 3 * DAY) / (7 * DAY)))).size,
		year: actions.some((e) => e.at >= +anniversary),
		watched: actions.some((e) => e.watch && v.titles?.includes(key(e))),
		remix: remixes.length > 0,
		passed,
		review: reactions.some((r) => r.actor_ids?.some((actor) => actor !== id && !hidden.has(actor))),
	}
}

export async function growthCounts(owner: string, verifiedSince: VerifiedSince) {
	const rows = await query<Visit>(
		"SELECT visitor_id,source,item,titles,first_title,profile_opened,invitee_id,landed_at FROM doc.user_share_visit WHERE owner_id=? AND (invitee_id IS NOT NULL OR landed_at>=?) LIMIT 1000000",
		[owner, new Date(Date.now() - 90 * DAY)],
	)
	if (!rows.length) return {}
	const hidden = await hiddenFrom(owner)
	const eligible = []
	for (const visit of rows) {
		const id = visit.invitee_id
		if (!id) {
			eligible.push(visit)
			continue
		}
		if (id === owner || hidden.has(id)) continue
		const joined = await verifiedSince(id)
		if (
			!joined ||
			joined < +new Date(visit.landed_at) ||
			(await firstVisit(id))?.visitor_id !== visit.visitor_id
		)
			continue
		const member = await memberFacts(owner, visit, id, joined, verifiedSince)
		if (member) eligible.push({ ...visit, member })
	}
	return growth(eligible)
}
