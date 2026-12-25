import assert from "node:assert/strict"
import { renderToStaticMarkup } from "react-dom/server"
import { matrix } from "~/ui/details/fingerprint/titles.test-support"
import { composeHeadline, segmentText } from "~/ui/details/fingerprint/headline"
import { SCALE_GROUPS, readScale } from "~/ui/details/fingerprint/scales"
import { HintLine, OfferEnd } from "./HintParts"
import { directOffers, primaryOffer, sourceScores, watchWords, whereRows } from "./title-extras"
import { TvViewProvider } from "./kit"
import TitlePanel from "./screens/TitlePanel"
import Title from "./screens/Title"
import { readTvState, transition, tvItems, writeTvParams } from "./tv-machine"
import { ownedServices, tvContextOf } from "./tv-home"

const ctx = tvContextOf(
	{
		member: false,
		startTitles: [],
		picture: null,
		tonight: [],
		shows: null,
		services: [],
	},
	null,
)
const state = readTvState(new URLSearchParams("tv=title&title=movie-603"), ctx, 1)
for (const panel of ["fingerprint", "trailer"] as const) {
	const opened = transition(state, { type: "choose", item: panel }, ctx)
	assert.equal(opened.history, "push")
	assert.deepEqual(opened.effects, [])
	assert.deepEqual(
		readTvState(writeTvParams(opened.state.screen, new URLSearchParams()), ctx).screen,
		opened.state.screen,
	)
	assert.equal(transition(opened.state, { type: "back" }, ctx).history, "back")
	const linked = readTvState(new URLSearchParams(`tv=title&title=movie-603&panel=${panel}`), ctx)
	const closed = transition(linked, { type: "choose", item: "close" }, ctx)
	assert.equal(closed.history, "replace")
	assert.equal(closed.state.focus, panel)
	assert.deepEqual(closed.state.screen, { name: "title", title: "movie-603" })
}

const offer = {
	id: 8,
	name: "Netflix",
	url: "https://www.netflix.com/title/60004480",
	type: "flatrate",
}
const rent = { ...offer, id: 2, type: "rent" }
assert.equal(primaryOffer([rent], [{ id: 2 }]), null)
assert.equal(primaryOffer([{ ...offer, id: 9 }, offer], [{ id: 8 }]), offer)
assert.equal(primaryOffer([{ ...offer, type: "ads" }], [])?.type, "ads")
const details = {
	streaming_services: [{ tmdb_id: 8, name: "Netflix", logo: "", order_default: 0 }],
	streaming_availabilities: ["", "javascript:alert(1)", "/invented", offer.url].map(
		(stream_url) => ({
			streaming_service_id: 8,
			streaming_type: "flatrate" as const,
			stream_url,
			tmdb_link: "",
			price_dollar: 0,
			quality: "HD",
		}),
	),
}
// The service's logo comes along when the catalog has one.
assert.deepEqual(directOffers(details), [{ ...offer, logo: null }])
assert.equal(
	directOffers({
		...details,
		streaming_services: [{ ...details.streaming_services[0], logo: "/netflix.png" }],
	})[0].logo,
	"/netflix.png",
)

// Where to watch: streaming only, the viewer's own first, one row per service, three at most.
const service = (id: number, name: string, type = "flatrate") => ({
	id,
	name,
	type,
	url: `https://example.com/${id}`,
})
assert.deepEqual(whereRows([], []), { rows: [], more: true })
assert.deepEqual(whereRows([service(2, "Apple TV", "rent")], []), {
	rows: [],
	more: true,
})
assert.deepEqual(whereRows([service(9, "Prime Video"), service(8, "Netflix")], [{ id: 8 }]), {
	rows: [service(8, "Netflix"), service(9, "Prime Video")],
	more: false,
})
assert.deepEqual(
	whereRows(
		[service(8, "Netflix"), service(8, "Netflix", "ads"), service(9, "Prime Video")],
		[],
	).rows.map((row) => row.name),
	["Netflix", "Prime Video"],
)
const four = [service(1, "One"), service(2, "Two"), service(3, "Three"), service(4, "Four")]
assert.deepEqual(whereRows(four, [{ id: 4 }]), {
	rows: [service(4, "Four"), service(1, "One")],
	more: true,
})
assert.deepEqual(whereRows(four.slice(0, 3), []).more, false)

