// The recap page's data: a member's year, frozen on first open, then filtered for the viewer on every view.
//
// Storage: the first result for a year is kept in the member's `user_setting` row `recap:<year>` and never recomputed,
// so /u/:handle/recap/2026 stays the same. Only a deployed production server stores it (NODE_ENV production and
// Coolify's SOURCE_COMMIT, deployed.server.ts): a local run against the production .env computes in memory only. A
// local run (NODE_ENV not production) also previews the current year before January 1, never stored.
import { amountWords } from "~/domain/badge-progress"
import { badges, ladder } from "~/domain/badges"
import { finishes } from "~/domain/hand-counted"
import { type MoodKey, moodsOf as titleMoods } from "~/domain/moods"
import { type ProfileViewer, canSee } from "~/domain/profile"
import { present } from "~/server/badges/view"
import { point } from "~/server/badges/journal.server"
import { hiddenFrom } from "~/server/community/block.server"
import { followingIds } from "~/server/community/follow.server"
import { episodeMinutes } from "~/server/profile/library.server"
import { loadProfileShell } from "~/server/profile/page.server"
import { getProfileSettings } from "~/server/profile/settings.server"
import { getProfileByUserId } from "~/server/share-lists/view.server"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { loadTaste } from "~/server/taste/index.server"
import { getMemberMatch } from "~/server/taste/member-match.server"
import { isDeployed } from "~/server/deployed.server"
import { type Stamp, type TitleRow, airedEpisodes, ms, rowKey } from "~/server/member-rows.server"
import { query, upsert } from "~/utils/crate"
import { titlePath } from "~/utils/helpers"
import { parseTitleKey, titleKey } from "~/utils/title-key"
import { firstSentence, tropeCandidates } from "./fun-facts"
import {
	type People,
	type RecapCard,
	type RecapData,
	type RecapPageCard,
	RECAP_VERSION,
	type TitleFact,
	buildRecap,
	mostScoredTogether,
	recapFor,
	recapOpen,
	recapReadable,
	recapWatches,
} from "./model"

const settingKey = (year: number) => "recap:" + year
/** People followed whose match is worked out for the people card, most recent follows first. */
const PEOPLE_LIMIT = 200

const notFound = () =>
	new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } })

async function factsOf(keys: string[]) {
	const facts = new Map<string, TitleFact & { runtime: number | null }>()
	for (const type of ["movie", "show"] as const) {
		const ids = [
			...new Set(keys.filter((k) => k.startsWith(type + ":")).map((k) => Number(k.split(":")[1]))),
		]
		for (let i = 0; i < ids.length; i += 400) {
			const batch = ids.slice(i, i + 400)
			const rows = await query<{
				tmdb_id: number
				release_year: number | null
				genres: string[] | null
				production_country_codes: string[] | null
				runtime?: number | null
			}>(
				`SELECT tmdb_id,release_year,genres,production_country_codes${type === "movie" ? ",runtime" : ""} FROM doc."${type}" WHERE tmdb_id IN (${batch.map(() => "?")}) LIMIT 400`,
				batch,
			)
			for (const r of rows)
				facts.set(type + ":" + r.tmdb_id, {
					year: r.release_year,
					genres: r.genres ?? [],
					countries: r.production_country_codes ?? [],
					runtime: r.runtime ?? null,
				})
		}
	}
	return facts
}

type MoreFacts = Pick<
	TitleFact,
	| "runtime"
	| "language"
	| "everyone"
	| "everyoneVotes"
	| "critics"
	| "audience"
	| "criticReviews"
	| "audienceVotes"
	| "imdbVotes"
	| "released"
	| "anime"
	| "moods"
	| "episodes"
>

