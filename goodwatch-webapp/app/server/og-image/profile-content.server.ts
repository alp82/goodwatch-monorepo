// What the profile cards (/u/<handle>, /u/<handle>/<tab> and /u/<handle>/stats/<view>) show, as a signed-out visitor
// sees the profile: the same shell, tab loaders and portrait views the pages use, so a hidden part never reaches a
// card. A tab or view whose part is hidden or empty gets the main card. No counts and no viewer type (owner decision,
// 2026-10-23).
import sharp from "sharp"
import { type ProfileShell, seesPart } from "~/domain/profile"
import { googleAvatarPath } from "~/server/profile/google-photo"
import { readProviderAvatar } from "~/server/profile/provider-avatar.server"
import { readAvatar } from "~/server/profile/avatar.server"
import {
	loadProfileLists,
	loadProfileScores,
	loadProfileSeen,
	loadProfileShell,
	loadProfileShows,
	loadProfileWishlist,
} from "~/server/profile/page.server"
import { getProfilePortrait } from "~/server/profile/portrait.server"
import { getProfileSettings } from "~/server/profile/settings.server"
import { getTasteStats } from "~/server/profile/taste-stats.server"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { titleKey } from "~/utils/title-key"
import { familyOf } from "~/server/taste-portrait/families.server"
import type { PortraitTitle } from "~/server/taste-portrait/view"
import { AVATAR_GRADIENTS } from "~/ui/account/AccountAvatar"
import { PROFILE_CARD_COPY } from "~/ui/og-image/copy"
import {
	type CardAttribute,
	type CardPerson,
	type OgProfileContent,
	type OgProfileEveryoneContent,
	type OgProfileSidesContent,
	type OgProfileTabContent,
	type ProfileCardTab,
	type ProfileCardView,
	everyoneTakes,
	mediumWord,
	peakDecade,
	pickAttributes,
	pullWords,
	scoresLine,
	sidesPair,
	contrastHalf,
	pickProfileCard,
	type OgTasteContrastContent,
} from "~/ui/og-image/profile-card-model"
import { parsePairCode } from "~/domain/taste-invite"

const poster = (path: string | null | undefined) =>
	path ? (path.startsWith("http") ? path : `https://image.tmdb.org/t/p/w342${path}`) : null

/** The photo as a JPEG data URI: satori can't decode the WebP it's stored as. */
async function photoDataUri(userId: string, provider: boolean): Promise<string | null> {
	const photo = provider ? await readProviderAvatar(userId) : await readAvatar(userId)
	if (!photo) return null
	const jpeg = await sharp(photo.data).jpeg({ quality: 85 }).toBuffer()
	return `data:image/jpeg;base64,${jpeg.toString("base64")}`
}

interface Loaded {
	ownerId: string
	shell: ProfileShell
	person: CardPerson
}

async function loadGuestView(handle: string): Promise<Loaded | null> {
	// No cookie: the profile as a signed-out visitor sees it.
	const loaded = await loadProfileShell(
		new Request(`https://goodwatch.app/u/${handle}`),
		handle,
	).catch((error) => {
		if (error instanceof Response) return null // 404
		throw error
	})
	if (!loaded || loaded instanceof Response) return null
	const { ownerId, shell } = loaded
	const settings = await getProfileSettings(ownerId)
	const gradient = AVATAR_GRADIENTS[shell.avatar.color] ?? AVATAR_GRADIENTS.amber
	const avatar =
		shell.avatar.url &&
		(settings.avatar.kind === "photo" || shell.avatar.url === googleAvatarPath(shell.handle))
			? await photoDataUri(ownerId, settings.avatar.kind === "provider").catch(() => null)
			: shell.avatar.url
	return {
		ownerId,
		shell,
		person: {
			handle: shell.handle,
			avatar,
			avatarColors: [gradient.from, gradient.to, gradient.ink],
		},
	}
}

/** The fingerprint as the print draws it, or null when the taste is hidden or not formed. */
async function printOf({ ownerId, shell }: Loaded): Promise<CardAttribute[] | null> {
	if (!seesPart(shell, "taste")) return null
	const view = await getProfilePortrait(ownerId, "fingerprint").catch(() => null)
	if (!view || view.status !== "ready" || !view.attributes.length) return null
	return view.attributes.map((a) => ({
		key: a.key,
		label: a.label,
		family: a.family,
		edge: a.edge,
	}))
}

async function mainCard(view: Loaded): Promise<OgProfileContent> {
	const print = await printOf(view)
	const favorites = print
		? []
		: (await loadProfileScores(view.ownerId, view.shell)).tiers
				.filter((t) => t.score >= 9)
				.flatMap((t) => t.titles)
				.map((t) => poster(t.poster))
				.filter(Boolean)
				.slice(0, 6)
	return {
		kind: "profile",
		...view.person,
		print,
		picks: print ? pickAttributes(print) : [],
		posters: favorites,
	}
}

