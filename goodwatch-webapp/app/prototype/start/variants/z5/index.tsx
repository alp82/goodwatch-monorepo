// PROTOTYPE (start page, round 7) - throwaway, never merge.
// Variant z5, "Your taste card": a variation on z2 ("Side by side", from y1), on the owner's round 7 verdict.
//
// The idea: the right column stops being a list of zones and becomes ONE crafted object, the visitor's taste card,
// which is also the sign-up moment.
// - The room is z2's short one: the name, its line, then one row with the tags and the amber dice, the sofa under it.
// - The band (from 1100 px): left, the rolled results as ONE row of five (two small arrows bring the next five),
//   each poster a love toggle, and under them "Recommended for you": one row of cards on its own lit tray, each
//   with small dots in the colors of the traits it has (Recs.tsx). Right, sticky: the taste card (Card.tsx). The
//   loved posters as a small fan with hearts; the taste as two or three trait words set very large, one per line,
//   each in its color, a soft light of the same colors behind them; at its foot the count to three, then the button
//   "Keep this card". A loved poster flies sideways into the card's fan.
// - Below 1100 px: the results rail, then the card (full width, compact), then the recommendations; the one slim
//   bar under the header (Bar.tsx) carries the loved posters and the traits whenever the card is out of sight.
// Round 7's fixed points: no match percentages anywhere; the taste is the kit's round 7 read (always two or three
// traits); "Show all" is one link to the spark's page; a member's page is y1's under the shorter room.
import { ArrowRightIcon, ChevronDownIcon, HeartIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type ProtoState,
	type RecKey,
	type Spark,
	type SparkPart,
	type StartVariant,
	type StartVariantProps,
	TASTE_FACTS,
	TagPicker,
	recKey,
	traitsOf,
	useMemberData,
	useProtoState,
	useTasteRead,
} from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Caption, Kicker } from "~/ui/eyebrow"
import { PageTitle } from "~/ui/heading"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { Segmented } from "~/ui/selection/Segmented"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { type Door, type DoorKey, type Strip, doorsOf, orderDoors, tileText } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import { Bar } from "./Bar"
import { TasteCard } from "./Card"
import { Dice, Die } from "./Dice"
import { RecsRow } from "./Recs"
import { Reel } from "./Reel"
import { type Love, ShortList, useColumns, useList } from "./Results"
import { Stage } from "./Stage"
import { type Hot, NO_HOT, NO_WORDS } from "./hot"
import { LOVED_ENOUGH, useLoved } from "./loved"
import {
	GUEST_LAYOUT,
	KIND_NAME,
	MEMBER_LAYOUT,
	REC_PLACES,
	REC_RAIL,
	addressOf,
	faceOf,
	gradeOf,
	reducedMotion,
	shortOf,
	tagsSize,
	tagsWide,
} from "./model"
import { useRanked } from "./useRanked"
import { samePart, useRoll } from "./useRoll"
import "./z5.css"

/** What the words on the stage say: a spark, or one of a member's lists. */
type Words = { id: string; kicker: string; name: string; line: string }

const wordsOfSpark = (spark: Spark): Words => ({
	id: spark.id,
	kicker: spark.personal ? "From your taste" : "How about",
	name: spark.label,
	line: spark.line ?? (spark.because ? `${spark.because}.` : ""),
})

const wordsOfDoor = (door: Door): Words => ({
	id: `door:${door.key}`,
	kicker: "Yours",
	name: door.label,
	line: door.note,
})