/** The fun facts' catalog facts (fun-facts.ts), read only for the year's titles: the moods need each title analysis. */
async function moreFactsOf(keys: string[]) {
	const out = new Map<string, MoreFacts>()
	for (const type of ["movie", "show"] as const) {
		const ids = [
			...new Set(keys.filter((k) => k.startsWith(type + ":")).map((k) => Number(k.split(":")[1]))),
		]
		for (let i = 0; i < ids.length; i += 200) {
			const batch = ids.slice(i, i + 200)
			const rows = await query<{
				tmdb_id: number
				released: Stamp | null
				runtime: number | null
				language: string | null
				everyone: number | null
				everyone_votes: number | null
				critics: number | null
				audience: number | null
				critic_reviews: number | null
				audience_votes: number | null
				imdb_votes: number | null
				is_anime: boolean | null
				episodes: number | null
				genres: string[] | null
				fingerprint_scores: Record<string, number | null> | null
			}>(
				`SELECT tmdb_id,${type === "movie" ? "release_date" : "first_air_date"} AS released,${type === "movie" ? "runtime" : "NULL"} AS runtime,original_language_code AS language,goodwatch_overall_score_normalized_percent AS everyone,goodwatch_overall_score_voting_count AS everyone_votes,goodwatch_official_score_normalized_percent AS critics,goodwatch_user_score_normalized_percent AS audience,goodwatch_official_score_review_count AS critic_reviews,goodwatch_user_score_rating_count AS audience_votes,imdb_user_score_rating_count AS imdb_votes,is_anime,${type === "show" ? "number_of_episodes" : "NULL"} AS episodes,genres,fingerprint_scores FROM doc."${type}" WHERE tmdb_id IN (${batch.map(() => "?")}) LIMIT 200`,
				batch,
			)
			for (const r of rows)
				out.set(type + ":" + r.tmdb_id, {
					released: r.released == null ? null : ms(r.released),
					runtime: r.runtime,
					language: r.language,
					everyone: r.everyone,
					everyoneVotes: r.everyone_votes,
					critics: r.critics,
					audience: r.audience,
					criticReviews: r.critic_reviews,
					audienceVotes: r.audience_votes,
					imdbVotes: r.imdb_votes,
					anime: !!r.is_anime,
					moods: titleMoods(r.fingerprint_scores, r.genres) as MoodKey[],
					episodes: r.episodes,
				})
		}
	}
	return out
}

/** The catalog-wide trope counts are read again after a day. */
const TROPE_COUNTS_MS = 24 * 60 * 60 * 1000
/** Counting every trope of the catalog takes about a minute on production: far past the usual query deadline. */
const TROPE_COUNTS_TIMEOUT_MS = 180_000
/**
 * How many catalog titles carry tropes, and how many carry each trope: two aggregate statements (one per title table),
 * read once per process and kept for a day. Recaps that ask while it is being read wait for the same read; a failed
 * read is forgotten, so the next recap asks again.
 */
let tropeCatalog: {
	at: number
	counts: Promise<{ titles: number; byTrope: Map<string, number> }>
} | null = null
function tropeCounts() {
	if (tropeCatalog && Date.now() - tropeCatalog.at < TROPE_COUNTS_MS) return tropeCatalog.counts
	const counts = (async () => {
		const tables = await Promise.all(
			(["movie", "show"] as const).map((type) =>
				Promise.all([
					query<{ n: number }>(
						`SELECT count(*) AS n FROM doc."${type}" WHERE array_length(tropes,1)>0`,
						[],
						{
							timeoutMs: TROPE_COUNTS_TIMEOUT_MS,
						},
					),
					query<{ t: string; n: number }>(
						`SELECT t, count(*) AS n FROM (SELECT unnest(tropes) AS t FROM doc."${type}") x GROUP BY t LIMIT 1000000`,
						[],
						{ timeoutMs: TROPE_COUNTS_TIMEOUT_MS },
					),
				]),
			),
		)
		const byTrope = new Map<string, number>()
		let titles = 0
		for (const [[total], rows] of tables) {
			titles += Number(total?.n ?? 0)
			for (const r of rows) byTrope.set(r.t, (byTrope.get(r.t) ?? 0) + Number(r.n))
		}
		return { titles, byTrope }
	})()
	const entry = { at: Date.now(), counts }
	tropeCatalog = entry
	counts.catch(() => {
		if (tropeCatalog === entry) tropeCatalog = null
	})
	return counts
}