// A streaming hint is a row among the offers. What it opens is the service's front page, and the key says so; the
// offer of the service's channel inside another one keeps its full name beside it.
const premiere = (from: number, site: string | null = "https://www.hbomax.com") => ({
	service: { id: 1899, ids: [384, 1899], name: "HBO Max", logo: "/h.png", site },
	type: "flatrate" as const,
	from,
})
const OUT = Date.UTC(2026, 11, 1)
const LATER = Date.UTC(2099, 11, 25)
const channel = {
	streaming_services: [
		{ tmdb_id: 1825, name: "HBO Max Amazon Channel", logo: "", order_default: 0 },
	],
	streaming_availabilities: [
		{ ...details.streaming_availabilities[3], streaming_service_id: 1825 },
	],
}
const hinted = directOffers({ ...channel, streaming_hint: premiere(OUT) })
assert.deepEqual(
	hinted.map((row) => [row.name, row.url, Boolean(row.hint)]),
	[
		["HBO Max Amazon Channel", offer.url, false],
		["HBO Max", "https://www.hbomax.com", true],
	],
)
// The person has the service under its older id: the hint leads their list and their Watch key.
assert.equal(whereRows(hinted, [{ id: 384 }]).rows[0].name, "HBO Max")
const [ownKey, plainKey] = [[{ id: 384 }], []].map((mine) => primaryOffer(hinted, mine))
assert.equal(ownKey && watchWords(ownKey), "Watch on hbomax.com")
assert.equal(plainKey && watchWords(plainKey), "Watch on HBO Max Amazon Channel")
// Before the premiere, or without a site, a hint opens nothing and no key claims to.
const nothing = { streaming_services: [], streaming_availabilities: [] }
const [before] = directOffers({ ...nothing, streaming_hint: premiere(LATER) })
const [siteless] = directOffers({ ...nothing, streaming_hint: premiere(OUT, null) })
for (const row of [before, siteless]) {
	assert.equal(row.url, null)
	assert.equal(primaryOffer([row], [{ id: 1899 }]), null)
	assert.equal(whereRows([row], []).rows.length, 1)
}
const end = (row: typeof before) =>
	renderToStaticMarkup(<OfferEnd offer={row} kind="Subscription" />)
assert.deepEqual([hinted[0], hinted[1], before, siteless].map(end), [
	"Subscription",
	"hbomax.com ↗",
	"from December 25",
	"Subscription",
])
// The source scores, written as the title page's chips write them. A 0 is a real score (Princess in Love's
// Popcornmeter is 0% from 500+ ratings); only a missing score has no chip.
assert.deepEqual(
	sourceScores(
		{
			imdb_user_score_original: 8.66,
			metacritic_meta_score_original: 73.9,
			metacritic_user_score_original: null,
			rotten_tomatoes_tomato_score_original: 88.4,
			rotten_tomatoes_audience_score_original: 0,
		} as never,
		"show",
	),
	{
		imdb: "8.7",
		mc: "73",
		mcUser: null,
		rt: "88%",
		rtUser: "0%",
		lb: null,
		lbCount: null,
	},
)

// Letterboxd: one decimal for a movie, never for a show.
const lbFields = {
	imdb_user_score_original: 8.7,
	letterboxd_url: "https://letterboxd.com/film/the-matrix/",
	letterboxd_user_score_original: 4.18,
	letterboxd_user_score_rating_count: 3178866,
} as never
assert.equal(sourceScores(lbFields, "movie").lb, "4.2")
assert.equal(sourceScores(lbFields, "movie").lbCount, 3178866)
assert.equal(sourceScores(lbFields, "show").lb, null)

const title = {
	key: "movie-603",
	title: { title: "The Matrix", media_type: "movie" as const, tmdb_id: 603 },
	missing: false,
	mine: [],
	want: false,
	seen: false,
	score: null,
	extras: {
		country: "DE",
		offers: [offer],
		trailer: null,
		fingerprint: matrix,
	},
}
const canvas = { edition: "desktop" as const, w: 1200, h: 648, scale: 1 }
const wrap = (children: React.ReactNode) =>
	renderToStaticMarkup(
		<TvViewProvider value={{ canvas, focused: "close", dispatch: () => {} }}>
			{children}
		</TvViewProvider>,
	)
const html = wrap(<Title title={title} items={tvItems(state.screen, ctx)} />)
assert.match(
	html,
	/<a href="https:\/\/www.netflix.com\/title\/60004480" target="_blank" rel="noreferrer"/,
)
assert.match(html, /data-product-event="streaming service clicked"/)
const line = (from: number) =>
	wrap(<HintLine hint={premiere(from)} size={30} />)
		.replace(/<[^>]*>/g, " ")
		.replace(/\s+/g, " ")
		.trim()
