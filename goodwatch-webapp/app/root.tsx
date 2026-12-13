import { exploreShare } from "~/utils/shared-link"
import { RYBBIT_API, RYBBIT_SITE } from "./telemetry/rybbit"
import { isCrawler } from "~/server/crawlers.server"
import { CharacterQuickViewProvider } from "~/ui/character-quick-view/context"
import { TitleTint, onTitleTint } from "~/ui/details/tint-surface"
import { TitleQuickViewProvider } from "~/ui/quick-view/title-quick-view"
import { authMaintenanceOn } from "~/server/auth/cutover-notice.server"
import { TelemetryBoot } from "~/telemetry/TelemetryBoot"
import { EARLY_TELEMETRY_SCRIPT } from "~/telemetry/early"
import { GOOGLE_TAG_INLINE_SCRIPT } from "~/telemetry/google-tag"
import { reportBoundaryError } from "~/telemetry/telemetry"
import { DiscoveryContinuity } from "~/ui/DiscoveryContinuity"
import { FeedbackTab } from "~/ui/feedback/FeedbackTab"
import { BadgeMoment } from "~/ui/badges/BadgeMoment"
import { InstantRouteScroll } from "~/ui/nav/InstantRouteScroll"
import { PageScrollbar } from "~/ui/nav/PageScrollbar"
import { json } from "@remix-run/node"
import { withRequestTiming } from "~/utils/request-work"
import type { User } from "@supabase/auth-js"
import { resolveMediaContext } from "~/server/media-context.server"
import type { EffectiveMediaContext } from "~/utils/media-language"
import { capLogLines } from "~/server/log-cap.server"
import { startBrowserGate } from "~/server/browser-gate.server"
import { startMetrics } from "~/server/metrics/index.server"
import { startProcessStats } from "~/server/process-stats.server"
import { startTitleSnapshot } from "~/server/title-snapshot/index.server"
import { getUserData } from "~/server/userData.server"
import { PosterMarksProvider } from "~/ui/poster-card/marks"
import { getQueryKeyUserData } from "~/routes/api.user-data"
import { withoutAddresses } from "~/server/admin/privacy"
import { weeklyDocument } from "~/utils/root-revalidation"
import { getAccountSummary } from "~/server/account/summary.server"
import { queryKeyAccountSummary } from "~/ui/account/useAccountSummary"
import { AuthProvider } from "~/ui/auth/AuthProvider"
import { createAuthCookieMatcher, hasSupabaseCookie } from "~/utils/auth-cookie"
import type { LinksFunction, LoaderFunction, LoaderFunctionArgs } from "@remix-run/node"
import {
	Links,
	Meta,
	Scripts,
	ScrollRestoration,
	useLoaderData,
	useLocation,
	useMatches,
	useRouteError,
	useRouteLoaderData,
} from "@remix-run/react"
import {
	type DehydratedState,
	dehydrate,
	HydrationBoundary,
	MutationCache,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import React from "react"
import { useDehydratedState } from "use-dehydrated-state"

import { ErrorDetail, ErrorPage, errorPageProps } from "~/ui/ErrorPage"
import { LazyTv } from "~/ui/tv-egg/LazyTv"
import { SiteChrome } from "~/ui/navigation"
import { LocaleContext } from "~/utils/locale"
import { clearLoaderCache } from "~/navigation/instant-navigation"
import { assetBase, assetUrl } from "~/utils/asset-url"
import { EXPLORE_BUTTON_GROUP, EXPLORE_BUTTON_SCRIPT } from "~/utils/replay-tap"
import { useReplayedTap } from "~/utils/useReplayedTap"
import { STANDALONE } from "~/utils/standalone"
import { START_AFTER_PAINT, startAfterPaintScript } from "~/utils/start-after-paint"

// Shared first-view styles. Carousel and notification styles follow the features that need them.
import cssTailwind from "~/tailwind.css?url"
import gabaritoLatin from "~/fonts/gabarito-latin.woff2"
import App from "~/app"
import { AuthContext, getAuthFromRequest } from "./utils/auth"

export const links: LinksFunction = () => [
	...(assetBase()
		? [
				{
					rel: "preconnect",
					href: assetBase(),
					crossOrigin: "anonymous" as const,
				},
			]
		: []),
	{ rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
	{
		rel: "icon",
		type: "image/png",
		sizes: "32x32",
		href: "/favicon-32x32.png",
	},
	{
		rel: "icon",
		type: "image/png",
		sizes: "16x16",
		href: "/favicon-16x16.png",
	},
	// On the site's own host, like the icons: the manifest's `start_url` and `scope` ("/") are read against its own
	// address, and a browser ignores them on another host than the page's. With credentials, so that the request
	// takes the page's own connection: a browser fetches a manifest without them otherwise, on a connection of its
	// own, and on the static hostname that was a connection opened before the first paint (#236).
	{ rel: "manifest", href: "/site.webmanifest", crossOrigin: "use-credentials" },
	// On the static hostname the stylesheet is fetched without credentials, like the scripts and the font, so that it
	// uses the connection the preconnect hint opened. Without it the page's only render-blocking request would wait
	// for a second connection to the same host.
	{
		rel: "stylesheet",
		href: assetUrl(cssTailwind),
		...(assetBase() ? { crossOrigin: "anonymous" as const } : {}),
	},
	// The site header's title is brand text and sits at the top of every page, on phones too. The preload starts
	// the font's download next to the stylesheet's, so the swap from the fallback font comes early. It's the
	// only font request of a page: the Latin Extended file loads only when a page shows such a letter.
	{
		rel: "preload",
		as: "font",
		type: "font/woff2",
		href: assetUrl(gabaritoLatin),
		crossOrigin: "anonymous",
	},
	{
		rel: "preconnect",
		href: "https://image.tmdb.org",
	},
]

export { pageHeaders as headers } from "~/utils/headers"

type LoaderData = {
	user: User | null
	dehydratedState: DehydratedState
	locale: Pick<EffectiveMediaContext, "country" | "language">
	env: {
		SUPABASE_URL: string
		SUPABASE_ANON_KEY: string
		BETTER_AUTH_ENABLED: boolean
		/** The cut-over notice is on (AUTH_MAINTENANCE, #552). */
		AUTH_MAINTENANCE: boolean
		FASTSTATS_SITE_KEY: string
	}
	/** This browser still holds a Supabase sign-in from before the move to Better Auth: ask once to sign in again. */
	signInAgain: boolean
}

// A navigation never reruns the root loader: utils/root-revalidation.ts has the rule.
export { shouldRevalidateRoot as shouldRevalidate } from "~/utils/root-revalidation"

export const loader: LoaderFunction = withRequestTiming(async ({ request }: LoaderFunctionArgs) => {
	// The title snapshot loads in the background from the server's first page request on.
	capLogLines()
	startTitleSnapshot()
	startProcessStats()
	startMetrics()
	startBrowserGate()
	const { user, headers } = await getAuthFromRequest({ request })
	const { effectiveContext, setCookie } = await resolveMediaContext(request, user?.id)
	if (setCookie) headers.append("Set-Cookie", setCookie)
	const betterAuth = process.env.BETTER_AUTH_ENABLED === "true"
	const queryClient = new QueryClient()
	if (user) {
		const photo = user.user_metadata?.avatar_url
		await Promise.all([
			queryClient.prefetchQuery({
				queryKey: getQueryKeyUserData(user.id),
				queryFn: () => getUserData({ user_id: user.id }),
			}),
			// The handle and picture of the navigation's avatar and Taste key, so the first paint has them. A failed
			// read leaves the query out, and the browser asks /api/account-summary instead.
			queryClient.prefetchQuery({
				queryKey: [...queryKeyAccountSummary, user.id],
				queryFn: () =>
					getAccountSummary(
						user.id,
						typeof photo === "string" && photo.startsWith("https://") ? photo : null,
					),
			}),
		])
	}
	return json<LoaderData>(
		{
			user:
				user && weeklyDocument(new URL(request.url).pathname)
					? withoutAddresses({ ...user, email: undefined })
					: user,
			dehydratedState: dehydrate(queryClient),
			locale: {
				country: effectiveContext.country,
				language: isCrawler(request) ? "en" : effectiveContext.language,
			},
			env: {
				SUPABASE_URL: process.env.SUPABASE_URL!,
				SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY!,
				BETTER_AUTH_ENABLED: betterAuth,
				AUTH_MAINTENANCE: authMaintenanceOn(),
				FASTSTATS_SITE_KEY: process.env.FASTSTATS_SITE_KEY?.trim() ?? "",
			},
			signInAgain: betterAuth && !user && hasSupabaseCookie(request.headers.get("Cookie")),
		},
		{ headers },
	)
})

// What the error page's header knows about the person: the root loader's data when it succeeded (a missing page, or
// a failure of a child route), else what the browser can find out.
type BoundaryRoot = LoaderData | "guest" | "pending"

// The root loader's data is missing when the root loader itself failed. Someone with a sign-in cookie may still be a
// member then, so the loader is asked once more; without the cookie there's nothing to ask, and the page is a guest's.
function useBoundaryRoot(rootData: LoaderData | undefined): BoundaryRoot {
	const [fallback, setFallback] = React.useState<BoundaryRoot>("pending")
	React.useEffect(() => {
		if (rootData) return
		if (!createAuthCookieMatcher("")(document.cookie)) {
			setFallback("guest")
			return
		}
		const controller = new AbortController()
		fetch("/?_data=root", { signal: controller.signal })
			.then((response) => (response.ok ? response.json() : null))
			.then((data) => setFallback(data?.env ? data : "guest"))
			.catch(() => {
				if (!controller.signal.aborted) setFallback("guest")
			})
		return () => controller.abort()
	}, [rootData])
	return rootData ?? fallback
}

// The error page draws the site's chrome (SiteChrome) like any page, from the root loader's data.
export function ErrorBoundary() {
	// TODO migrate: https://remix.run/docs/en/main/start/v2#catchboundary-and-errorboundary
	const error = useRouteError()
	// The data went through JSON, which is how it reaches the browser: its type here is the loader's own.
	const rootData = useRouteLoaderData("root") as LoaderData | undefined
	const root = useBoundaryRoot(rootData)
	const { status, detail } = errorPageProps(error)
	const location = useLocation()
	const notFound = status === 404
	// An address that names no page is an answer, not a failure of the app.
	if (!notFound) {
		console.error(error)
		reportBoundaryError(error)
	}

	const [queryClient] = React.useState(
		() =>
			new QueryClient({
				// Every write through a mutation hook (scores, lists, settings) may change a kept page's data.
				mutationCache: new MutationCache({ onSettled: () => clearLoaderCache() }),
				defaultOptions: {
					queries: {
						// With SSR, we usually want to set some default staleTime
						// above 0 to avoid refetching immediately on the client
						staleTime: 60 * 1000,
					},
				},
			}),
	)

	const page = (
		<PosterMarksProvider>
			<SiteChrome mainClassName="relative mt-16 flex grow flex-col">
				<div className="flex grow flex-col justify-center">
					{/* The little living room: CH 404 for a missing page, a test card for a failure. */}
					<LazyTv
						page={notFound ? "not-found" : "error"}
						heading={notFound ? "Page not found" : "Something went wrong"}
						path={location.pathname}
						plain={<ErrorPage status={status} />}
					/>
					{/* A development build also shows what went wrong, under the page drawn once. */}
					{detail && (
						<div className="mx-auto w-full max-w-xl px-4 pb-16">
							<ErrorDetail detail={detail} />
						</div>
					)}
				</div>
			</SiteChrome>
			{/* Send feedback only: an error page has no parts to fix. */}
			<FeedbackTab sendOnly />
		</PosterMarksProvider>
	)

	return (
		<html lang="en" data-site-dock="">
			<head>
				<title>
					{notFound ? "Page not found | GoodWatch" : "Something went wrong | GoodWatch"}
				</title>
				{/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant script, see telemetry/early.ts */}
				<script dangerouslySetInnerHTML={{ __html: EARLY_TELEMETRY_SCRIPT }} />
				<meta httpEquiv="Content-Type" content="text/html;charset=utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<Meta />
				<Links />
				<RybbitScript />
			</head>
			<body className="flex flex-col h-screen bg-gray-900">
				<QueryClientProvider client={queryClient}>
					{typeof root === "object" ? (
						<LocaleContext.Provider value={{ locale: root.locale }}>
							<AuthProvider
								supabaseUrl={root.env.SUPABASE_URL}
								supabaseAnonKey={root.env.SUPABASE_ANON_KEY}
								betterAuth={root.env.BETTER_AUTH_ENABLED}
								maintenance={root.env.AUTH_MAINTENANCE}
								initialUser={root.user}
							>
								<HydrationBoundary state={root.dehydratedState}>{page}</HydrationBoundary>
							</AuthProvider>
						</LocaleContext.Provider>
					) : (
						// No client to sign in with yet: the slot is empty while the cookie check runs, then Sign in.
						<AuthContext.Provider value={{ ...NO_CLIENT, loading: root === "pending" }}>
							{page}
						</AuthContext.Provider>
					)}
					<TelemetryBoot
						faststatsSiteKey={typeof root === "object" ? root.env.FASTSTATS_SITE_KEY : undefined}
					/>
					<InstantRouteScroll />
					<PageScrollbar />
					<ScrollRestoration />
					<Scripts />
				</QueryClientProvider>
			</body>
		</html>
	)
}

const NO_CLIENT = {
	supabase: undefined,
	getSupabase: () => Promise.reject(new Error("No auth client")),
	user: null,
	betterAuth: false,
	maintenance: false,
	refreshUser: () => {},
}

/** Handles a press made on an Explore button while the route's modules were loading. */
function ExploreButtonReplay() {
	useReplayedTap(EXPLORE_BUTTON_GROUP)
	// oxlint-disable-next-line react/no-danger -- Static application code, emitted before the buttons it observes.
	return <script dangerouslySetInnerHTML={{ __html: EXPLORE_BUTTON_SCRIPT }} />
}

function RybbitScript() {
	return <script src={`${RYBBIT_API}/script.js`} data-site-id={RYBBIT_SITE} defer />
}

function Root() {
	const { locale, env, user } = useLoaderData<LoaderData>()
	const location = useLocation()

	React.useEffect(() => {
		void exploreShare(location.pathname)
	}, [location.pathname])
	// Add check for custom scroll handling
	const [shouldUseScrollRestoration, setShouldUseScrollRestoration] = React.useState(true)

	// Effect to check if we should use scroll restoration
	React.useEffect(() => {
		if (typeof document !== "undefined") {
			const checkScrollAttribute = () => {
				const hasCustomScroll = document.documentElement.hasAttribute("data-custom-scroll")
				setShouldUseScrollRestoration(!hasCustomScroll)
			}

			// Check immediately
			checkScrollAttribute()

			// Also check when attributes change (in case the attribute is added after initial render)
			const observer = new MutationObserver(checkScrollAttribute)
			observer.observe(document.documentElement, { attributes: true })

			return () => observer.disconnect()
		}
	}, [])

	const [queryClient] = React.useState(
		() =>
			new QueryClient({
				// Every write through a mutation hook (scores, lists, settings) may change a kept page's data.
				mutationCache: new MutationCache({ onSettled: () => clearLoaderCache() }),
				defaultOptions: {
					queries: {
						// With SSR, we usually want to set some default staleTime
						// above 0 to avoid refetching immediately on the client
						staleTime: 60 * 1000,
					},
				},
			}),
	)
	const dehydratedState = useDehydratedState()
	const matches = useMatches()
	const standalone = matches.some(
		(match) => (match.handle as { chrome?: string } | undefined)?.chrome === STANDALONE.chrome,
	)
	const replayExploreButtons = matches.some(
		(match) =>
			(match.handle as { replayExploreButtons?: boolean } | undefined)?.replayExploreButtons,
	)
	const afterPaint = matches.some(
		(match) =>
			(match.handle as { scripts?: string } | undefined)?.scripts === START_AFTER_PAINT.scripts,
	)
	// Panels that open on a title page, from there or from the providers below, take its tint (ui/details/tint-surface.ts).
	const titleTint = onTitleTint(matches)

	return (
		<html
			lang="en"
			data-site-dock={standalone ? undefined : ""}
			className="scroll-smooth"
			style={{ scrollbarGutter: "stable" }}
		>
			<head>
				<meta charSet="utf-8" />
				{/* Records the landing URL and early errors until analytics and error tracking load. */}
				{/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant script, see telemetry/early.ts */}
				<script dangerouslySetInnerHTML={{ __html: EARLY_TELEMETRY_SCRIPT }} />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<Meta />
				<Links />
				<RybbitScript />
			</head>
			<body className="flex flex-col h-screen bg-gray-900">
				{replayExploreButtons && <ExploreButtonReplay />}
				<QueryClientProvider client={queryClient}>
					<LocaleContext.Provider value={{ locale }}>
						<AuthProvider
							supabaseUrl={env.SUPABASE_URL}
							supabaseAnonKey={env.SUPABASE_ANON_KEY}
							betterAuth={env.BETTER_AUTH_ENABLED}
							maintenance={env.AUTH_MAINTENANCE}
							initialUser={user}
						>
							<HydrationBoundary state={dehydratedState}>
								<DiscoveryContinuity />
								<PosterMarksProvider>
									<TitleTint.Provider value={titleTint}>
										{/* The character quick view, for any page that shows characters. */}
										<CharacterQuickViewProvider>
											{/* The title quick view that a tap on a poster card opens on a touch screen. */}
											<TitleQuickViewProvider>
												<App standalone={standalone} />
											</TitleQuickViewProvider>
										</CharacterQuickViewProvider>
									</TitleTint.Provider>
								</PosterMarksProvider>
								{/* <CookieConsent /> */}
								{/* The Feedback tab; its drawer and fix mode load after the page settles. */}
								<FeedbackTab />
								{/* Banners for badge steps a score just reached (ui/badges/moment-store.ts). */}
								<BadgeMoment />
								<TelemetryBoot faststatsSiteKey={env.FASTSTATS_SITE_KEY} />
								<InstantRouteScroll />
								<PageScrollbar />
								{shouldUseScrollRestoration && <ScrollRestoration />}
								{/* The start page's scripts start after its first paint (utils/start-after-paint.ts). */}
								<Scripts startAfterPaint={afterPaint ? startAfterPaintScript : undefined} />
								{/* The tag's script loads after the page is interactive, see telemetry/google-tag.ts. */}
								<script
									// biome-ignore lint/security/noDangerouslySetInnerHtml: a constant script
									dangerouslySetInnerHTML={{ __html: GOOGLE_TAG_INLINE_SCRIPT }}
								/>
							</HydrationBoundary>
						</AuthProvider>
					</LocaleContext.Provider>
					<ReactQueryDevtools initialIsOpen={false} />
				</QueryClientProvider>
			</body>
		</html>
	)
}

export default Root