async function tabCard(view: Loaded, tab: ProfileCardTab): Promise<OgProfileTabContent | null> {
	const { ownerId, shell } = view
	const base = {
		kind: "profile-tab" as const,
		...view.person,
		title: PROFILE_CARD_COPY.tabs[tab],
	}
	switch (tab) {
		case "scores": {
			const line = scoresLine(shell.spread)
			if (!line) return null
			const { tiers } = await loadProfileScores(ownerId, shell)
			const best = tiers.filter((t) => t.score >= 9).flatMap((t) => t.titles)
			return {
				...base,
				line,
				visual: {
					type: "scores",
					spread: shell.spread,
					posters: best.slice(0, 6).map((t) => poster(t.poster)),
				},
			}
		}
		case "seen": {
			const { titles } = await loadProfileSeen(ownerId, shell)
			if (!titles.length || !shell.counts.seen) return null
			const movies = shell.counts.seenMovies / shell.counts.seen
			// The decade comes from the Stats tab's numbers (their rated titles).
			const stats = await getTasteStats(ownerId).catch(() => null)
			return {
				...base,
				line: PROFILE_CARD_COPY.seenLine(mediumWord(movies), peakDecade(stats?.eras.decades ?? [])),
				visual: {
					type: "posters",
					kicker: null,
					posters: titles.slice(0, 12).map((t) => poster(t.poster)),
					split: [
						{ name: PROFILE_CARD_COPY.movies, share: movies, color: "#fbbf24" },
						{
							name: PROFILE_CARD_COPY.shows,
							share: 1 - movies,
							color: "#38bdf8",
						},
					],
				},
			}
		}
		case "wishlist": {
			const { titles } = await loadProfileWishlist(ownerId, shell)
			if (!titles.length) return null
			return {
				...base,
				line: PROFILE_CARD_COPY.wishlistLine,
				visual: {
					type: "posters",
					kicker: PROFILE_CARD_COPY.latestAdditions,
					posters: titles.slice(0, 12).map((t) => poster(t.poster)),
					split: null,
				},
			}
		}
		case "shows": {
			const { groups } = await loadProfileShows(ownerId, shell)
			const group = groups.find((g) => g.group === "continue") ?? groups[0]
			if (!group?.shows.length) return null
			return {
				...base,
				line:
					group.group === "continue"
						? PROFILE_CARD_COPY.watchingLine
						: PROFILE_CARD_COPY.followingLine,
				visual: {
					type: "shows",
					shows: group.shows.slice(0, 6).map((s) => ({
						poster: poster(s.poster),
						progress: s.airedEpisodes ? Math.min(1, s.watchedEpisodes / s.airedEpisodes) : 0,
					})),
				},
			}
		}
		case "lists": {
			const { lists } = await loadProfileLists(ownerId, shell)
			const shown = lists.filter((l) => l.items.length).slice(0, 2)
			if (!shown.length) return null
			return {
				...base,
				line: shown.map((l) => l.title).join(" · "),
				visual: {
					type: "lists",
					lists: shown.map((l) => ({
						title: l.title,
						posters: l.items.map((i) => poster(i.poster)),
					})),
				},
			}
		}
		case "stats": {
			const print = await printOf(view)
			if (!print) return null
			const sides = await getProfilePortrait(ownerId, "sides").catch(() => null)
			const groups =
				sides?.status === "ready"
					? sides.sides.map((s) => ({
							name: s.name,
							size: s.count,
							average: s.average,
						}))
					: []
			const picks = pickAttributes(print)
			return {
				...base,
				line: PROFILE_CARD_COPY.tasteLine(pullWords(picks)),
				visual: { type: "taste", print, groups },
			}
		}
	}
}

/** A Stats tab section's card (the Stats tab's own rule: taste public), or null. */
async function viewCard(
	view: Loaded,
	section: ProfileCardView,
	pairCode?: string,
): Promise<OgProfileEveryoneContent | OgProfileSidesContent | OgTasteContrastContent | null> {
	const { ownerId, shell } = view
	if (!seesPart(shell, "taste")) return null
	const titleOf = (titles: Record<string, PortraitTitle>, key: number) => titles[String(key)]
	if (section === "everyone") {
		const everyone = await getProfilePortrait(ownerId, "everyone").catch(() => null)
		if (!everyone) return null
		const rows = (list: typeof everyone.higher) =>
			list.map((r) => {
				const t = titleOf(everyone.titles, r.key)
				return {
					title: t?.title ?? "",
					poster: poster(t?.poster),
					mine: r.mine,
					everyone: r.everyone,
				}
			})
		const takes = everyoneTakes(
			{
				status: everyone.status,
				higher: rows(everyone.higher),
				lower: rows(everyone.lower),
			},
			true,
		)
		return takes && { kind: "profile-everyone", ...view.person, takes }
	}
	const sides = await getProfilePortrait(ownerId, "sides").catch(() => null)
	if (!sides) return null
	// The taste invitation's Contrasts picture: the two chosen groups over a still from one of their films. A pair
	// that can't be drawn (gone, or without a still) falls back to the groups card.
	const chosen = pairCode ? parsePairCode(pairCode) : null
	if (chosen && sides.status === "ready") {
		const halves = chosen.map((n) => {
			const side = sides.sides.find((s) => s.id === `side-${n}`)
			const film = side?.image != null ? titleOf(sides.titles, side.image) : undefined
			return side && film?.backdrop
				? contrastHalf(side.name, film.title, `https://image.tmdb.org/t/p/w780${film.backdrop}`)
				: null
		})
		if (halves[0] && halves[1]) return { kind: "taste-contrast", halves: [halves[0], halves[1]] }
	}
	const pair = sidesPair({
		status: sides.status,
		headline: sides.headline,
		sides: sides.sides.map((s) => ({
			id: s.id,
			name: s.name,
			// The group's colour is its first attribute's family, as on the Stats tab.
			family: familyOf(s.attributes[0]?.key ?? "") ?? "story",
			posters: s.here.map((key) => poster(titleOf(sides.titles, key)?.poster)),
		})),
	})
	return (
		pair && {
			kind: "profile-sides",
			...view.person,
			first: pair[0],
			second: pair[1],
		}
	)
}

