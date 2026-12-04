// PROTOTYPE (start page, round 7) - throwaway, never merge.
// Variant z4, "Taste dock": z1 ("Compact, taste on top": y1 made to fit a screen, on the owner's round 7 verdict,
// ROUND7.md) with the sticky thing moved and made into an object of its own.
//
// Kept from z1: the title card over the shorter painted room, the results as ONE rail of love toggles with one
// "Show all" link, the kit's round 7 taste read (always two or three diverse traits), no match percentages, the
// lower panel (loved, taste, recommendations with threads, the membership card as the row's last place), and the
// whole member page.
// Changed, for a guest:
// - no taste bar under the header. The taste is docked at the FOOT of the screen (Dock.tsx): a slim pill that says
//   "Tap what you loved", catches every loved poster, widens, and carries the taste as its trait words; it rises
//   into a tray with the panel's whole flow in small (fan, sentence, the first recommendations with their threads),
//   so recommendations are there without scrolling; "Open full view" goes to the real panel. The dock steps back
//   whenever the real panel is in sight, and comes back as the pill below it.
// - the sign-up moment travels: from three loved the dock's right end is the cap "Keep this taste" with the button
//   to an account (the panel keeps z1's membership card).
// - z1's bar under the header is y1's roll bar again (the roll's name and "Roll again"), nothing else.
// One amber fill per view, in this order: the dice while it is on screen (the cap's button is then the strong
// outline); else the dock's cap button while the cap is on show; else the panel card's button while that is on
// screen; else the bar's "Roll again". Whatever isn't the fill is the outline.
import { ArrowRightIcon, ChevronDownIcon, HeartIcon, InformationCircleIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type ProtoState,
	type RecKey,
	type Spark,
	type SparkPart,
	type StartVariant,
	type StartVariantProps,
	TagPicker,
	recKey,
	useMemberData,
	useProtoState,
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
import { Dock, type DockState } from "./Dock"
import { Dice, Die } from "./Dice"
import { TastePanel } from "./Panel"
import { Reel } from "./Reel"
import { type Love, ShortList, useColumns, useList } from "./Results"
import { Stage } from "./Stage"
import { LOVED_ENOUGH, useLoved } from "./loved"
import {
	GUEST_LAYOUT,
	KIND_NAME,
	MEMBER_LAYOUT,
	RAIL_HELD,
	WIDE_COLUMNS,
	addressOf,
	faceOf,
	gradeOf,
	RECS_DOCK,
	recsFor,
	reducedMotion,
	tagsSize,
} from "./model"
import { useRanked } from "./useRanked"
import { samePart, useRoll } from "./useRoll"
import { useTaste } from "./useTaste"
import "./z4.css"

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
		<Kicker className="z4-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "z4-name" : undefined}
			className={`z4-name ${
				words.name.length > 52
					? "z4-name-longer z4-name-longest"
					: words.name.length > 40
						? "z4-name-longer"
						: words.name.length > 30
							? "z4-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="z4-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="z4-tag-lock">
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
		<div className={wide ? "z4-note z4-note-wide" : "z4-note"}>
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
const NO_DOCK: DockState = { mode: "off", cap: false }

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
		// A guest taps in the results and rolls from there (the bar's roll): while the row's top edge is on screen the
		// page stays where it is, so the new posters land in sight and the panel under them stays put. From further
		// down the page goes back to where the dice stands right over the row.
		const grid = member ? null : document.querySelector("[data-z4-grid]")?.getBoundingClientRect()
		if (!grid) return window.scrollTo({ top: 0, behavior })
		if (grid.top > 60 && grid.top < window.innerHeight - 160) return
		const dice = document.querySelector("[data-z4-dice]")?.getBoundingClientRect()
		window.scrollTo({ top: Math.max(0, window.scrollY + (dice ? dice.top - 88 : grid.top - 240)), behavior })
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
		const row = tagsBox.current?.querySelector<HTMLElement>(".z4-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-z4-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-z4-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// What is in sight, for the roll bar under the header and for the page's one amber fill: the dice, the results'
	// top edge, the stage, the card that keeps the taste. (What the dock sees of the panel is the dock's own.)
	const [gone, setGone] = useState({ dice: false, edge: false, list: false, keep: true })
	const guestPage = !member
	useEffect(() => {
		const dice = document.querySelector("[data-z4-dice]")
		const stage = document.querySelector(".z4-stage")
		const edge = guestPage ? document.querySelector(".z4-results") : null
		if (!dice || !stage || typeof IntersectionObserver === "undefined") return
		// Nothing is set while nothing changes: the page's first frames stay free of updates.
		const set = (key: "dice" | "edge" | "list", value: boolean) =>
			setGone((was) => (was[key] === value ? was : { ...was, [key]: value }))
		// Several changes can arrive in one call: the last one is how things stand.
		const last = (entries: IntersectionObserverEntry[]) => entries[entries.length - 1]
		const onDice = new IntersectionObserver((entries) => set("dice", !last(entries).isIntersecting), {
			rootMargin: "-64px 0px 0px 0px",
		})
		// A guest's rail has all but gone up under the header (a strip of its posters' feet is left at most): a bar
		// there covers nothing a visitor taps. While more of the rail shows, no bar stands over it.
		const onEdge = new IntersectionObserver(
			(entries) => set("edge", !last(entries).isIntersecting && last(entries).boundingClientRect.top < 200),
			{ rootMargin: "-200px 0px 0px 0px" },
		)
		const onStage = new IntersectionObserver((entries) => set("list", !last(entries).isIntersecting), {
			rootMargin: "-220px 0px 0px 0px",
		})
		onDice.observe(dice)
		onStage.observe(stage)
		if (edge) onEdge.observe(edge)
		return () => {
			onDice.disconnect()
			onEdge.disconnect()
			onStage.disconnect()
		}
	}, [guestPage])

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

	// The list on show: a guest's rail, a member's two rows.
	const layout = guest ? GUEST_LAYOUT : MEMBER_LAYOUT
	const columns = useColumns(layout)
	const list = useList(spark, door, layout, love)
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// What the rail starts with is never one of the recommendations.
	const shownTitles = list.titles
	const blocked = useMemo<ReadonlySet<RecKey>>(() => new Set(shownTitles.slice(0, RAIL_HELD).map(recKey)), [shownTitles])
	const taste = useTaste(guest ? loved.titles : NO_LOVED)
	// The dock's tray shows the first four whatever the width; the panel as many as its row holds.
	const panelPlaces = recsFor(columns ?? layout.max)
	const allRecs = useRanked(guest ? loved.titles : NO_LOVED, blocked, Math.max(RECS_DOCK, panelPlaces), taste)
	const recs = useMemo(
		() => (allRecs.ranked.length > panelPlaces ? { ...allRecs, ranked: allRecs.ranked.slice(0, panelPlaces) } : allRecs),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[allRecs.ranked, allRecs.loading, allRecs.failed, panelPlaces],
	)

	// The dock at the foot of the screen (a guest's): what it shows just now.
	const [dock, setDock] = useState<DockState>(NO_DOCK)
	const onDock = useCallback(
		(next: DockState) =>
			setDock((was) => (was.mode === next.mode && was.cap === next.cap ? was : next)),
		[],
	)
	// The roll bar under the header: the roll's name once the dice is gone and the stage is still there (for a guest:
	// once the rail has gone up too, so the bar never stands over posters that are being tapped).
	const lovedCount = guest ? loved.titles.length : 0
	const barOn = gone.dice && !gone.list && (gone.edge || !guest)
	// The card that keeps the taste: on screen or not (it is there from three loved on).
	const kept = lovedCount >= LOVED_ENOUGH
	useEffect(() => {
		const card = kept ? document.querySelector('[data-z4-keep-card="ready"]') : null
		if (!card || typeof IntersectionObserver === "undefined") {
			setGone((was) => (was.keep ? was : { ...was, keep: true }))
			return
		}
		const onKeep = new IntersectionObserver(
			(entries) => {
				const out = entries[entries.length - 1].intersectionRatio < 0.4
				setGone((was) => (was.keep === out ? was : { ...was, keep: out }))
			},
			{ rootMargin: "-64px 0px 0px 0px", threshold: 0.4 },
		)
		onKeep.observe(card)
		return () => onKeep.disconnect()
	}, [kept])
	// The view's one amber fill, after the dice: the dock's cap while it is on show, else the panel's card.
	const capFill = gone.dice
	const cardFill = gone.dice && !dock.cap
	const rollFill = !dock.cap && gone.keep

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
		list: guest ? "a rail" : "two rows",
		more: list.hasMore,
		bar: barOn ? "the roll's name, with the roll" : "off",
		...(guest
			? {
					loved: loved.titles.length ? loved.titles.map((title) => title.title).join(", ") : "nothing yet",
					taste: taste.read.sentence.text || "no read yet",
					traits: taste.read.traits.length
						? taste.read.traits.map((trait) => `${trait.label} (${trait.reach} of ${trait.of})`).join(", ")
						: "none",
					recommendations: `${recs.ranked.length} of ${panelPlaces}${recs.loading ? ", reading" : ""}${recs.failed ? ", failed" : ""}`,
					dock: { off: "away (the panel has it)", empty: "the empty pill", handle: "the handle (the panel shows in part)", pill: "the pill", tray: "the tray, risen" }[dock.mode],
					keep: kept
						? `${dock.cap ? `the dock's cap (${capFill ? "filled" : "outlined"})` : "the panel's card"}${dock.cap ? "" : `, button ${cardFill ? "filled" : "outlined"}`}`
						: `${lovedCount} of ${LOVED_ENOUGH}`,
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
			<nav ref={trailBox} className="z4-trail" aria-label="Rolled so far" data-z4-trail>
				<Caption className="max-sm:hidden">Rolled so far</Caption>
				{trail.map((seen) => (
					<button
						key={seen.id}
						type="button"
						className="z4-crumb"
						style={{ "--z4-tag-hue": seen.hue ?? undefined } as CSSProperties}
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
		<div className="z4-page" {...(guest ? { "data-z4-guest": "" } : {})}>
			{settled && <Readout state={readout} />}
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="z4-name"
				guest={guest}
				>
				<div className="z4-top">
					<div className="z4-wrap z4-strip">
						<div className="z4-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="z4-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="z4-door-die" />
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
								<p className="z4-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="z4-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="z4-card">
						<div className="z4-words" data-start-obstacle="">
							<Reel className="z4-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="z4-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="z4-gap" />
						<div className="z4-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="z4-tags-box">
								<Reel
									className="z4-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="z4-tag" tabIndex={live ? undefined : -1}>
												<span className="z4-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="z4-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="z4-tag-row"
												data-size={tagsSize(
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
															className="z4-tag"
															style={{ "--z4-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-z4-slot={live ? slot : undefined}
															data-z4-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="z4-tag-name font-display">{part.name}</span>
															<span className="z4-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="z4-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="z4-tag z4-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-z4-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="z4-tag-name">
															<span className="z4-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="z4-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="z4-go">
								<div className="z4-go-in" {...(hold ? { "data-z4-tight": "" } : {})}>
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
					<div aria-hidden className="z4-band" />
				</div>

				<div className="z4-wrap z4-results" data-start-obstacle="">
					<ShortList
						list={list}
						layout={layout}
						columns={columns}
						guest={guest}
						turn={turn}
						name={words.name}
						bar={
							guest ? (
								<p className="z4-prompt" data-z4-prompt>
									<HeartIcon aria-hidden className="z4-prompt-heart" />
									<span>
										<span className="z4-prompt-seen">Seen any of these? </span>
										<b>Tap the ones you loved</b>
										<span className="z4-prompt-then"> and recommendations for you land below</span>.
									</span>
									<span className="z4-prompt-more">
										<InformationCircleIcon aria-hidden />
										opens a title
									</span>
								</p>
							) : (
								trailNav
							)
						}
						link={
							// A member's list has its page over the dice and as its last card already.
							door || !spark ? null : guest ? (
								<a href={spark.href} className="z4-pill z4-own" data-z4-page>
									Show all
									<ArrowRightIcon aria-hidden />
								</a>
							) : (
								<PrimaryButton variant="outline" href={spark.href} className="z4-show" data-z4-page>
									Show all
									<ArrowRightIcon aria-hidden />
								</PrimaryButton>
							)
						}
						empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
						note={door?.strip && !door.pending && door.titles.length > 0 ? <Note strip={door.strip} wide /> : null}
					/>
				</div>

				{guest && (
					<>
						{/* The door: where the Tab key goes from the results into the dock (Dock.tsx). */}
						<span className="z4-dock-door" tabIndex={-1} data-z4-dock-door="" />
						<TastePanel
							loved={loved.titles}
							taste={taste}
							recs={recs}
							count={columns === null ? null : recsFor(columns)}
							wide={columns !== null && columns >= WIDE_COLUMNS}
							fill={cardFill}
							onRemove={loved.remove}
						/>
						{/* The rolls so far: their row is there from the start, so the second roll moves nothing. */}
						<div className="z4-wrap z4-trail-row">{trailNav}</div>
					</>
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
				on={barOn}
				name={words.name}
				canRoll={gone.dice}
				rollFill={rollFill}
				rollLabel={door ? "Roll the dice" : "Roll again"}
				dieFace={face}
				onRoll={onRoll}
			/>

			{guest && (
				<Dock loved={loved.titles} taste={taste} recs={allRecs} fill={capFill} onRemove={loved.remove} onState={onDock} />
			)}

			<div className="z4-wrap z4-discover-rest">
				<DiscoverLink />
			</div>

			<div className="z4-after">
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
	key: "z4",
	name: "Taste dock",
	notes:
		"z1 with the taste docked at the foot of the screen: a slim pill that catches every loved poster, widens and says the taste in its trait words, rises into a tray with the fan, the sentence and the first recommendations on their threads, and from three loved carries the way to an account as its right end; it steps back whenever the real panel is in sight. Keeps the painted room, shorter for a guest; a member's page is y1's.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
