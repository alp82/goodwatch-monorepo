import { pageAwards } from "~/server/title-awards"
import {
	type LoaderFunction,
	type LoaderFunctionArgs,
	type MetaFunction,
	json,
	redirect,
} from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import React, { useEffect, useMemo, useRef } from "react"
import type { EpisodeLayout } from "~/domain/tracking/episode-layout"
import { useUpdateUrlParams } from "~/hooks/updateUrlParams"
import { cachedClientLoader } from "~/navigation/instant-navigation"
import { isCrawler } from "~/server/crawlers.server"
import { getDetailsForMovie, getDetailsForShow } from "~/server/details.server"
import { getEpisodeGrid } from "~/server/episode-grid.server"
import { getEpisodeLayout } from "~/server/episode-layout.server"
import { overlayAlignedGrid } from "~/server/episode-text-overlay.server"
import { type GenreRow, genreRow, relatedMapKeys } from "~/server/genre-row/genre-row.server"
import { heroHints } from "~/server/hero-hints.server"
import { INCOMPLETE_PAGE_HEADERS } from "~/server/incomplete-page"
import { resolveMediaContext } from "~/server/media-context.server"
import type { NewPagesHere } from "~/server/new-on-services-page.server"
import { newPagesNow } from "~/server/new-on-services.server"
import { relatedPrefetchBudgetMs } from "~/server/related-budget"
import { relatedMapLookup, relatedSectionData } from "~/server/related-map.server"
import { titleShareLists, titleShareListsWithin } from "~/server/share-lists/title-index.server"
import { withStreamingHint } from "~/server/streaming-hints.server"
import { talkedAboutNowEnabled } from "~/server/talked-about-now/flags.server"
import { type TalkPreview, talkPreview } from "~/server/talk/stream.server"
import { titleBreadcrumb } from "~/server/title-breadcrumb.server"
import { titleExtrasEmbedded } from "~/server/title-extras-prefetch"
import { prefetchTitleExtrasState } from "~/server/title-extras.server"
import {
	TITLE_EPISODES_BUDGET_MS,
	optionalTitlePart,
	titleDetailsWithin,
} from "~/server/title-page-budget"
import {
	TITLE_BUDGET_MS,
	type TitleSides,
	titleSides,
	titleSidesWithin,
} from "~/server/title-sides.server"
import type { ShowQueryResult } from "~/server/types/details-types"
import Details from "~/ui/details/Details"
import { prefetchGlancePeople } from "~/ui/details/at-a-glance/people-prefetch.server"
import { windowEpisodeGrid } from "~/ui/details/episode-grid/window"
import { heroBackdropFiles } from "~/ui/details/hero/Trailer"
import type { ShelfTitle } from "~/ui/details/more-like-this/shelf-data"
import { similarShelfWithin } from "~/ui/details/more-like-this/similar-shelf.server"
import { seasonSummary } from "~/ui/details/season-summary"
import { tropesTeaserState } from "~/ui/details/tropes/title-tropes.server"
import type { Crumb } from "~/ui/nav/breadcrumb-trail"
import { type PageNameHandle, titlePageName } from "~/ui/navigation/page-name"
import { getUserIdFromRequest } from "~/utils/auth"
import { detailsMetaTags } from "~/utils/detailsMeta"
import { reviewJsonLd } from "~/utils/title-jsonld"
import { isListedTitle } from "~/server/listed-pages.server"
import { canonicalTitleId } from "~/utils/title-identity"
import { type EpisodeGridWire, packEpisodeGrid, unpackEpisodeGrid } from "~/utils/episode-grid-wire"
import { titleRedirectPath } from "~/utils/helpers"
import { mayAdoptLegacyCountry } from "~/utils/legacy-country"
import { normalizeCountry } from "~/utils/media-language"
import { canonicalMediaTitle } from "~/utils/media-presentation"
import { timeRequestWork, withRequestTiming } from "~/utils/request-work"
import { START_AFTER_PAINT } from "~/utils/start-after-paint"
import { mergeDehydratedStates } from "~/utils/title-extras"

