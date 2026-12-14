import { growthCounts, scheduleInviter } from "./growth.server"
import { setupRecord } from "./discord"
import { schedule } from "./record.server"
import { aiSelections, aiCounts } from "./ai"
import { discordCounts } from "./discord"
import { historyOpen, roomCounts, sharedBefore } from "./rooms"
import { goodCalls } from "./calls.server"
import { fixCounts, type CorrectionFact } from "./fixes"
import { calendarFor, preferencesAt, featureCounts, serviceIds } from "./features"
import { execute } from "~/utils/crate"
import { linkSelections, discoveryCounts } from "./opens"
import { query } from "~/utils/crate"
import { loadTaste } from "~/server/taste/index.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { getUserSettings } from "~/server/user-settings.server"
import { hiddenFrom } from "~/server/community/block.server"
import { getMemberMatch } from "~/server/taste/member-match.server"
import { type Change, classify, receipt, minuteStillOpen, votes } from "./activity"
import { point, voteColumns } from "./journal.server"
import { DAY, creditSince, evaluate, friendships, type Title } from "./rules"
import { drainEvents } from "~/server/community/activity-events"
import { talkCounts } from "./talk"
import { comingForYou, loadTalkFacts } from "./talk.server"

type Stamp = number | string | Date
const ms = (at: Stamp) => new Date(at).getTime()
const day = (at: Stamp) => Math.floor(ms(at) / DAY)
type Key = { media_type: string; tmdb_id: number }
const key = (r: Key) => r.media_type + ":" + r.tmdb_id
type Fact = Key & {
	release_year: number
	runtime: number
	status: string
	genres: string[]
	production_country_codes: string[]
	original_language_code: string
	tropes: string[]
	gw: number
}
type Event = Change & Pick<Title, "match" | "gw" | "maxVotes" | "sources" | "seen">
const mask = (bits: number) =>
	Array.from({ length: 16 }, (_, i) => i)
		.filter((i) => bits & (1 << i))
		.map(String)
