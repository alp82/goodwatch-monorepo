import { createHmac } from "node:crypto"
import { isbot } from "isbot"

const lifetime = 90 * 86400000
// New visitors one owner's links record per UTC day. Bounds what a script holding a link can write; credit is capped
// lower (DAILY_VISIT_CREDIT).
export const DAILY_LANDINGS = 500
export const signShare = (secret: string, owner: string, path: string) =>
	createHmac("sha256", secret)
		.update(JSON.stringify(["gw-share-v1", owner, path]))
		.digest("base64url")
export const visitorCookie = (id: string) =>
	`__Host-gw-visit=${id}; Path=/; Max-Age=${lifetime / 1000}; Secure; HttpOnly; SameSite=Lax`
export const visitorId = (cookie: string) =>
	cookie.match(/(?:^|;\s*)__Host-gw-visit=([a-f0-9-]{36})(?:;|$)/)?.[1]
export function humanLanding(headers: Headers) {
	const agent = headers.get("user-agent")
	return (
		!!agent &&
		!isbot(agent) &&
		!/preview|unfurl|crawler|spider|headless|facebookexternalhit/i.test(agent) &&
		!headers.has("purpose") &&
		!headers.has("sec-purpose")
	)
}

export type Visit = {
	visitor_id: string
	source: string
	item: string
	titles: string[] | null
	first_title: string | null
	profile_opened: boolean
	invitee_id: string | null
	landed_at: number
}
type Write = (sql: string, args: unknown[]) => Promise<unknown>
export function visitStore(write: Write) {
	return {
		land: (id: string, owner: string, source: string, item: string, titles: string[], at: number) =>
			write(
				"INSERT INTO doc.user_share_visit (visitor_id,owner_id,source,item,titles,landed_at) VALUES (?,?,?,?,?,?) ON CONFLICT (visitor_id) DO NOTHING",
				[id, owner, source, item, titles, at],
			),
		bind: (id: string, user: string, at: number) =>
			write(
				"UPDATE doc.user_share_visit SET invitee_id=? WHERE visitor_id=? AND invitee_id IS NULL AND owner_id<>? AND landed_at>=? AND landed_at<=?",
				[user, id, user, at - lifetime, at],
			),
		discard: (id: string) =>
			write("DELETE FROM doc.user_share_visit WHERE visitor_id=? AND invitee_id IS NULL", [id]),
		forget: (user: string) =>
			write("DELETE FROM doc.user_share_visit WHERE owner_id=? OR invitee_id=?", [user, user]),
		purge: (now: number) =>
			write("DELETE FROM doc.user_share_visit WHERE invitee_id IS NULL AND landed_at<?", [
				now - lifetime,
			]),
	}
}

// Auth and the isolated YepWatch process each use the store installed on their own role.
let store: ReturnType<typeof visitStore> | undefined
export function installVisits(write: Write) {
	store = visitStore(write)
}
export async function signupVisit(cookie: string, user: string, created?: Date) {
	const id = visitorId(cookie)
	if (!id || !store) return
	try {
		if (created) await store.bind(id, user, +new Date(created))
		else await store.discard(id)
	} catch {
		console.warn("Share attribution unavailable during sign-in")
	}
}
export async function roomVisit(
	room: string,
	seat: string,
	at: number,
	host?: string,
	linked?: string,
) {
	if (!store) return
	// The room service already authenticated the invite and seat. Never store the invite credential.
	const id = "room:" + room + ":" + seat
	// Phones never wait on it, like the badge journal: a slow or refused write is swallowed.
	const write = linked
		? store.bind(id, linked, at)
		: host
			? store.land(id, host, "yepwatch", room, [], at)
			: undefined
	write?.catch(() => console.warn("Room attribution unavailable"))
}

type Member = {
	scores: number
	weeks: number
	year: boolean
	watched: boolean
	remix: boolean
	comparison: boolean
	twins: boolean
	buddies: boolean
	review: boolean
	friends: number
	passed: boolean
}
const scored: Record<string, string> = {
	list: "growth-inspired-to-join",
	badge: "growth-badge-invitation",
	profile: "growth-found-through-you",
	taste: "growth-bring-a-friend",
	recap: "growth-next-year-s-company",
	yepwatch: "apps-guest-to-member",
}
// Anyone holding a shared link can script fresh anonymous visitors, and without an IP nothing tells them apart. Visit
// credit therefore counts at most this many visitors per owner, badge and UTC landing day. The rolling 90 days still
// reach every top step (1000 needs 12 a day).
export const DAILY_VISIT_CREDIT = 25
export function growth(rows: (Visit & { member?: Member })[]) {
	const counts: Record<string, number> = {}
	const inc = (id: string) => {
		counts[id] = (counts[id] ?? 0) + 1
	}
	const daily = new Map<string, number>()
	const visited = (id: string, at: number) => {
		const key = id + ":" + Math.floor(at / 86400000)
		const n = daily.get(key) ?? 0
		if (n >= DAILY_VISIT_CREDIT) return
		daily.set(key, n + 1)
		inc(id)
	}
	const visitors = new Set<string>(),
		members = new Set<string>()
	for (const r of rows) {
		if (visitors.has(r.visitor_id)) continue
		visitors.add(r.visitor_id)
		const at = +new Date(r.landed_at)
		if (r.first_title && r.titles?.includes(r.first_title)) {
			if (r.source === "list") visited("growth-shared-picks", at)
			if (r.source === "recap") visited("growth-shared-memories", at)
		}
		if (r.source === "badge" && r.profile_opened) visited("growth-badge-spotlight", at)
		const m = r.member
		if (!m || !r.invitee_id || members.has(r.invitee_id)) continue
		members.add(r.invitee_id)
		if (m.scores >= 10 && scored[r.source]) inc(scored[r.source])
		if (r.source === "taste") {
			if (m.comparison) inc("growth-curious-friends")
			if (m.twins) inc("milestone-a-welcome-surprise")
			if (m.buddies) inc("growth-friends-for-keeps")
		}
		if (r.source === "list") {
			if (m.remix) inc("growth-made-their-own")
			if (m.watched) inc("growth-good-influence")
		}
		if (m.weeks >= 4) inc("growth-here-to-stay")
		if (m.year) inc("milestone-perfect-circle")
		if (m.passed) inc("growth-pass-it-on")
		if (m.review) inc("growth-new-voices")
		if (m.friends >= 3) inc("growth-growing-circle")
	}
	counts["milestone-perfect-circle"] = Number(counts["milestone-perfect-circle"] >= 25)
	return counts
}
