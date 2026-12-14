import { badgeAction, followProfileTrope, fromProfileTrope } from "~/utils/badge-action"
import { chosenFilters } from "~/domain/badge-selection"
import { captureRybbit } from "./rybbit"
import { withPostHog } from "./telemetry"
import {
	INTERNAL_USER_IDS,
	discoveryProperties,
	productProperties,
	type EventProperties,
	type ProductEvent,
} from "./product-events"

let userId: string | null = null
export function setAnalyticsUser(id: string | null) {
	if (id && id !== userId && typeof window !== "undefined") {
		const token = window.location.hash.match(/^#pick=([a-f0-9-]{36})$/)?.[1]
		const title = window.location.pathname.match(/^\/(movie|show)\/(\d+)/)
		if (token && title)
			badgeAction({ source: "ai-press", token, type: title[1], id: Number(title[2]) })
		badgeAction({ source: "zone", zone: Intl.DateTimeFormat().resolvedOptions().timeZone })
	}
	userId = id
}
export function analyticsUserProperties() {
	return {
		user_id: userId,
		is_guest: !userId,
		is_internal: userId ? INTERNAL_USER_IDS.has(userId) : false,
	}
}
export function captureProductEvent(
	event: ProductEvent,
	properties: EventProperties = {},
	identity: string | null = userId,
) {
	if (
		typeof window === "undefined" ||
		!window.location ||
		/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
	)
		return
	const timestamp = new Date()
	const props = {
		...discoveryProperties(new URLSearchParams(window.location.search)),
		source: window.location.pathname.split("/")[1] || "home",
		...productProperties(properties),
		user_id: identity,
		is_guest: !identity,
		is_internal: identity ? INTERNAL_USER_IDS.has(identity) : false,
		origin: properties.origin ?? "manual",
		schema_version: 1,
		environment: window.location.hostname === "goodwatch.app" ? "production" : "preview",
	}
	captureRybbit(event, props)
	withPostHog((posthog) => posthog.capture(event, props, { timestamp }))
}
/** Use on every mutation request to connect confirmed server outcomes to the browser session. */
export function productAnalyticsHeaders(): Record<string, string> {
	// Cookie/session context is available even before the deferred SDK has loaded; no SDK import here.
	return {
		...(sessionId ? { "X-POSTHOG-SESSION-ID": sessionId } : {}),
		"X-GOODWATCH-ANALYTICS": JSON.stringify({
			...discoveryProperties(new URLSearchParams(window.location.search)),
			...interactionContext,
		}),
	}
}
let sessionId: string | undefined
export function setAnalyticsSession(id: string | undefined) {
	sessionId = id
}

export function productAnalyticsFetch(input: RequestInfo | URL, init?: RequestInit) {
	if (typeof window === "undefined" || !window.location) return fetch(input, init)
	const headers = new Headers(input instanceof Request ? input.headers : undefined)
	new Headers(init?.headers).forEach((value, key) => headers.set(key, value))
	const url = new URL(input instanceof Request ? input.url : String(input), window.location.href)
	if (url.origin === window.location.origin)
		for (const [key, value] of Object.entries(productAnalyticsHeaders())) headers.set(key, value)
	return fetch(input, { ...init, headers })
}

let interactionContext: EventProperties = {}
let listening = false
let previous: URLSearchParams | null = null
const choices = new Set<string>()
let find = false
let viaPerson: string | undefined
let viaTrope: string | undefined
function selection(element: HTMLAnchorElement, type: string, id: number) {
	const { pathname: path, search } = window.location
	const params = new URLSearchParams(search)
	const grid = element.closest<HTMLElement>("[data-result-position],[data-hero]")

	const { activitySource, activityKind, activityHandle } = element.dataset
	if (activitySource === "pulse" || activitySource === "following") {
		badgeAction({ source: activitySource, type, id, activityKind, handle: activityHandle })
		return activitySource
	}
	let source = "other"
	let entity: string | undefined
	let filters: string[] = []
	if (element.closest("[data-landed-row]")) source = "newly"
	else if (element.closest("[data-pick-up]")) source = "pick-up"
	else if (element.closest('[data-feedback-area="related"]')) source = "more"
	else if (grid?.dataset.hero) {
		source = "watch-next"
		if (grid.dataset.close === "true") filters.push("close")
	} else if (path.startsWith("/discover") && grid && grid.dataset.reading !== "stale") {
		source = "discover"
		filters = chosenFilters(params, [...choices])
		if (find && choices.size) filters.push("find")
		if (choices.has("q")) filters.push(...(grid.dataset.reading ?? "").split(","))
		if (viaTrope && params.has("trope") && viaTrope !== type + "-" + id) source = "trope"
	} else if (path.startsWith("/awards")) source = "awards"
	else if (path === "/movies/top" || path === "/shows/top") source = "best"
	else if (path === "/hot") source = "hot"
	else if (path.includes("/for-you/tropes"))
		source = fromProfileTrope() ? "profile-tropes" : "for-you-tropes"
	else if (path.endsWith("/for-you") && params.has("recipe")) {
		entity = params.get("recipe")!
		source = entity.startsWith("side-") ? "taste" : "recipe"
	} else if (path.startsWith("/person/") && viaPerson && viaPerson !== type + "-" + id)
		source = "cast"
	else if (/^\/u\/[^/]+\/lists\/[^/]+$/.test(path) || /^\/lists\/[^/]+$/.test(path)) {
		source = "list"
		entity = path.split("/").pop()
	} else if (path.startsWith("/new/") || path === "/new") {
		source = "landed"
		entity = element.closest<HTMLElement>("[data-arrival]")?.dataset.arrival
	}
	badgeAction({
		source,
		type,
		id,
		filters,
		entity,
		position: Number(grid?.dataset.pagePosition || grid?.dataset.resultPosition),
		listId: grid?.dataset.exposure,
	})
	return source
}
/** Delegation covers links rendered later and keyboard activation without importing an SDK into cards. */
export function installProductInteractions() {
	if (listening || typeof document === "undefined") return
	listening = true
	document.addEventListener(
		"click",
		(event) => {
			if (!(event.target instanceof Element)) return
			if (userId) {
				const from = window.location.pathname.match(/^\/(movie|show)\/(\d+)/)
				if (from && event.target.closest("[data-fingerprint-section]"))
					badgeAction({ source: "fingerprint", type: from[1], id: Number(from[2]) })
				if (event.target.closest('section[aria-labelledby="fingerprint"] button'))
					badgeAction({ source: "taste-print" })
				if (event.target.closest(".gw-whorl")) badgeAction({ source: "portrait" })
				if (from?.[1] === "show" && event.target.closest("[data-view-toggle] button:first-child"))
					badgeAction({ type: "show", id: Number(from[2]), source: "grid" })
			}
			if (userId && event.target.closest("[data-badge-find]")) find = true
			interactionContext = {
				result_position:
					Number(
						event.target.closest<HTMLElement>("[data-result-position]")?.dataset.resultPosition,
					) || undefined,
			}
			const element = event.target.closest<HTMLElement>("[data-product-event],a[href]")
			if (!element) return
			const data = element.dataset
			if (data.productEvent === "streaming service clicked") {
				if (userId) badgeAction({ source: "stream", type: data.mediaType, id: Number(data.tmdbId) })
				captureProductEvent("streaming service clicked", {
					tmdb_id: Number(data.tmdbId),
					media_type: data.mediaType,
					provider_id: Number(data.providerId),
					country: data.country,
					offer_type: data.offerType,
				})
				return
			}
			if (!(element instanceof HTMLAnchorElement)) return
			const url = new URL(element.href, window.location.href)
			const match = url.pathname.match(/^\/(movie|show)\/(\d+)/)
			let source: string | undefined
			if (userId && url.origin === window.location.origin) {
				const from = window.location.pathname.match(/^\/(movie|show)\/(\d+)/)
				if (
					window.location.pathname.startsWith("/u/") &&
					window.location.pathname.endsWith("/tropes") &&
					url.pathname.endsWith("/for-you/tropes")
				)
					followProfileTrope(url)
				if (from) {
					const key = from[1] + "-" + from[2]
					if (url.pathname.startsWith("/person/")) viaPerson = key
					if (url.searchParams.has("trope")) viaTrope = key
				}
				if (match && !(from && from[1] === match[1] && from[2] === match[2]))
					source = selection(element, match[1], Number(match[2]))
			}
			if (url.origin === window.location.origin && match)
				captureProductEvent("title opened", {
					media_type: match[1],
					tmdb_id: Number(match[2]),
					// The opens source (Discover, Watch next, For you…) measures feature adoption (badge spec, PostHog).
					source,
					result_position:
						Number(
							element.closest<HTMLElement>("[data-result-position]")?.dataset.resultPosition,
						) || undefined,
				})
		},
		{ capture: true },
	)
}
let previousFilters = ""
export function trackDiscoveryNavigation(href: string) {
	const url = new URL(href)
	if (!url.pathname.startsWith("/discover")) {
		previousFilters = ""
		previous = null
		choices.clear()
		find = false
		return
	}
	if (previous)
		for (const k of new Set([...previous.keys(), ...url.searchParams.keys()])) {
			if (previous.get(k) !== url.searchParams.get(k)) choices.add(k)
		}
	previous = url.searchParams
	const properties = discoveryProperties(url.searchParams)
	const signature = JSON.stringify(properties)
	if (previousFilters && signature !== previousFilters)
		captureProductEvent("discovery filters changed", properties)
	previousFilters = signature
}