async function followTimes(user: string) {
	const outgoing = await query<{ followee_id: string; created_at: Stamp }>(
		"SELECT followee_id,created_at FROM doc.user_follow WHERE follower_id=? LIMIT 1000",
		[user],
	)
	return new Map(outgoing.map((r) => [r.followee_id, ms(r.created_at)]))
}
export async function history(
	user: string,
	joined: number,
	early: boolean,
	verifiedSince: (id: string) => Promise<number | null>,
) {
	const snapshot = getTitleSnapshot()
	if (!snapshot) throw new Error("Badge recount requires the title snapshot")
	const titles = new Map<string, Title>()
	function title(k: string) {
		const t = titles.get(k) ?? { key: k, at: 0 }
		titles.set(k, t)
		return t
	}
	const read = <T extends {}>(sql: string) => query<T>(sql + " LIMIT 1000000", [user])
	const [events, scores, watches, parts, states, wishes, settings, imports] = await Promise.all([
		read<{ event_id: string; payload: string; processed_at: Stamp | null }>(
			"SELECT event_id,payload,processed_at FROM doc.user_badge_activity WHERE user_id=? ORDER BY logged_at,event_id",
		),
		read<Key & { score: number; created_at: Stamp; review: string }>(
			"SELECT media_type,tmdb_id,score,created_at,review FROM doc.user_score WHERE user_id=? AND score IS NOT NULL",
		),
		read<
			Key & {
				watched_at: Stamp | null
				watched_at_precision: string
				season_number: number
				episode_number: number
				origin: string
				pass: number
				import_id: string | null
				created_at: Stamp
			}
		>(
			"SELECT media_type,tmdb_id,watched_at,watched_at_precision,season_number,episode_number,origin,pass,import_id,created_at FROM doc.user_watch_log WHERE user_id=?",
		),
		read<{ tmdb_id: number; season_number: number; episode_number: number }>(
			"SELECT tmdb_id,season_number,episode_number FROM doc.user_episode_score WHERE user_id=? AND scope IN ('season','episode')",
		),
		read<Key & { state: string }>(
			"SELECT media_type,tmdb_id,state FROM doc.user_watch_state WHERE user_id=?",
		),
		read<Key & { created_at: Stamp }>(
			"SELECT media_type,tmdb_id,created_at FROM doc.user_wishlist WHERE user_id=?",
		),
		getUserSettings({ userId: user }),
		read<Key & { source: string; kind: string; episode_number: number }>(
			"SELECT i.media_type,i.tmdb_id,i.kind,i.episode_number,b.source FROM doc.user_import_item i JOIN doc.user_import b ON b.id=i.import_id WHERE i.user_id=? AND i.apply_state IN ('added','updated') AND b.confirmed_at IS NOT NULL AND i.tmdb_id IS NOT NULL",
		),
	])
	const actions = events.map((e) => JSON.parse(e.payload) as Event)
	const localDay = calendarFor(actions)
	const changes = actions.filter(
		(a) => a.kind === "feature" && (a.country !== undefined || a.services !== undefined),
	)
	const current = {
		country: settings.country_default ?? "",
		services: serviceIds(settings.streaming_providers_default),
	}
	const countries = [
		...new Set(
			[current.country, ...changes.flatMap((a) => [a.country, a.priorCountry])].filter(
				(c): c is string => !!c,
			),
		),
	]
	const services = [
		...new Set([
			...current.services,
			...changes.flatMap((a) => [...(a.services ?? []), ...(a.priorServices ?? [])]),
		]),
	]
	const classified = classify(actions)
	const pending = classified.filter((_, i) => !events[i].processed_at)
	if (
		minuteStillOpen(
			pending.map((r) => r.at),
			Date.now(),
		)
	)
		return null
	const quiet = pending.some((r) => r.quiet)
	const bulk = new Set(
		pending
			.filter((r) => r.quiet && !r.imported && r.source !== "undo")
			.map((r) => Math.floor(r.at / 60000)),
	)
	// Imports and bulk writes count toward steps without a moment (README, imports); the tracking-path credits below
	// read only the member's own live actions and watches.
	const quietWatches = new Set(
		classified.filter((e) => e.quiet && e.watch).map((e) => e.type + ":" + e.id + ":" + e.at),
	)
	for (const e of classified) {
		if (
			e.quiet ||
			!e.kind ||
			e.kind === "open" ||
			e.kind === "feature" ||
			e.kind === "fix" ||
			e.kind === "call"
		)
			continue
		const t = title(e.type + ":" + e.id)
		;(t.actions ??= []).push(e)
	}
	const first = new Map<string, Event>()
	for (const e of actions) {
		if (e.source === "undo" || e.part || !e.score) continue
		const k = e.type + ":" + e.id
		if (!first.has(k)) first.set(k, e)
	}
	for (const r of scores) {
		const t = title(key(r))
		t.at = ms(r.created_at)
		t.score = r.score
		t.review = (r.review?.trim().length ?? 0) >= 60
	}
	for (const [k, e] of first) {
		const t = title(k)
		if (e.previous && t.at && t.at < e.at) continue
		Object.assign(t, {
			score: e.score,
			at: e.at,
			source: e.source,
			previous: e.previous,
			seen: e.seen,
			match: e.match,
			gw: e.gw,
			maxVotes: e.maxVotes,
			sources: e.sources,
		})
	}
	for (const r of watches) {
		const t = title(key(r))
		;(t.watches ??= []).push({
			s: r.season_number,
			e: r.episode_number,
			day:
				r.watched_at == null
					? null
					: r.watched_at_precision === "day"
						? day(r.watched_at)
						: localDay(ms(r.watched_at)),
			pass: r.pass,
			source: r.origin,
			watchedAt: r.watched_at == null ? undefined : ms(r.watched_at),
			at: ms(r.created_at),
			quiet:
				r.origin === "import" ||
				r.import_id != null ||
				quietWatches.has(key(r) + ":" + ms(r.created_at)),
		})
	}
	for (const r of parts) {
		const t = title("show:" + r.tmdb_id)
		;(t.parts ??= []).push(r.season_number + ":" + (r.episode_number ?? 0))
	}
	for (const r of states) if (titles.has(key(r))) title(key(r)).state = r.state
	for (const r of wishes) if (titles.has(key(r))) title(key(r)).wish = ms(r.created_at)
	const taste = await loadTaste({ kind: "member", userId: user })
	for (const type of ["movie", "show"]) {
		const ids = [...titles.keys()]
			.filter((k) => k.startsWith(type + ":"))
			.map((k) => Number(k.split(":")[1]))
		for (let i = 0; i < ids.length; i += 400) {
			const batch = ids.slice(i, i + 400)
			const marks = batch.map(() => "?").join(",")
			const columns =
				type === "movie" ? [...voteColumns, "letterboxd_user_score_rating_count"] : voteColumns
			const facts = await query<Fact & Record<string, number>>(
				`SELECT tmdb_id,release_year,${type === "movie" ? "runtime," : ""}status,genres,production_country_codes,original_language_code,tropes,goodwatch_overall_score_normalized_percent AS gw,${columns.join(",")} FROM doc."${type}" WHERE tmdb_id IN (${marks}) LIMIT 400`,
				batch,
			)
			for (const f of facts) {
				const t = title(type + ":" + f.tmdb_id)
				const id = point(type, f.tmdb_id),
					index = snapshot.rowOf(id)
				Object.assign(t, {
					year: f.release_year,
					runtime: f.runtime,
					ended: ["ended", "canceled"].includes(f.status?.toLowerCase()),
					genres: f.genres,
					countries: f.production_country_codes,
					language: f.original_language_code,
					tropes: f.tropes,
					moods: snapshot.facts(id)?.moods,
					themes: mask(snapshot.columns.themes[index]),
					styles: mask(snapshot.columns.styles[index]),
				})
				if (!t.source) {
					t.match = taste.match([id])[0]
					t.gw = f.gw
					Object.assign(t, votes(columns.map((c) => f[c])))
				}
			}
			for (const r of await query<{ media_tmdb_id: number; program_key: string }>(
				`SELECT media_tmdb_id,program_key FROM doc.award_title_result WHERE media_type=? AND has_win=true AND media_tmdb_id IN (${marks}) LIMIT 100000`,
				[type, ...batch],
			)) {
				const t = title(type + ":" + r.media_tmdb_id)
				;(t.awards ??= []).push(r.program_key)
			}
			if (services.length && countries.length) {
				for (const r of await query<{
					media_tmdb_id: number
					appeared_on: Stamp
					country_code: string
					streaming_service_id: number
				}>(
					`SELECT media_tmdb_id,appeared_on,country_code,streaming_service_id FROM doc.availability_history WHERE media_type=? AND country_code IN (${countries.map(() => "?")}) AND streaming_service_id IN (${services.map(() => "?")}) AND media_tmdb_id IN (${marks}) AND appeared_on IS NOT NULL LIMIT 100000`,
					[type, ...countries, ...services, ...batch],
				)) {
					const t = title(type + ":" + r.media_tmdb_id)
					if (
						t.watches?.some((w) => {
							if (w.day !== localDay(ms(r.appeared_on))) return false
							const prefs = preferencesAt(changes, w.watchedAt ?? w.day * DAY, current)
							return (
								prefs.country === r.country_code && prefs.services.includes(r.streaming_service_id)
							)
						})
					)
						t.dayOne = true
				}
			}
			if (type === "show")
				for (const e of await query<{
					show_id: number
					season_number: number
					episode_number: number
					air_date: Stamp
				}>(
					`SELECT show_id,season_number,episode_number,air_date FROM doc.episode WHERE show_id IN (${marks}) AND season_number>0 AND removed_at IS NULL AND air_date<=CURRENT_TIMESTAMP ORDER BY season_number,episode_number LIMIT 1000000`,
					batch,
				)) {
					const t = title("show:" + e.show_id)
					;(t.episodes ??= []).push({
						s: e.season_number,
						e: e.episode_number,
						day: day(e.air_date),
					})
				}
		}
	}
	const counts = evaluate(
		[...titles.values()].sort((a, b) => a.at - b.at),
		joined,
		Date.now(),
		localDay,
	)
	// Resolve after the minute closes so even a fast click followed by a score sees the indexed open.
	const eligible = classified.filter((a) => !a.quiet)
	const linked = linkSelections(
		aiSelections(eligible).map((r) =>
			r.source === "history-press" ? (historyOpen(eligible, r.token!, r.at) ?? r) : r,
		),
	)
	const pendingIds = new Map(actions.map((a, i) => [receipt(a), events[i]]))
	const evidence: Change[] = []
	for (const row of linked) {
		const t = titles.get(row.type + ":" + row.id)
		if (!t) continue
		if (row.watch) {
			if (!t.watches?.some((w) => w.at === row.at)) continue
			row.firstWatch = !t.watches.some((w) => w.at != null && w.at < row.at)
		} else if (t.at !== row.at) continue
		const stored = pendingIds.get(receipt(row))
		if (stored && !stored.processed_at && !JSON.parse(stored.payload).selection)
			await execute("UPDATE doc.user_badge_activity SET payload=? WHERE user_id=? AND event_id=?", [
				JSON.stringify({ ...JSON.parse(stored.payload), selection: row.selection }),
				user,
				stored.event_id,
			])
		evidence.push(row)
	}
	// Recheck blocks and the original follow before awarding new discovery steps.
	const community = evidence.some(
		(r) => r.selection?.source === "pulse" || r.selection?.source === "following",
	)
		? {
				hidden: await hiddenFrom(user),
				following: await followTimes(user),
			}
		: undefined
	// Journal rows from before these counters shipped (MCP and Discord scores) mustn't show as New.
	const processed = new Set<Change>(classified.filter((_, i) => events[i].processed_at))
	const counted = (r: Change) => processed.has(r) || !!pendingIds.get(receipt(r))?.processed_at
	Object.assign(
		counts,
		creditSince((r, l) => aiCounts(r, l, localDay), eligible, evidence, counted),
		creditSince(discordCounts, eligible, evidence, counted),
		creditSince(roomCounts, eligible, evidence, counted),
		await goodCalls(user, actions, pending),
		discoveryCounts(
			evidence,
			eligible,
			(at) => preferencesAt(changes, at, current).services,
			community,
		),
		featureCounts(eligible, [...titles.values()]),
	)
	const put = (id: string, n: number | boolean) => {
		counts[id] = { have: Number(n), titles: [] }
	}
	// A third member can unlock the owner's step without the owner returning to the site.
	for (const guild of new Set(
		pending.filter((r) => !r.quiet && r.source === "discord-use").map((r) => r.type),
	)) {
		const [owner] = await query<{ user_id: string }>(
			"SELECT user_id FROM doc.user_badge_activity WHERE event_id=? LIMIT 1",
			[receipt(setupRecord(guild, 0))],
		)
		if (owner && owner.user_id !== user) schedule(owner.user_id)
	}
	let servers = 0
	for (const setup of eligible.filter((e) => e.source === "discord-setup")) {
		const [uses] = await query<{ n: number }>(
			"SELECT count(DISTINCT user_id) AS n FROM doc.user_badge_activity WHERE kind='feature' AND event_id LIKE ? AND user_id<>? AND logged_at>? AND by_import=false AND processed_at IS NOT NULL",
			['["discord-use","' + setup.token + '",%', user, new Date(setup.at)],
		)
		if (Number(uses.n) >= 3) servers++
	}
	put("apps-server-host", servers)
	put(
		"apps-yours-to-keep",
		eligible.some((r) => r.kind === "feature" && r.source === "export"),
	)
	put("milestone-first-hundred", early)
	put(
		"feature-ready-to-stream",
		!!(settings.country_default && settings.streaming_providers_default),
	)
	const useful = imports.filter(
		(i) => !i.kind || ["rating", "watch", "episode", "episode_rating", "watched"].includes(i.kind),
	)
	const from = (sources: string[]) =>
		new Set(useful.filter((i) => sources.includes(i.source)).map(key)).size
	put("apps-movie-memories", new Set(useful.map(key)).size >= 10)
	put(
		"apps-show-memories",
		new Set(imports.filter((i) => i.episode_number != null).map(key)).size >= 5,
	)
	put("apps-home-library", from(["plex"]) >= 10)
	put("apps-anime-memories", from(["myanimelist", "kitsu"]) >= 10)
	put("apps-all-together", new Set(useful.map((i) => i.source)).size)
	const lists = await read<{ id: string; items: Key[]; remixed_from: string; prompt_id: string }>(
		"SELECT id,items,remixed_from,prompt_id FROM doc.user_list WHERE user_id=? AND deleted_at IS NULL ORDER BY created_at",
	)
	put("lists-top-5", lists.filter((l) => l.items.length === 5).length)
	const used = new Set<string>(),
		prompts = new Set<string>()
	let remixes = 0
	for (const l of lists) {
		const keys = l.items.map(key)
		if (
			l.prompt_id &&
			[
				"all-time",
				"scifi-shows",
				"comfort",
				"wrecked",
				"scared",
				"binge",
				"animated",
				"date-night",
			].includes(l.prompt_id) &&
			keys.filter((k) => !used.has(k)).length >= 3
		)
			prompts.add(l.prompt_id)
		keys.forEach((k) => used.add(k))
		if (l.remixed_from) {
			const [original] = await query<{ items: Key[]; user_id: string }>(
				"SELECT items,user_id FROM doc.user_list WHERE id=?",
				[l.remixed_from],
			)
			if (
				original &&
				original.user_id !== user &&
				keys.filter((k) => !original.items.map(key).includes(k)).length >= 2
			)
				remixes++
		}
	}
	put("lists-your-own-take", remixes)
	put("lists-many-subjects", prompts.size)
	const remixers = await read<{ n: number }>(
		"SELECT count(DISTINCT b.user_id) AS n FROM doc.user_list a JOIN doc.user_list b ON a.id=b.remixed_from WHERE a.user_id=? AND b.user_id<>a.user_id AND b.deleted_at IS NULL AND b.visibility='public' GROUP BY a.id",
	)
	put("milestone-remix-favorite", Math.max(0, ...remixers.map((r) => Number(r.n))))
	const fixes = await read<CorrectionFact>(
		"SELECT entity_kind,tmdb_id,target,field,status,report_id,updated_at FROM doc.catalog_correction WHERE member_id=? AND status='live'",
	)
	Object.assign(counts, fixCounts(fixes, actions))
	// Coming for you: the title's First review chip, claimed when the review went live with a score (#826). Claims
	// exist only from this tracking's launch, so nothing older is guessed; a deleted review keeps what it earned.
	// Unreadable claims leave it for the next count; the member's other badges still count.
	const firsts = await comingForYou(user)
	if (firsts)
		counts["community-coming-for-you"] = {
			have: firsts.length,
			titles: firsts.slice(-5).reverse().map(key),
		}
	// The conversation badges (#827): replies and reactions since this tracking launched.
	const talk = await loadTalkFacts(
		user,
		new Map(scores.map((r) => [key(r), Number(r.score)])),
		(k) => {
			const t = titles.get(k)
			return (t?.score ?? 0) >= 8 && t?.maxVotes != null && t.maxVotes > 0 && t.maxVotes < 10000
		},
	)
	if (talk) Object.assign(counts, talkCounts(talk))
	if (pending.length) await scheduleInviter(user)
	for (const [id, n] of Object.entries(await growthCounts(user, verifiedSince))) put(id, n)
	const incoming = await read<{ follower_id: string; created_at: Stamp }>(
		"SELECT follower_id,created_at FROM doc.user_follow WHERE followee_id=?",
	)
	if (incoming.length) {
		const hidden = community?.hidden ?? (await hiddenFrom(user))
		const mutual = community?.following ?? (await followTimes(user))
		const edges = []
		let roomFriends = 0
		for (const r of incoming) {
			const id = r.follower_id
			if (hidden.has(id)) continue
			const edge = { since: ms(r.created_at), mutual: mutual.get(id), eligible: true }
			const [activity] = await query<{ n: number; last_at: Stamp }>(
				"SELECT count(*) AS n,max(updated_at) AS last_at FROM doc.user_score WHERE user_id=? AND score IS NOT NULL",
				[id],
			)
			edge.eligible = Number(activity.n) >= 10 && !!(await verifiedSince(id))
			if (
				edge.eligible &&
				edge.mutual &&
				sharedBefore(eligible, id, Math.max(edge.since, edge.mutual))
			)
				roomFriends++
			const match = edge.mutual ? await getMemberMatch(user, id) : null
			edges.push({
				...edge,
				active: ms(activity.last_at) > Date.now() - 90 * DAY,
				...(match && "percent" in match ? { ...match, similar: match.percent >= 60 } : {}),
			})
		}
		put("apps-room-friends", roomFriends)
		for (const [id, n] of Object.entries(friendships(edges, Date.now()))) put(id, n)
	}
	return {
		counts,
		quiet,
		bulk,
		// Community activity in the pending rows, now that their minute has closed and bulk classification is final.
		events: drainEvents(pending),
		active:
			[...scores, ...watches].some((r) => ms(r.created_at) > Date.now() - 90 * DAY) ||
			actions.some((r) => r.at > Date.now() - 90 * DAY),
	}
}