/**
 * The card's content for a handle, a tab, a Stats tab section (/u/<handle>/stats/<view>) and a taste invitation pair
 * (/stats/sides/<a>-<b>); null when no member has the handle, or for a pair whose Contrasts can't be drawn.
 */
export async function profileCardContent(
	handle: string,
	tab?: string,
	section?: string,
	pair?: string,
): Promise<
	| OgProfileContent
	| OgProfileTabContent
	| OgProfileEveryoneContent
	| OgProfileSidesContent
	| OgTasteContrastContent
	| null
> {
	const view = await loadGuestView(handle)
	if (!view) return null
	return pickProfileCard<
		| OgProfileContent
		| OgProfileTabContent
		| OgProfileEveryoneContent
		| OgProfileSidesContent
		| OgTasteContrastContent
	>(
		{ tab, section, pair },
		{
			main: () => mainCard(view),
			tab: (known) => tabCard(view, known),
			view: (known, chosen) => viewCard(view, known, chosen),
		},
	)
}

/**
 * A year recap's link preview: the top 5 as a signed-out visitor may see it, checked on every render; null (no card of
 * its own) when the recap isn't open or isn't shared with everyone.
 */
export async function recapCardContent(
	handle: string,
	year: number,
): Promise<OgProfileTabContent | null> {
	const { recapOpen, recapFor, recapReadable } = await import("~/server/recap/model")
	if (recapOpen(year, Date.now(), process.env.NODE_ENV !== "production") === "closed") return null
	const view = await loadGuestView(handle)
	if (!view || !recapReadable("guest", view.shell.visibility)) return null
	const { frozenRecap, computeRecap } = await import("~/server/recap/recap.server")
	const open = recapOpen(year, Date.now(), false) === "open"
	// A link preview never stores the recap: only the member's own first open does.
	const data = open
		? await frozenRecap(view.ownerId, year, false)
		: await computeRecap(view.ownerId, year)
	const recap = recapFor(data, {
		viewer: "guest",
		visibility: view.shell.visibility,
		twinVisible: false,
	})
	if (!recap?.cards.length || !data.top5.length) return null
	const keys = data.top5.map((t) => {
		const [type, id] = t.key.split(":")
		return titleKey(type === "show" ? "show" : "movie", Number(id))
	})
	const display = await titleDisplays(keys)
	return {
		kind: "profile-tab",
		...view.person,
		title: `Top ${data.top5.length} of ${year}`,
		line: `@${view.shell.handle}'s year on GoodWatch`,
		visual: {
			type: "posters",
			kicker: null,
			posters: keys.map((k) => poster(display.get(k)?.poster)),
			split: null,
		},
	}
}

/**
 * The /recap Year-in-Numbers teaser card (/og/u/<handle>/recap/<year>/teaser.jpg, owner Q232): reads only a saved
 * recap for a member whose profile/recap is public and not opted out, never freezes or reveals the #1 title.
 */
export async function recapTeaserCardContent(
	handle: string,
	year: number,
): Promise<import("~/ui/og-image/recap-teaser-model").OgRecapTeaserContent | null> {
	const { recapOpen, recapFor, recapReadable } = await import("~/server/recap/model")
	const preview = process.env.NODE_ENV !== "production"
	if (recapOpen(year, Date.now(), preview) === "closed") return null
	const view = await loadGuestView(handle)
	if (!view || !recapReadable("guest", view.shell.visibility)) return null
	const { storedRecap, computeRecap } = await import("~/server/recap/recap.server")
	const open = recapOpen(year, Date.now(), false) === "open"
	// Production reads saved recaps only (never freezes or computes on demand); dev preview can compute in memory.
	const data = open
		? await storedRecap(view.ownerId, year)
		: ((await storedRecap(view.ownerId, year)) ?? (await computeRecap(view.ownerId, year)))
	if (!data) return null
	const recap = recapFor(data, {
		viewer: "guest",
		visibility: view.shell.visibility,
		twinVisible: false,
	})
	if (!recap?.cards.length) return null
	const { buildRecapTeaserContent } = await import("~/ui/og-image/recap-teaser-model")
	return buildRecapTeaserContent(view.shell.handle, data, view.shell.visibility, recap.cards.length)
}