export { pageHeaders as headers } from "~/utils/headers"
// The page paints from the server's HTML alone; its scripts start after that (utils/start-after-paint.ts). A tap
// before then waits for its control (utils/replay-tap.ts).
// The phone's top bar names the title from the start (ui/navigation/page-name.ts).
export const handle = {
	...START_AFTER_PAINT,
	// Panels on the page take its backdrop tint (ui/details/tint-surface.ts, TITLE_TINT).
	surface: "tint",
	pageName: titlePageName,
} satisfies PageNameHandle & { surface: "tint" }

export const meta: MetaFunction<typeof loader> = ({ data }) => {
	if (!data) return [{ title: "Not Found | GoodWatch" }]
	return detailsMetaTags(
		data.media,
		data.breadcrumb,
		data.params.country,
		reviewJsonLd(data.talkPreview?.cards ?? []),
		data.listed,
	)
}

type LoaderData = {
	episodeLayout: EpisodeLayout | null
	media: ShowQueryResult
	/** The whole grid, or its newest part when it is long (see episode-grid/window.ts). */
	episodeGrid: EpisodeGridWire | null
	params: {
		country: string
	}
	countryIsFallback: boolean
	/** Whether the title is in the indexed cohort (server/listed-pages.server.ts): only such a title page is indexed. */
	listed: boolean
	/** Whether the viewer gets the "Talked about now" section (TALKED_ABOUT_NOW_TITLE). */
	talkedAboutNow: boolean
	/** Where the title sits in the signed-in member's taste (taste groups); null for everyone else. */
	sides: TitleSides | null
	/** The hub and genre page above the title (title-breadcrumb.server.ts). */
	breadcrumb: Crumb[]
	/** Eight titles of the breadcrumb's genre (genre-row.server.ts); missing without one. */
	genreRow?: GenreRow
	/**
	 * More like this's Similar shelf from the related map's lookup: none for a title without related titles, missing
	 * when the lookup was late (the shelf then asks in the browser).
	 */
	similar?: ShelfTitle[]
	/** The brands with a page of new arrivals in the country, for where to watch's "More new on" (#489). */
	newPages?: NewPagesHere
	/** Talk's guest preview: the top five uncovered reviews and comments, cached per title (Talk spec, section 7). */
	talkPreview: TalkPreview | null
	/** The share lists holding the title that the viewer may see; missing when none. */
	shareLists?: NonNullable<Awaited<ReturnType<typeof titleShareLists>>>
}