/** Tropes of the year's 8+ titles, and the catalog share of every trope on 3+ of them. */
async function tropesOf(scores: { key: string; score: number }[]) {
	const loved = [...new Set(scores.filter((s) => s.score >= 8).map((s) => s.key))]
	const byTitle = new Map<string, string[]>()
	for (const type of ["movie", "show"] as const) {
		const ids = loved.filter((k) => k.startsWith(type + ":")).map((k) => Number(k.split(":")[1]))
		for (let i = 0; i < ids.length; i += 200) {
			const batch = ids.slice(i, i + 200)
			const rows = await query<{ tmdb_id: number; tropes: string[] | null }>(
				`SELECT tmdb_id,tropes FROM doc."${type}" WHERE tmdb_id IN (${batch.map(() => "?")}) LIMIT 200`,
				batch,
			)
			for (const r of rows) if (r.tropes?.length) byTitle.set(type + ":" + r.tmdb_id, r.tropes)
		}
	}
	const candidates = tropeCandidates(scores, byTitle)
	const share = new Map<string, number>()
	if (!candidates.length) return { byTitle, share }
	const { titles, byTrope } = await tropeCounts()
	for (const t of candidates) {
		const n = byTrope.get(t)
		if (n && titles) share.set(t, n / titles)
	}
	return { byTitle, share }
}

/** Whether a member shares their scores with members. */
async function sharesScores(userId: string) {
	return canSee((await getProfileSettings(userId)).visibility, "scores", "member")
}

/** The person you follow with the closest taste, and the title most of you scored in the year. */
async function peopleOf(userId: string, year: number, mine: Set<string>): Promise<People | null> {
	const [follows, hidden] = await Promise.all([followingIds(userId), hiddenFrom(userId)])
	const candidates = [...follows].filter((id) => !hidden.has(id)).slice(0, PEOPLE_LIMIT)
	if (!candidates.length) return { kind: "solo" }
	const open = (
		await Promise.all(candidates.map(async (id) => ((await sharesScores(id)) ? id : null)))
	).filter((id): id is string => !!id)
	let twin: { userId: string; percent: number; shared: number } | null = null
	for (const id of open) {
		const match = await getMemberMatch(userId, id).catch(() => null)
		if (match && "percent" in match && (!twin || match.percent > twin.percent))
			twin = { userId: id, percent: match.percent, shared: match.shared }
	}
	if (!twin) return null
	const marks = open.map(() => "?").join(",")
	const [scores, imported] = await Promise.all([
		query<TitleRow & { user_id: string; created_at: Stamp }>(
			`SELECT user_id,media_type,tmdb_id,created_at FROM doc.user_score WHERE user_id IN (${marks}) AND score IS NOT NULL AND created_at>=? AND created_at<? LIMIT 1000000`,
			[...open, new Date(Date.UTC(year, 0, 1)), new Date(Date.UTC(year + 1, 0, 1))],
		),
		query<TitleRow & { user_id: string }>(
			`SELECT i.user_id,i.media_type,i.tmdb_id FROM doc.user_import_item i JOIN doc.user_import b ON b.id=i.import_id WHERE i.user_id IN (${marks}) AND i.apply_state='added' AND b.confirmed_at IS NOT NULL AND i.tmdb_id IS NOT NULL LIMIT 1000000`,
			open,
		),
	])
	const together = mostScoredTogether(
		mine,
		scores.map((r) => ({ user: r.user_id, key: rowKey(r), at: ms(r.created_at) })),
		new Set(imported.map((r) => r.user_id + "|" + rowKey(r))),
	)
	return { kind: "twin", ...twin, together }
}