const head = (words: Words, live: boolean) => (
	<>
		<Kicker className="z5-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "z5-name" : undefined}
			className={`z5-name ${
				words.name.length > 52
					? "z5-name-longer z5-name-longest"
					: words.name.length > 40
						? "z5-name-longer"
						: words.name.length > 30
							? "z5-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="z5-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="z5-tag-lock">
			<path d="M3.9 5.4V3.9a2.1 2.1 0 0 1 4.2 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
			<rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.4" fill="currentColor" />
		</svg>
	)
}

/** The tags' row as the reel shows it. */
type Row = {
	parts: SparkPart[]
	/** A member's list instead of tags: the way to its page. */
	link: Door | null
	/** The kept tag ("mood:cozy"), if any. */
	kept: string | null
	/** The tag whose choices are open. */
	open: number | "add" | null
}

/** What a member's list says when it is short or empty, and where to go. */
function Note({ strip, wide }: { strip: Strip; wide?: boolean }) {
	return (
		<div className={wide ? "z5-note z5-note-wide" : "z5-note"}>
			<div className="min-w-0 flex-1">
				<p className="text-sm font-bold text-white sm:text-[15px]">{strip.title}</p>
				{strip.body ? <p className="mt-0.5 text-sm text-gray-400">{strip.body}</p> : null}
			</div>
			{strip.ctas.length ? (
				<div className="flex flex-wrap gap-2">
					{strip.ctas.map((cta) => (
						<Link
							key={cta.href}
							to={cta.href}
							discover="none"
							className="inline-flex h-9 shrink-0 items-center justify-center rounded-full px-4 text-sm font-semibold text-gray-200 ring-1 ring-inset ring-white/15 outline-none hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
						>
							{cta.label}
						</Link>
					))}
				</div>
			) : null}
		</div>
	)
}

/**
 * The switcher's readout. It reports through a context around the whole page, and a change of that context while
 * "Where to start" is still being hydrated (it hydrates by itself, later) makes React draw that section again from
 * scratch, with an error in the console. So the readout starts a moment after the page has.
 */
function Readout({ state }: { state: ProtoState }) {
	useProtoState(state)
	return null
}

const NO_LOVED: never[] = []

/** How many recommendations stand at this width; null until the browser says. */
function usePlaces(): number | null {
	const [places, setPlaces] = useState<number | null>(null)
	useEffect(() => {
		const read = () => setPlaces(REC_PLACES.find(([query]) => window.matchMedia(query).matches)?.[1] ?? REC_RAIL)
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	return places
}

function Page({
	sparks,
	seed,
	titles,
	browse,
	member,
}: StartVariantProps & { member: MemberStartData | null }) {
	const [params] = useSearchParams()
	const roll = useRoll(sparks, params.get("spark"))
	const viewer = usePathViewer()

	// A member's own lists, in the doors' usual order (the ones with titles first), fixed from the first render.
	const doors = useMemo(() => (member ? doorsOf(member, viewer) : []), [member, viewer])
	const [doorOrder] = useState(() => orderDoors(doors).map((door) => door.key))
	const [open, setOpen] = useState<{ door: DoorKey | null; turns: number }>(() => {
		const asked = params.get("door")
		return { door: doors.find((door) => door.key === asked)?.key ?? null, turns: 0 }
	})
	const door = doors.find((d) => d.key === open.door) ?? null
	const spark = roll.spark
	const turn = roll.turn + open.turns

	const words: Words = useMemo(
		() =>
			door
				? wordsOfDoor(door)
				: spark
					? wordsOfSpark(spark)
					: { id: "none", kicker: "One moment", name: "Find something to watch", line: "The dice are warming up." },
		// A door's words are fixed by its key.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[door?.key, spark],
	)

	// The names that flick past while the reel turns: two others of the deal.
	const past = useMemo(() => {
		const others = sparks.filter((s) => s.id !== words.id)
		if (others.length < 2) return []
		const from = turn % others.length
		return [others[from], others[(from + 5) % others.length]].map((other) => wordsOfSpark(other))
		// Only a new roll picks new ones.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [turn])

	// The tag whose choices are open (its place in the spark's tags, or "add"), and the button the picker hangs from.
	const [menu, setMenu] = useState<number | "add" | null>(null)
	const menuAnchor = useRef<HTMLElement | null>(null)
	const tagsBox = useRef<HTMLDivElement>(null)
	/** The tag that takes the focus once a choice has landed ("first": whichever stands first). */
	const focusTag = useRef<string | null>(null)

	const toTop = () => {
		if (window.scrollY <= 60) return
		const behavior = reducedMotion() ? "auto" : "smooth"
		// A guest taps in the results and rolls from there (the bar's roll): while the first row is on screen the page
		// stays where it is, so the new posters land in sight and the card beside them stays put. From deeper in the
		// list the page goes back to the results' top edge, under the bar that names the roll.
		const grid = member ? null : document.querySelector("[data-z5-grid]")?.getBoundingClientRect()
		if (!grid) return window.scrollTo({ top: 0, behavior })
		if (grid.top > -80 && grid.top < window.innerHeight - 160) return
		window.scrollTo({ top: Math.max(0, window.scrollY + grid.top - 168), behavior })
	}
	const showDoor = (key: DoorKey | null) => {
		if (key === open.door) return
		setMenu(null)
		setOpen((was) => ({ door: key, turns: was.turns + 1 }))
	}
	const onRoll = () => {
		toTop()
		setMenu(null)
		// A roll from one of the member's lists leaves the list: the spark that comes is the page again.
		if (open.door) setOpen((was) => ({ door: null, turns: was.turns }))
		roll.roll()
	}
	const onShow = (next: Spark) => {
		toTop()
		setMenu(null)
		if (open.door) {
			// Back to the spark that was on show all along: the list hands over to it.
			if (next.id === spark?.id) return showDoor(null)
			setOpen((was) => ({ door: null, turns: was.turns }))
		}
		roll.show(next)
	}
	/** A tag's choice lands like a roll. `focus`: the tag that takes the keyboard's focus once it has. */
	const onPick = (next: Spark, focus: string | null) => {
		focusTag.current = focus
		setMenu(null)
		roll.show(next)
	}
	const onTag = (slot: number | "add", anchor: HTMLElement) => {
		menuAnchor.current = anchor
		setMenu((was) => (was === slot ? null : slot))
	}

	// The address carries the roll, without a navigation: nothing is read again.
	const sparkId = spark?.id
	useEffect(() => {
		if (!sparkId) return
		const address = addressOf(window.location.search, { seed, spark: sparkId, door: open.door })
		if (address !== window.location.search)
			window.history.replaceState(window.history.state, "", address + window.location.hash)
	}, [sparkId, open.door, seed])

	// A choice has landed: its tag takes the focus the menu had.
	useEffect(() => {
		const want = focusTag.current
		focusTag.current = null
		if (!want) return
		const row = tagsBox.current?.querySelector<HTMLElement>(".z5-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-z5-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-z5-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// The roll again, in reach once the dice has scrolled away, for as long as the spark's list is in sight (the duel
	// and the sections under it are not the roll's).
	// And, for a guest, whether the taste card's own fan and words are in sight (under the bar, over a phone's dock).
	const [gone, setGone] = useState({ dice: false, list: false, taste: false })
	useEffect(() => {
		const dice = document.querySelector("[data-z5-dice]")
		const stage = document.querySelector(".z5-stage")
		const taste = document.querySelector("[data-z5-taste-part]")
		if (!dice || !stage || typeof IntersectionObserver === "undefined") return
		// Nothing is set while nothing changes: the page's first frames stay free of updates.
		const onDice = new IntersectionObserver(
			([entry]) => setGone((was) => (was.dice === !entry.isIntersecting ? was : { ...was, dice: !entry.isIntersecting })),
			{ rootMargin: "-64px 0px 0px 0px" },
		)
		const onStage = new IntersectionObserver(
			([entry]) => setGone((was) => (was.list === !entry.isIntersecting ? was : { ...was, list: !entry.isIntersecting })),
			{ rootMargin: "-220px 0px 0px 0px" },
		)
		const onTaste = new IntersectionObserver(
			([entry]) => setGone((was) => (was.taste === !entry.isIntersecting ? was : { ...was, taste: !entry.isIntersecting })),
			// Under the header and the bar; on a phone, over the dock.
			{ rootMargin: `-126px 0px -${window.matchMedia("(max-width: 767.98px)").matches ? 96 : 16}px 0px` },
		)
		onDice.observe(dice)
		onStage.observe(stage)
		if (taste) onTaste.observe(taste)
		return () => {
			onDice.disconnect()
			onStage.disconnect()
			onTaste.disconnect()
		}
	}, [])
	const away = gone.dice && !gone.list

	// The room's shelf: the member's own titles, or today's, without any the list is showing (a member's list on
	// show leaves the shelf to their other lists).
	const shelf = useMemo(() => {
		const all = member
			? memberShelf(
					{
						wishlist: door?.key === "wishlist" ? null : member.wishlist,
						continue: door?.key === "continue" ? null : member.continue,
						forYou: door?.key === "forYou" ? null : member.forYou,
					},
					titles,
				)
			: titles
		const shown = new Set(
			door
				? door.titles.map((t) => `${t.card.media_type}:${t.card.tmdb_id}`)
				: (spark?.titles ?? []).map((t) => `${t.media_type}:${t.tmdb_id}`),
		)
		return all.filter((t) => !shown.has(`${t.media_type}:${t.tmdb_id}`))
		// The door's titles only change when its list arrives.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [member, titles, spark, door?.key, door?.pending])

	// A guest's loved titles (the session's), and their posters as the toggles.
	const guest = !member
	const loved = useLoved()
	const love = useMemo<Love | null>(
		() => (guest ? { isLoved: loved.isLoved, toggle: loved.toggle } : null),
		[guest, loved.isLoved, loved.toggle],
	)

	// The list on show, kept short: a member's two rows, a guest's one rail. "Show all" is the spark's own page.
	const layout = guest ? GUEST_LAYOUT : MEMBER_LAYOUT
	const columns = useColumns(layout)
	const list = useList(spark, door, layout, love)
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// What the results show: never one of the recommendations.
	const shownTitles = list.titles
	const short = shortOf(layout, columns)
	const blocked = useMemo<ReadonlySet<RecKey>>(() => new Set(shownTitles.slice(0, short).map(recKey)), [shownTitles, short])
	const taste = useTasteRead(guest ? loved.titles : NO_LOVED)
	const places = usePlaces()
	const recs = useRanked(guest ? loved.titles : NO_LOVED, blocked, places ?? REC_RAIL, taste)
	// The traits of the taste each recommendation has itself: its dots, and what it lights on the card.
	const { traits: tasteTraits, version: factsVersion } = taste
	// biome-ignore lint/correctness/useExhaustiveDependencies: `factsVersion` moves when facts arrive
	const recHas = useMemo(
		() => new Map(recs.ranked.map((pick) => [recKey(pick.title), traitsOf({ traits: tasteTraits }, TASTE_FACTS, recKey(pick.title))])),
		[recs.ranked, tasteTraits, factsVersion],
	)
	// What a pointer or the focus is on: a trait on the card, or a recommendation. Each lights the other.
	const [hot, setHot] = useState<Hot>(NO_HOT)
	const litWords = useMemo(
		() => (hot.word !== null ? [hot.word] : hot.rec !== null ? (recHas.get(hot.rec as RecKey) ?? NO_WORDS) : NO_WORDS),
		[hot, recHas],
	)
	// The bar carries the taste while the card's own words can't be seen.
	const barTaste = guest && loved.titles.length > 0 && gone.taste && !gone.list
	const toTaste = () => {
		const card = document.querySelector("[data-z5-tcard]")?.getBoundingClientRect()
		if (card) window.scrollTo({ top: Math.max(0, window.scrollY + card.top - 136), behavior: reducedMotion() ? "auto" : "smooth" })
	}

	const [settled, setSettled] = useState(false)
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(true), 1500)
		return () => window.clearTimeout(timer)
	}, [])

	const hold = door ? null : roll.hold
	const readout: ProtoState = {
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		tag: menu === null ? "closed" : menu === "add" ? "adding a third" : `changing ${spark?.parts[menu]?.name ?? "?"}`,
		loaded: list.cards.length,
		list: guest ? "one rail" : "two rows",
		bar: barTaste ? "the taste" : away ? "the roll" : "hidden",
		...(guest
			? {
					loved: loved.titles.length ? loved.titles.map((title) => title.title).join(", ") : "nothing yet",
					taste: taste.sentence.text || "no read yet",
					traits: taste.traits.length
						? taste.traits.map((trait) => `${trait.label} (${trait.reach} of ${trait.of})`).join(", ")
						: "none",
					recommendations: `${recs.ranked.length} of ${places ?? REC_RAIL}${recs.loading ? ", reading" : ""}${recs.failed ? ", failed" : ""}`,
					card: loved.titles.length >= LOVED_ENOUGH ? "Keep this card" : `${loved.titles.length} of ${LOVED_ENOUGH} loved`,
					pointing: hot.word ?? hot.rec ?? "nothing",
				}
			: {}),
	}

	// The tags: the reel rolls them with the spark. The row's value is stable between rolls.
	const doorKey = door?.key
	const keptKey = hold ? keyOf(hold.part) : null
	const menuSlot = menu
	const menuPart = typeof menu === "number" && !door ? (spark?.parts[menu] ?? null) : null
	const menuKept = !!menuPart && !!roll.hold && samePart(roll.hold.part, menuPart)
	const row: Row = useMemo(
		() => ({ parts: door ? NO_PARTS : (spark?.parts ?? NO_PARTS), link: door, kept: keptKey, open: menuSlot }),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[spark?.parts, doorKey, keptKey, menuSlot],
	)
	const face = faceOf(spark?.id ?? "none")
	// The rolls so far, the latest first: the one on show stays in sight, and the one before it is right beside it.
	const trail = roll.visited.length > 1 ? [...roll.visited].reverse() : []
	const trailBox = useRef<HTMLElement>(null)
	const trailSize = trail.length
	useEffect(() => {
		if (trailSize && trailBox.current) trailBox.current.scrollLeft = 0
	}, [trailSize])

	const trailNav =
		trail.length > 0 ? (
			<nav ref={trailBox} className="z5-trail" aria-label="Rolled so far" data-z5-trail>
				<Caption className="max-sm:hidden">Rolled so far</Caption>
				{trail.map((seen) => (
					<button
						key={seen.id}
						type="button"
						className="z5-crumb"
						style={{ "--z5-tag-hue": seen.hue ?? undefined } as CSSProperties}
						aria-current={!door && seen.id === spark?.id ? "true" : undefined}
						onClick={() => onShow(seen)}
					>
						<i aria-hidden />
						{seen.label}
					</button>
				))}
			</nav>
		) : null

	return (
		<div className="z5-page">
			{settled && <Readout state={readout} />}
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="z5-name"
				guest={guest}
				>
				<div className="z5-top">
					<div className="z5-wrap z5-strip">
						<div className="z5-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="z5-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="z5-door-die" />
														Something new
													</>
												),
											},
											...doorOrder.flatMap((key) => {
												const d = doors.find((x) => x.key === key)
												return d ? [{ key: d.key as string, label: d.label }] : []
											}),
										]}
									/>
								</div>
							) : (
								<p className="z5-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						{member && (
							<div className="z5-discover-top" data-start-obstacle="">
								<DiscoverLink />
							</div>
						)}
					</div>

					<div className="z5-card">
						<div className="z5-words" data-start-obstacle="">
							<Reel className="z5-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="z5-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="z5-gap" />
						<div className="z5-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="z5-tags-box">
								<Reel
									className="z5-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="z5-tag" tabIndex={live ? undefined : -1}>
												<span className="z5-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="z5-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="z5-tag-row"
												data-size={tagsSize(
													value.parts.map((part) => part.name),
													value.parts.length === 2,
												)}
												data-wide={tagsWide(
													value.parts.map((part) => part.name),
													value.parts.length === 2,
												)}
											>
												{value.parts.map((part, slot) => {
													const kept = value.kept === keyOf(part)
													return (
														<button
															key={keyOf(part)}
															type="button"
															className="z5-tag"
															style={{ "--z5-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-z5-slot={live ? slot : undefined}
															data-z5-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="z5-tag-name font-display">{part.name}</span>
															<span className="z5-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="z5-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="z5-tag z5-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-z5-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="z5-tag-name">
															<span className="z5-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="z5-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="z5-go">
								<div className="z5-go-in" {...(hold ? { "data-z5-tight": "" } : {})}>
									<Dice
										face={face}
										turn={roll.turn}
										busy={roll.busy}
										note={hold ? (roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`) : null}
										label={door ? "Roll the dice" : "Roll again"}
										onRoll={onRoll}
									/>
								</div>
							</div>
						</div>
					</div>
					<div aria-hidden className="z5-band" />
				</div>

				{guest ? (
					<div className="z5-wrap z5-duo">
						<div className="z5-results" data-start-obstacle="">
							<ShortList
								list={list}
								layout={layout}
								columns={columns}
								guest
								turn={turn}
								name={words.name}
								bar={
									<p className="z5-prompt" data-z5-prompt>
										<HeartIcon aria-hidden className="z5-prompt-heart" />
										<span>
											<span className="z5-prompt-lead">Seen any of these? </span>
											<b>Tap the ones you loved</b>
											<span className="z5-prompt-then z5-prompt-below"> and your taste card fills in below</span>
											<span className="z5-prompt-then z5-prompt-beside"> and your taste card fills in</span>.
										</span>
									</p>
								}
								link={
									spark ? (
										<a href={spark.href} className="z5-pill" data-z5-page>
											Show all
											<ArrowRightIcon aria-hidden />
										</a>
									) : null
								}
								empty={null}
							/>
						</div>
						<aside className="z5-side" data-start-obstacle="">
							<TasteCard
								loved={loved.titles}
								taste={taste}
								lit={litWords}
								hot={hot.word}
								onHot={(word) => setHot(word ? { word, rec: null } : NO_HOT)}
								onRemove={loved.remove}
							/>
						</aside>
						<div className="z5-recs-row" data-start-obstacle="">
							<RecsRow
								traits={taste.traits}
								recs={recs}
								has={recHas}
								count={places}
								some={loved.titles.length > 0}
								hot={hot}
								onHot={setHot}
							/>
						</div>
						{/* The rolls so far: their row is there from the start, so the second roll moves nothing. */}
						<div className="z5-trail-row">
							{trailNav}
							<div className="z5-trail-discover">
								<DiscoverLink />
							</div>
						</div>
					</div>
				) : (
					<div className="z5-wrap z5-results" data-start-obstacle="">
						<ShortList
							list={list}
							layout={layout}
							columns={columns}
							guest={false}
							turn={turn}
							name={words.name}
							bar={trailNav}
							link={
								// A member's list has its page over the dice and as its last card already.
								door ? null : spark ? (
									<PrimaryButton variant="outline" href={spark.href} className="z5-show" data-z5-page>
										Show all
										<ArrowRightIcon aria-hidden />
									</PrimaryButton>
								) : null
							}
							empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
							note={door?.strip && !door.pending && door.titles.length > 0 ? <Note strip={door.strip} wide /> : null}
						/>
					</div>
				)}
			</Stage>

			{spark && !door && (
				<TagPicker
					spark={spark}
					slot={menu ?? 0}
					anchorRef={menuAnchor}
					open={menu !== null}
					onClose={() => setMenu(null)}
					onChoose={(choice, next, byKey) => onPick(next, byKey ? `${choice.part.kind}:${choice.part.key}` : null)}
					kept={menuKept}
					canKeep={menuKept || (!!menuPart && roll.canKeep(menuPart))}
					onToggleKeep={() => menuPart && roll.toggleKeep(menuPart)}
					onRemove={(next) => onPick(next, "first")}
				/>
			)}

			<Bar
				on={away || barTaste}
				name={words.name}
				face={face}
				label={door ? "Roll the dice" : "Roll again"}
				onRoll={onRoll}
				roll={away}
				taste={barTaste}
				loved={loved.titles}
				traits={taste.traits}
				onTaste={toTaste}
			/>

			<div className="z5-wrap z5-discover-rest" {...(guest ? { "data-z5-guest": "" } : {})}>
				<DiscoverLink />
			</div>

			<div className="z5-after">
				{!member && <HowItWorksCorner />}
				<StartBrowse data={browse} />
			</div>
		</div>
	)
}

function Guest(props: StartVariantProps) {
	return <Page {...props} member={null} />
}

function Member({ start, later, ...rest }: MemberVariantProps) {
	const data = useMemberData(start, later)
	return <Page {...rest} member={data} />
}

const variant: StartVariant = {
	key: "z5",
	name: "Your taste card",
	notes:
		"z2 with its right column turned into one object: the visitor's taste card (the loved posters as a fan, the taste as two or three huge trait words in their colors over a soft light of the same colors, and at its foot the count to three, then the white Keep this card button; the dice stays the one amber fill), sticky beside ONE row of results; the recommendations moved out of it, under the results, tied to the card by dots in the traits' colors. Keeps the painted room, z2's short one: the tags and the dice share a row, the sofa stands right over the band.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
