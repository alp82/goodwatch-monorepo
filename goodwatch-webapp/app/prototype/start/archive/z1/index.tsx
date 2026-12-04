// PROTOTYPE (start page, round 7) - throwaway, never merge.
// Variant z1, "Compact, taste on top": y1 ("Loved, taste, for you") made to fit a screen, on the owner's round 7
// verdict (ROUND7.md). The careful, direct answer to that list.
//
// Kept from y1: the title card over the painted room ("How about", the spark's name as the H1, its line, its tags as
// large hued words that open the kit's one picker, the single amber dice), the results as love toggles, the loved
// titles for the session, the panel's three parts and its threads, and the whole member page.
// Changed, for a guest:
// - compact: the room is shorter (the dice sits right over the results, the sofa between them), the results are ONE
//   row as a rail (Results.tsx), and the panel under it is lower (Panel.tsx): at 1440 x 900 the dice, the row and the
//   panel down to the recommendations' upper half are on the first screen;
// - no match percentages anywhere; the taste is the kit's round 7 read (always two or three diverse traits);
// - one "Show all" link, to the spark's own page, at the rail's top right;
// - sticky: one slim bar under the header (Bar.tsx) shows the loved posters and the taste's words whenever the
//   panel's taste is out of sight, and is where a loved poster flies to then; y1's roll bar is merged into it;
// - the sign-up nudge is a membership card at the end of the recommendations' row (Panel.tsx `Keep`).
// One amber fill per view, in this order: the dice while it is on screen; else the keep card's button while that is
// on screen; else the bar's "Roll again". Whatever isn't the fill is the outline.
import { ArrowRightIcon, ChevronDownIcon, HeartIcon, InformationCircleIcon, PlusIcon } from "@heroicons/react/20/solid"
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
import { Dice, Die } from "./Dice"
import { TastePanel } from "./Panel"
import { Reel } from "./Reel"
import { type Love, ShortList, useColumns, useList } from "./Results"
import { Stage } from "./Stage"
import { setFlightHome } from "./flight"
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
	recsFor,
	reducedMotion,
	tagsSize,
} from "./model"
import { useRanked } from "./useRanked"
import { samePart, useRoll } from "./useRoll"
import { useTaste, wordsOf } from "./useTaste"
import "./z1.css"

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
		<Kicker className="z1-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "z1-name" : undefined}
			className={`z1-name ${
				words.name.length > 52
					? "z1-name-longer z1-name-longest"
					: words.name.length > 40
						? "z1-name-longer"
						: words.name.length > 30
							? "z1-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="z1-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="z1-tag-lock">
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
		<div className={wide ? "z1-note z1-note-wide" : "z1-note"}>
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
		const grid = member ? null : document.querySelector("[data-z1-grid]")?.getBoundingClientRect()
		if (!grid) return window.scrollTo({ top: 0, behavior })
		if (grid.top > 60 && grid.top < window.innerHeight - 160) return
		const dice = document.querySelector("[data-z1-dice]")?.getBoundingClientRect()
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
		const row = tagsBox.current?.querySelector<HTMLElement>(".z1-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-z1-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-z1-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// What is in sight, for the one sticky bar and for the page's one amber fill: the dice, the results' top edge,
	// the stage, the panel's taste (a guest's), the card that keeps the taste.
	const [gone, setGone] = useState({ dice: false, edge: false, list: false, taste: false, keep: true })
	const guestPage = !member
	useEffect(() => {
		const dice = document.querySelector("[data-z1-dice]")
		const stage = document.querySelector(".z1-stage")
		const edge = guestPage ? document.querySelector(".z1-results") : null
		const taste = guestPage ? document.querySelector("[data-z1-taste]") : null
		if (!dice || !stage || typeof IntersectionObserver === "undefined") return
		// Nothing is set while nothing changes: the page's first frames stay free of updates.
		const set = (key: "dice" | "edge" | "list" | "taste", value: boolean) =>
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
		// The taste counts as in sight while enough of it is to be read, under the header and the bar's place and over
		// a phone's dock: a good third of the wide panel's tall column, most of a phone's short one.
		const phone = window.matchMedia("(max-width: 767.98px)").matches
		const enough = phone ? 0.6 : 0.35
		const onTaste = new IntersectionObserver((entries) => set("taste", last(entries).intersectionRatio < enough), {
			rootMargin: `-72px 0px -${phone ? 96 : 20}px 0px`,
			threshold: [0, 0.35, 0.6, 0.85],
		})
		onDice.observe(dice)
		onStage.observe(stage)
		if (edge) onEdge.observe(edge)
		if (taste) onTaste.observe(taste)
		return () => {
			onDice.disconnect()
			onEdge.disconnect()
			onStage.disconnect()
			onTaste.disconnect()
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
	const tasteWords = useMemo(() => wordsOf(taste.read), [taste.read])
	const recs = useRanked(guest ? loved.titles : NO_LOVED, blocked, recsFor(columns ?? layout.max), taste)

	// The one sticky bar. The taste's face whenever something is loved and the panel's taste is out of sight; else
	// the roll's name once the dice is gone and the stage is still there (for a guest: once the rail has gone up too,
	// so the bar never stands over posters that are being tapped).
	const lovedCount = guest ? loved.titles.length : 0
	const showTaste = lovedCount > 0 && gone.taste
	const showName = gone.dice && !gone.list && (gone.edge || !guest)
	const barOn = showTaste || showName
	// A poster loved now flies to the place in sight: the bar while the panel's taste is out of sight.
	const tasteOut = guest && gone.taste
	useEffect(() => {
		setFlightHome(tasteOut ? "bar" : "panel")
	}, [tasteOut])
	// The card that keeps the taste: on screen or not (it is there from three loved on).
	const kept = lovedCount >= LOVED_ENOUGH
	useEffect(() => {
		const card = kept ? document.querySelector('[data-z1-keep-card="ready"]') : null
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
	const toPanel = () => {
		const panel = document.querySelector(".z1-panel")?.getBoundingClientRect()
		if (!panel) return
		// Under the header and this bar's place (it may stay, with the roll's name), a strip of the row above it.
		window.scrollTo({ top: Math.max(0, window.scrollY + panel.top - 128), behavior: reducedMotion() ? "auto" : "smooth" })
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
		list: guest ? "a rail" : "two rows",
		more: list.hasMore,
		bar: barOn ? `${showTaste ? "taste" : "name"}${gone.dice ? ", with the roll" : ""}` : "off",
		...(guest
			? {
					loved: loved.titles.length ? loved.titles.map((title) => title.title).join(", ") : "nothing yet",
					taste: taste.read.sentence.text || "no read yet",
					traits: taste.read.traits.length
						? taste.read.traits.map((trait) => `${trait.label} (${trait.reach} of ${trait.of})`).join(", ")
						: "none",
					recommendations: `${recs.ranked.length} of ${recsFor(columns ?? layout.max)}${recs.loading ? ", reading" : ""}${recs.failed ? ", failed" : ""}`,
					keep: kept ? `the card, button ${gone.dice ? "filled" : "outlined"}` : `${lovedCount} of ${LOVED_ENOUGH}`,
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
			<nav ref={trailBox} className="z1-trail" aria-label="Rolled so far" data-z1-trail>
				<Caption className="max-sm:hidden">Rolled so far</Caption>
				{trail.map((seen) => (
					<button
						key={seen.id}
						type="button"
						className="z1-crumb"
						style={{ "--z1-tag-hue": seen.hue ?? undefined } as CSSProperties}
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
		<div className="z1-page">
			{settled && <Readout state={readout} />}
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="z1-name"
				guest={guest}
				>
				<div className="z1-top">
					<div className="z1-wrap z1-strip">
						<div className="z1-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="z1-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="z1-door-die" />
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
								<p className="z1-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="z1-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="z1-card">
						<div className="z1-words" data-start-obstacle="">
							<Reel className="z1-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="z1-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="z1-gap" />
						<div className="z1-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="z1-tags-box">
								<Reel
									className="z1-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="z1-tag" tabIndex={live ? undefined : -1}>
												<span className="z1-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="z1-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="z1-tag-row"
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
															className="z1-tag"
															style={{ "--z1-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-z1-slot={live ? slot : undefined}
															data-z1-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="z1-tag-name font-display">{part.name}</span>
															<span className="z1-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="z1-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="z1-tag z1-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-z1-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="z1-tag-name">
															<span className="z1-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="z1-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="z1-go">
								<div className="z1-go-in" {...(hold ? { "data-z1-tight": "" } : {})}>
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
					<div aria-hidden className="z1-band" />
				</div>

				<div className="z1-wrap z1-results" data-start-obstacle="">
					<ShortList
						list={list}
						layout={layout}
						columns={columns}
						guest={guest}
						turn={turn}
						name={words.name}
						bar={
							guest ? (
								<p className="z1-prompt" data-z1-prompt>
									<HeartIcon aria-hidden className="z1-prompt-heart" />
									<span>
										<span className="z1-prompt-seen">Seen any of these? </span>
										<b>Tap the ones you loved</b>
										<span className="z1-prompt-then"> and recommendations for you land below</span>.
									</span>
									<span className="z1-prompt-more">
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
								<a href={spark.href} className="z1-pill z1-own" data-z1-page>
									Show all
									<ArrowRightIcon aria-hidden />
								</a>
							) : (
								<PrimaryButton variant="outline" href={spark.href} className="z1-show" data-z1-page>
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
						<TastePanel
							loved={loved.titles}
							taste={taste}
							recs={recs}
							count={columns === null ? null : recsFor(columns)}
							wide={columns !== null && columns >= WIDE_COLUMNS}
							fill={gone.dice}
							onRemove={loved.remove}
						/>
						{/* The rolls so far: their row is there from the start, so the second roll moves nothing. */}
						<div className="z1-wrap z1-trail-row">{trailNav}</div>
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
				face={showTaste ? "taste" : "name"}
				name={words.name}
				loved={guest ? loved.titles : NO_LOVED}
				words={tasteWords}
				reading={taste.reading}
				canRoll={gone.dice}
				rollFill={gone.keep}
				rollLabel={door ? "Roll the dice" : "Roll again"}
				dieFace={face}
				onRoll={onRoll}
				onSee={toPanel}
			/>

			<div className="z1-wrap z1-discover-rest">
				<DiscoverLink />
			</div>

			<div className="z1-after">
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
	key: "z1",
	name: "Compact, taste on top",
	notes:
		"y1 made to fit one screen: a shorter room with the dice right over the results, the results as one rail, and a lower panel (loved, taste, recommendations with threads) whose last card keeps the taste; one slim bar under the header carries the loved posters and the taste's words whenever the panel is out of sight. Keeps the painted room, shorter for a guest; a member's page is y1's.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