/** A member's recap for a year, counted from their rows now. */
export async function computeRecap(userId: string, year: number): Promise<RecapData> {
	const start = new Date(Date.UTC(year, 0, 1))
	const end = new Date(Date.UTC(year + 1, 0, 1))
	const read = <T extends {}>(sql: string, args: Date[] = []) =>
		query<T>(sql + " LIMIT 1000000", [userId, ...args])
	const [scores, imported, activity, watches, steps, country] = await Promise.all([
		read<TitleRow & { score: number; created_at: Stamp }>(
			"SELECT media_type,tmdb_id,score,created_at FROM doc.user_score WHERE user_id=? AND score IS NOT NULL",
		),
		read<TitleRow>(
			"SELECT i.media_type,i.tmdb_id FROM doc.user_import_item i JOIN doc.user_import b ON b.id=i.import_id WHERE i.user_id=? AND i.apply_state='added' AND b.confirmed_at IS NOT NULL AND i.tmdb_id IS NOT NULL",
		),
		read<{ payload: string }>(
			"SELECT payload FROM doc.user_badge_activity WHERE user_id=? AND kind='score' AND logged_at>=? AND logged_at<? ORDER BY logged_at",
			[start, end],
		),
		read<
			TitleRow & {
				season_number: number | null
				episode_number: number | null
				origin: string
				watched_at: Stamp | null
				created_at: Stamp
			}
		>(
			"SELECT media_type,tmdb_id,season_number,episode_number,origin,watched_at,created_at FROM doc.user_watch_log WHERE user_id=? AND origin<>'import'",
		),
		read<{
			badge: string
			step: number
			reached_at: Stamp
			seen_at: Stamp | null
			by_import: boolean
		}>(
			"SELECT badge,step,reached_at,seen_at,by_import FROM doc.user_badge_step WHERE user_id=? AND reached_at>=? AND reached_at<?",
			[start, end],
		),
		read<{ value: string }>(
			"SELECT value FROM doc.user_setting WHERE user_id=? AND key='country_default'",
		),
	])
	const rows = scores.map((r) => ({ key: rowKey(r), score: Number(r.score), at: ms(r.created_at) }))
	const inYear = rows.filter((r) => r.at >= +start && r.at < +end)
	const dated = watches.filter(
		(w) => w.watched_at != null && ms(w.watched_at) >= +start && ms(w.watched_at) < +end,
	)
	const base = await factsOf([
		...rows.map((r) => r.key),
		...dated.filter((w) => w.media_type === "movie").map(rowKey),
	])

	// The match when each title was first scored, from member activity; today's match for scores before it.
	const matches = new Map<string, number | null>()
	for (const e of activity) {
		try {
			const event = JSON.parse(e.payload) as {
				type: string
				id: number
				source?: string
				match?: number | null
			}
			const k = event.type + ":" + event.id
			if (event.source !== "undo" && !matches.has(k) && event.match != null)
				matches.set(k, event.match)
		} catch {}
	}
	const unknown = inYear.filter((r) => r.score >= 8 && !matches.has(r.key))
	if (unknown.length) {
		const taste = await loadTaste({ kind: "member", userId })
		const found = taste.match(
			unknown.map((r) => {
				const [type, id] = r.key.split(":")
				return point(type, Number(id))
			}),
		)
		unknown.forEach((r, i) => matches.set(r.key, found[i] ?? null))
	}

	const showIds = [...new Set(watches.filter((w) => w.media_type === "show").map((w) => w.tmdb_id))]
	const [episodes, perEpisode] = await Promise.all([
		airedEpisodes(showIds),
		episodeMinutes([
			...new Set(dated.filter((w) => w.media_type === "show").map((w) => w.tmdb_id)),
		]),
	])
	const finished = finishes(
		watches
			.filter((w) => w.media_type === "show" && w.season_number != null && w.episode_number != null)
			.map((w) => ({
				show: w.tmdb_id,
				s: Number(w.season_number),
				e: Number(w.episode_number),
				at: ms(w.created_at),
				origin: w.origin,
			})),
		episodes,
	).map((f) => ({ key: "show:" + f.show, at: f.at }))

	const yearKeys = [...new Set([...inYear.map((r) => r.key), ...finished.map((f) => f.key)])]
	const [more, tropes] = await Promise.all([moreFactsOf(yearKeys), tropesOf(inYear)])
	const facts = new Map<string, TitleFact>(base)
	for (const [key, extra] of more)
		facts.set(key, { ...(base.get(key) ?? { year: null, genres: [], countries: [] }), ...extra })

	return buildRecap({
		year,
		scores: rows,
		imported: new Set(imported.map(rowKey)),
		facts,
		matches,
		// Every year's watches: Again counts a rewatch of an earlier year's watch. Hours count the year's alone, the
		// only ones whose lengths are read.
		watches: recapWatches(
			watches.map((w) => ({
				key: rowKey(w),
				show: w.media_type === "show",
				season: w.season_number,
				episode: w.episode_number,
				origin: w.origin,
				at: w.watched_at == null ? null : ms(w.watched_at),
				minutes:
					w.media_type === "movie"
						? (facts.get(rowKey(w))?.runtime ?? 0)
						: (perEpisode.get(w.tmdb_id) ?? 40),
			})),
		),
		finished,
		steps: steps.map((s) => ({
			badge: s.badge,
			step: Number(s.step),
			at: ms(s.reached_at),
			byImport: !!s.by_import,
			// The launch reconciliation writes seen_at = reached_at; a step reached live is seen later or not yet.
			backfilled: s.seen_at != null && ms(s.seen_at) === ms(s.reached_at),
		})),
		people: await peopleOf(userId, year, new Set(inYear.map((r) => r.key))),
		home: country[0]?.value?.replace(/"/g, "").trim().toUpperCase() || null,
		tropes,
	})
}

async function storedRecap(userId: string, year: number): Promise<RecapData | null> {
	const [row] = await query<{ value: string }>(
		"SELECT value FROM user_setting WHERE user_id = ? AND key = ?",
		[userId, settingKey(year)],
	)
	if (!row) return null
	try {
		const data = JSON.parse(row.value) as RecapData
		return data?.v === RECAP_VERSION && data.year === year ? data : null
	} catch {
		return null
	}
}

/**
 * The frozen recap: the stored one, else counted now. Only the member's own first open (`store`) on a deployed server
 * stores it (first write wins), so a visitor or a link preview before then never fixes it.
 */
export async function frozenRecap(
	userId: string,
	year: number,
	store: boolean,
): Promise<RecapData> {
	const stored = await storedRecap(userId, year)
	if (stored) return stored
	const data = await computeRecap(userId, year)
	if (!store || !isDeployed()) return data
	await upsert({
		table: "user_setting",
		data: [{ user_id: userId, key: settingKey(year), value: JSON.stringify(data) }],
		conflictColumns: ["user_id", "key"],
		ignoreUpdate: true,
	})
	return (await storedRecap(userId, year)) ?? data
}

/** Whether the people card's person may show to this viewer, checked on every view. */
async function twinVisible(
	people: People | null,
	ownerId: string,
	viewerId: string | null,
	viewer: ProfileViewer,
) {
	if (people?.kind !== "twin") return false
	const [profile, settings, ownerHidden, viewerHidden] = await Promise.all([
		getProfileByUserId(people.userId),
		getProfileSettings(people.userId),
		hiddenFrom(ownerId),
		viewerId && viewerId !== ownerId ? hiddenFrom(viewerId) : new Set<string>(),
	])
	if (!profile?.handle || ownerHidden.has(people.userId) || viewerHidden.has(people.userId))
		return false
	return canSee(settings.visibility, "scores", viewer === "guest" ? "guest" : "member")
}

export type RecapTitle = {
	key: string
	title: string
	year: number | null
	poster: string | null
	href: string
}

export async function loadRecap(request: Request, handle: string, yearParam: string) {
	const year = Number(yearParam)
	const state = recapOpen(year, Date.now(), process.env.NODE_ENV !== "production")
	if (state === "closed" || String(year) !== yearParam) throw notFound()
	const loaded = await loadProfileShell(request, handle)
	if (loaded instanceof Response) throw loaded
	const { shell, ownerId, viewerId } = loaded
	if (!recapReadable(shell.viewer, shell.visibility)) throw notFound()
	const data =
		state === "open"
			? await frozenRecap(ownerId, year, shell.viewer === "owner")
			: await computeRecap(ownerId, year)
	const view = recapFor(data, {
		viewer: shell.viewer,
		visibility: shell.visibility,
		twinVisible: await twinVisible(data.people, ownerId, viewerId, shell.viewer),
	})
	if (!view) throw notFound()
	return {
		handle: shell.handle,
		year,
		preview: state === "preview",
		owner: shell.viewer === "owner",
		...(await displayed(view)),
	}
}

/** Titles, handles and badge marks for the cards a viewer may see, and nothing else. */
export async function displayed(view: { cards: RecapCard[]; canShare: boolean }) {
	const keys = new Set<string>()
	for (const c of view.cards) {
		if (c.kind === "genre") c.genre.keys.forEach((k) => keys.add(k))
		if (c.kind === "back") keys.add(c.back.oldest.key)
		if (c.kind === "surprise") keys.add(c.surprise.key)
		if (c.kind === "top" || c.kind === "share") c.top5.forEach((t) => keys.add(t.key))
		if (c.kind === "shows") c.keys.forEach((k) => keys.add(k))
		if (c.kind === "people" && c.people.kind === "twin" && c.people.together)
			keys.add(c.people.together.key)
		if (
			c.kind === "hotTake" ||
			c.kind === "fast" ||
			c.kind === "gem" ||
			c.kind === "onlyTen" ||
			c.kind === "centurion"
		)
			keys.add(c.fact.key)
		if (c.kind === "trope" || c.kind === "anime" || c.kind === "again")
			c.fact.keys.forEach((k) => keys.add(k))
		if (c.kind === "runtime") keys.add(c.fact.short.key).add(c.fact.long.key)
		if (c.kind === "critics") keys.add(c.fact.example.key)
		if (c.kind === "moods") c.fact.moods.forEach((m) => keys.add(m.title))
	}
	const asKey = (k: string) => {
		const [type, id] = k.split(":")
		return titleKey(type === "show" ? "show" : "movie", Number(id))
	}
	const display = await titleDisplays([...keys].map(asKey))
	const titles: Record<string, RecapTitle> = {}
	for (const k of keys) {
		const d = display.get(asKey(k))
		if (!d) continue
		const { mediaType, tmdbId } = parseTitleKey(asKey(k))
		titles[k] = {
			key: k,
			title: d.title,
			year: d.year,
			poster: d.poster,
			href: titlePath(mediaType, tmdbId, d.title),
		}
	}
	let twin: { handle: string } | null = null
	const marks = []
	for (const c of view.cards) {
		if (c.kind === "people" && c.people.kind === "twin")
			twin = { handle: (await getProfileByUserId(c.people.userId))?.handle ?? "" }
		if (c.kind === "badges")
			for (const s of c.badges) {
				const b = badges.find((b) => b.id === s.badge)
				if (!b) continue
				const goal = ladder(b, s.step)[s.step - 1]?.goal ?? s.step
				marks.push({
					...present(b, s.step, 0, 0, false),
					titles: [] as { name: string; href: string }[],
					following: [] as string[],
					rarity: [] as string[],
					stepText: b.unit ? amountWords(b.unit, goal) : "Earned",
				})
			}
	}
	const trope = view.cards.find((c) => c.kind === "trope")
	const [about] =
		trope?.kind === "trope"
			? await query<{ description: string | null }>(
					"SELECT description FROM doc.trope_catalog WHERE name = ? LIMIT 1",
					[trope.fact.name],
				)
			: []
	// The person's internal id stays on the server; the page names them by handle.
	const cards = view.cards.map((c): RecapPageCard => {
		if (c.kind === "trope") return { ...c, about: firstSentence(about?.description ?? "") }
		if (c.kind !== "people" || c.people.kind !== "twin") return c
		const { userId: _userId, ...people } = c.people
		return { ...c, people }
	})
	return { cards, canShare: view.canShare, titles, twin, marks }
}