assert.equal(line(OUT), "HBO Max Premiere")
assert.equal(line(LATER), "HBO Max from December 25 Premiere")
// On the title's screen the key and the row open the front page, and are counted apart from offers.
const hintedTitle = { ...title, mine: [{ id: 1899, name: "HBO Max", logo_path: null }] }
const premiered = wrap(
	<Title
		title={{ ...hintedTitle, extras: { ...title.extras, offers: hinted } } as never}
		items={tvItems(state.screen, { ...ctx, titleOffers: 2 })}
	/>,
)
assert.match(
	premiered,
	/<a href="https:\/\/www.hbomax.com"[^>]*aria-label="Watch on hbomax.com \(opens in a new tab\)"/,
)
assert.match(premiered, /aria-label="HBO Max: Premiere, hbomax.com \(opens in a new tab\)"/)
assert.match(premiered, />hbomax.com ↗<\/a>/)
assert.match(premiered, /data-offer-type="premiere"/)
const upcoming = wrap(
	<Title
		title={{ ...hintedTitle, extras: { ...title.extras, offers: [before] } } as never}
		items={tvItems(state.screen, { ...ctx, titleOffers: 1 })}
	/>,
)
assert.doesNotMatch(upcoming, /hbomax.com|opens the service/)
assert.match(upcoming, /aria-label="HBO Max: Premiere, from December 25"/)
assert.match(html, /data-country="DE"/)
assert.match(html, /data-offer-type="flatrate"/)
assert.match(html, /Watch on Netflix/)

const fingerprint = wrap(
	<TitlePanel title={{ ...title, panel: "fingerprint" }} items={["close"]} />,
)
assert.ok(!/role="slider"|type="range"/.test(fingerprint))
const text = fingerprint.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'")
assert.ok(text.includes(segmentText(composeHeadline(matrix))))
for (const group of SCALE_GROUPS)
	for (const sc of group.scales) assert.ok(text.includes(readScale(sc, matrix).word), sc.name)
for (const area of ["Energy", "Heart", "Humor", "World", "Craft", "Style"])
	assert.ok(text.includes(area))

// A phone must remain readable even if malformed state reaches it without the URL parser.
const phonePanel = (group: number | undefined) =>
	renderToStaticMarkup(
		<TvViewProvider
			value={{
				canvas: { edition: "phone", w: 390, h: 600, scale: 1 },
				focused: "close",
				dispatch: () => {},
			}}
		>
			<TitlePanel
				title={{ ...title, panel: "fingerprint", group }}
				items={["close", "group:-1", "group:0", "group:1", "group:2"]}
			/>
		</TvViewProvider>,
	)
for (const group of [undefined, -1, 0.5, -0.5, Number.NaN, Infinity, -2, 3, 99]) {
	const rendered = phonePanel(group)
	assert.match(rendered, /data-tv-item="group:-1"[^>]*aria-pressed="true"/)
	assert.ok(
		rendered
			.replace(/<[^>]+>/g, "")
			.replace(/&#x27;/g, "'")
			.includes(segmentText(composeHeadline(matrix))),
	)
	assert.ok(!rendered.includes("<dl"))
}
for (const group of [0, 1, 2]) {
	const rendered = phonePanel(group)
	assert.match(rendered, new RegExp(`data-tv-item="group:${group}"[^>]*aria-pressed="true"`))
	assert.ok(rendered.includes(`aria-label="${SCALE_GROUPS[group].name}"`))
	for (const sc of SCALE_GROUPS[group].scales)
		assert.ok(rendered.includes(readScale(sc, matrix).word), sc.name)
}

// Watch next's Watch goes to a service the member has, out of all their saved services, not the Remote's two keys
// (which are filled up with Netflix and Prime Video). Saved Netflix, Disney+ and Paramount+ (8, 337, 20); the
// Remote has keys for the first two. The title streams on Stan (15, not saved) first, then on Paramount+.
{
	const at = (id: number, name: string) => ({ ...offer, id, name })
	const offers = [at(15, "Stan"), at(20, "Paramount+")]
	const member = { scope: { country: "AU", services: [8, 337, 20] } }
	const remoteKeys = [8, 337].map((id) => ({ id }))
	assert.equal(
		primaryOffer(offers, remoteKeys)?.id,
		15,
		"the keys alone miss the third saved service",
	)
	const mine = ownedServices(member, true)
	assert.deepEqual(mine, [8, 337, 20])
	assert.equal(
		primaryOffer(
			offers,
			mine.map((id) => ({ id })),
		)?.id,
		20,
	)
	// A default key is no subscription: saved Disney+ alone, so the Remote pads with Netflix. A title on Netflix
	// first and Disney+ second plays on Disney+.
	const padded = [at(8, "Netflix"), at(337, "Disney+")]
	const one = ownedServices({ scope: { country: "US", services: [337] } }, true)
	assert.equal(
		primaryOffer(
			padded,
			one.map((id) => ({ id })),
		)?.id,
		337,
	)
	// A guest owns nothing here, whatever the Remote's default keys are: the first streaming offer.
	assert.deepEqual(ownedServices(member, false), [])
	assert.equal(primaryOffer(padded, [])?.id, 8)
	// A member whose home read failed has no scope: no service counts as theirs.
	assert.deepEqual(ownedServices({}, true), [])
	assert.deepEqual(ownedServices(undefined, true), [])
}