const titleLoader = async ({ params, request }: LoaderFunctionArgs) => {
	const showId = (params.showKey || "").split("-")[0]

	// The canonical episode grid is independent of member and media preferences.
	const gridWork = getEpisodeGrid({ showId })
	gridWork.catch(() => {})
	const userId = await getUserIdFromRequest({ request })
	// Talk's public preview, cached per title for 5 minutes and never more than its budget of the page's time.
	const talkWork = talkPreview("show", canonicalTitleId("show", Number(showId)))
	// Public counts are small and cached with the catalog. Slow member history stays out of the page's critical path.
	const layoutWork = userId
		? optionalTitlePart(
				"episode layout",
				() => getEpisodeLayout(Number(showId)),
				TITLE_EPISODES_BUDGET_MS,
			).then((result) => result.value)
		: Promise.resolve(null)
	// Taste groups for a signed-in member, alongside the reads below; the page waits for it within its budget only.
	const sidesStart = Date.now()
	const sidesWork = titleSides(request, userId, "show", Number(showId))
	sidesWork.catch(() => {})
	// In members' share lists: a guest's are public and stay in the shared HTML; a member's page is never shared.
	const shareListsWork = titleShareLists("show", Number(showId), userId ?? null)
	shareListsWork.catch(() => {})
	const url = new URL(request.url)
	const { effectiveContext } = await resolveMediaContext(request, userId)
	const { country } = effectiveContext
	const countryIsFallback = !normalizeCountry(url.searchParams.get("country"))
	const canonicalContent = isCrawler(request)
	const language = canonicalContent ? "en" : effectiveContext.language
	const budgetMs = relatedPrefetchBudgetMs(isCrawler(request))
	const details = titleDetailsWithin(
		timeRequestWork(request, "data", () =>
			getDetailsForShow({ showId, country, language }, { canonical: canonicalContent }),
		),
	)
	let episodeGridFailed = false
	const relatedWork = relatedMapLookup({
		type: "show",
		id: Number(showId),
		budgetMs,
		language: canonicalContent ? undefined : language,
	})
	// More like this's Similar shelf is the related map's nearest titles, with their cards.
	const similarWork = similarShelfWithin(
		relatedWork,
		"show",
		Number(showId),
		budgetMs,
		canonicalContent ? undefined : language,
	)
	// The Tropes section's two cards, within the same budget.
	const tropesWork = tropesTeaserState("show", Number(showId), budgetMs)
	// At a glance's cast and crew lists, so its rows hold their people in the first HTML.
	const glanceWork = prefetchGlancePeople({
		type: "show",
		id: Number(showId),
		budgetMs,
		shown: true,
	})

	const parts = Promise.all([
		details,
		// Bound the whole grid read, including localized labels. A failed or late read hides the grid and prevents
		// page-cache admission. A long grid sends its newest part; the rest loads on request (api.episode-grid.ts).
		optionalTitlePart(
			"episode grid",
			async () => {
				const grid = await gridWork
				if (!grid) return null
				const first = windowEpisodeGrid(grid)
				const part =
					first.window && !canonicalContent
						? { ...first, window: { ...first.window, language } }
						: first
				return {
					wire: packEpisodeGrid(canonicalContent ? part : await overlayAlignedGrid(part, language)),
					// The whole grid's seasons, for the page's season list.
					seasons: grid.seasons
						.filter((s) => s.number > 0)
						.map((s) => ({
							season_number: s.number,
							episode_count: s.episodes.length,
						})),
					presentationVersion: grid.presentationVersion,
					// The whole grid, for the questions section's season summary below.
					whole: grid,
				}
			},
			TITLE_EPISODES_BUDGET_MS,
		).then((result) => {
			episodeGridFailed = !result.complete
			return result.value
		}),
		relatedWork,
		// The header's genre links, which the page requested after load before.
		details.then(
			(media) =>
				prefetchTitleExtrasState({
					genres: media.details.genres,
					budgetMs,
					language: canonicalContent ? undefined : language,
				}),
			// A failed details read fails the page above.
			() => null,
		),
	])
	// The genre row starts with the details and reads its cards while the related map loads. It leaves out the
	// titles the related map shows.
	const genreWork = details.then(
		(media) =>
			genreRow({
				mediaType: "show",
				tmdbId: media.details.tmdb_id,
				genres: media.details.genres,
				exclude: [],
				later: relatedWork.then(relatedMapKeys, () => []),
				budgetMs,
				language: canonicalContent ? undefined : language,
			}).catch((error: unknown) => {
				console.error("Genre row failed", error)
				return "late" as const
			}),
		// A failed details read fails the page below.
		() => "late" as const,
	)
	// The await below throws a failed details read. This keeps the same failure from also counting as unhandled.
	parts.catch(() => {})

	// One URL per title: a wrong, missing, or decorated slug moves to the canonical path. The title's name comes from
	// the details read, so the answer doesn't wait for the related titles.
	const { details: titleDetails } = await details
	const canonical = titleRedirectPath({
		pathname: url.pathname,
		search: url.search,
		mediaType: "show",
		tmdbId: titleDetails.tmdb_id,
		title: canonicalMediaTitle(titleDetails),
	})
	if (canonical) return redirect(canonical, 301)

	const [catalogMedia, gridRead, relatedSection, extrasState] = await parts
	const episodeGrid = gridRead?.wire ?? null
	const alignedMedia = gridRead?.presentationVersion
		? {
				...catalogMedia,
				seasons: gridRead.seasons,
				details: {
					...catalogMedia.details,
					number_of_seasons: gridRead.seasons.length,
				},
			}
		: catalogMedia
	const media = {
		...alignedMedia,
		season_summary: seasonSummary(gridRead?.whole, alignedMedia.details.title),
	}
	// The related map's section.
	const related = relatedSectionData(
		relatedSection,
		media.details.title,
		canonicalContent ? undefined : language,
	)
	const [similar, tropes, glance] = await Promise.all([similarWork, tropesWork, glanceWork])
	const dehydratedState = mergeDehydratedStates(extrasState, tropes.state, glance.state)

	const [sides, genre, talk, shareLists] = await Promise.all([
		titleSidesWithin(sidesWork, sidesStart, TITLE_BUDGET_MS),
		genreWork,
		talkWork,
		titleShareListsWithin(shareListsWork, sidesStart, TITLE_BUDGET_MS),
	])
	const episodeLayout = await layoutWork
	// The brands with a page of new arrivals in the country (#489): the last links this process loaded, never waited
	// for. Without them the page has no "More new on" link and is just as complete.
	const newPages = newPagesNow(country)
	// The page's next 103 Early Hints response names its hero (server/hero-hints.ts).
	if (media.details.backdrop_path)
		heroHints.remember(
			new URL(request.url).pathname,
			heroBackdropFiles(media.details.backdrop_path),
		)
	const data = {
		episodeLayout,
		media: withStreamingHint({ ...media, awards: pageAwards(media.awards) }, country),
		episodeGrid,
		params: {
			country,
		},
		countryIsFallback,
		talkedAboutNow: talkedAboutNowEnabled("title", userId),
		talkPreview: talk === "late" ? null : talk,
		sides,
		breadcrumb: titleBreadcrumb("show", media.details.genres),
		// After the redirect above, the request path is the canonical one.
		listed: isListedTitle(url.pathname),
		dehydratedState,
		...(related.relatedMap && { relatedMap: related.relatedMap }),
		...(genre && genre !== "late" && { genreRow: genre }),
		...(similar && { similar }),
		...(newPages && { newPages }),
		...(shareLists && shareLists !== "late" && { shareLists }),
	}
	// A failed grid read or missing related titles or a missing extra makes the page incomplete.
	// No cache may keep it. A grid read that resolves to null is complete.
	const complete =
		!episodeGridFailed &&
		related.complete &&
		similar !== undefined &&
		tropes.complete &&
		glance.complete &&
		genre !== "late" &&
		talk !== "late" &&
		shareLists !== "late" &&
		titleExtrasEmbedded(extrasState, { genres: media.details.genres })
	return complete ? data : json(data, { headers: INCOMPLETE_PAGE_HEADERS })
}

export const loader: LoaderFunction = withRequestTiming(titleLoader)

export default function DetailsTV() {
	const {
		episodeLayout,
		media,
		episodeGrid: episodeGridWire,
		params,
		countryIsFallback,
		talkedAboutNow,
		sides,
		breadcrumb,
		genreRow,
		similar,
		newPages,
		shareLists,
	} = useLoaderData<LoaderData>()
	const { country } = params
	const episodeGrid = useMemo(
		() => episodeGridWire && unpackEpisodeGrid(episodeGridWire),
		[episodeGridWire],
	)

	// console.log(media)

	// return (
	// 	<>
	// 		{media.images.backdrops.map((backdrop) => (
	// 			<div key={backdrop.file_path}>
	// 				<span>{backdrop.file_path}</span>
	// 				<img src={`https://image.tmdb.org/t/p/w1280/${backdrop.file_path}`} />
	// 			</div>
	// 		))}
	// 	</>
	// )

	const { currentParams, updateParams } = useUpdateUrlParams({
		params,
	})
	// The latest URL params for the effect below, which runs only when the title or its country changes.
	const urlParams = useRef({ currentParams, updateParams })
	urlParams.current = { currentParams, updateParams }

	// Check old device storage only when the URL has no country. Saved-cookie/account provenance
	// is fetched privately so this HTML can be shared with every visitor with the same effective pair.
	useEffect(() => {
		if (!countryIsFallback) return
		let stored: string | null = null
		try {
			stored = localStorage.getItem("country")
		} catch {}
		if (!stored || !/^[A-Z]{2}$/.test(stored) || stored === country) return
		const controller = new AbortController()
		void mayAdoptLegacyCountry(stored, country, controller.signal)
			.then((allowed) => {
				if (allowed && !controller.signal.aborted)
					urlParams.current.updateParams(
						{ ...urlParams.current.currentParams, country: stored! },
						true,
					)
			})
			.catch(() => {})
		return () => controller.abort()
	}, [media, country, countryIsFallback])

	return (
		<Details
			media={media}
			country={country}
			episodeGrid={episodeGrid}
			episodeLayout={episodeLayout}
			talkedAboutNow={talkedAboutNow}
			sides={sides}
			breadcrumb={breadcrumb}
			genreRow={genreRow}
			similar={similar}
			newPages={newPages}
			shareLists={shareLists}
		/>
	)
}

// Page changes read this route's data from the browser's cache when they can (docs/navigation-cache.md).
export const clientLoader = cachedClientLoader("routes/show.$showKey")
