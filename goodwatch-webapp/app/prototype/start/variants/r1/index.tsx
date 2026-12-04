// PROTOTYPE (start page, round 8) - throwaway, never merge.
// Variant r1, "Taste row": round 8's careful reference, on the owner's verdict on round 7 (ROUND8.md). Base: z4,
// "Taste dock" (z1's compact page, the kit's taste read, no match percentages, one "Show all", and the dock at the
// foot of the screen that catches every loved poster and rises into a tray; the dock is kept as it behaves).
// Changed, for everyone:
// - the strip on top is one short line: "Find something to watch. How it works", and "How it works" opens the intro
//   film right here (HowLink.tsx);
// - a phone's title card reads top to bottom without a picture in it: the line above, the name, its line, the tags,
//   the dice; the sofa stands under the dice, behind the top edge of the results. The tags stand on one line
//   wherever they fit one (model.ts `tagsFit`).
// Changed, for a guest:
// - the results' top edge says "Tap the ones you loved" and nothing else, with air over and under it;
// - hearts: one on each loved poster in the results, one on the loved posters where they are kept (the newest of
//   the hand, in the taste row and in the dock). None in the prompt, on a label or on the way to an account;
// - what stands under the results is TasteRow.tsx: ONE band (the loved posters, the taste as two or three trait
//   columns, and the way to keep it as the band's closing cell, the site's light button), and right under it the
//   recommendations as plain poster cards on a lit surface, in the band's own columns, each with a thin bar in its
//   traits' colors. No threads, no frames, no card in a card.
// One amber fill per view: the dice while it is on screen; else the dock's cap button while the cap is on show; else
// the bar's "Roll again". The taste row's own button is the light one, always.
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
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
import { HowLink } from "./HowLink"
import { Reel } from "./Reel"
import { type Love, ShortList, useColumns, useList } from "./Results"
import { Stage } from "./Stage"
import { TasteRow } from "./TasteRow"
import { LOVED_ENOUGH, useLoved } from "./loved"
import {
	GUEST_LAYOUT,
	KIND_NAME,
	MEMBER_LAYOUT,
	RAIL_HELD,
	RECS_ASKED,
	addressOf,
	faceOf,
	gradeOf,
	reducedMotion,
	tagsFit,
} from "./model"
import { useRanked } from "./useRanked"
import { samePart, useRoll } from "./useRoll"
import { useTaste } from "./useTaste"
import "./r1.css"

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
		<Kicker className="r1-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "r1-name" : undefined}
			className={`r1-name ${
				words.name.length > 52
					? "r1-name-longer r1-name-longest"
					: words.name.length > 40
						? "r1-name-longer"
						: words.name.length > 30
							? "r1-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="r1-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="r1-tag-lock">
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
		<div className={wide ? "r1-note r1-note-wide" : "r1-note"}>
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
		const grid = member ? null : document.querySelector("[data-r1-grid]")?.getBoundingClientRect()
		if (!grid) return window.scrollTo({ top: 0, behavior })
		if (grid.top > 60 && grid.top < window.innerHeight - 160) return
		const dice = document.querySelector("[data-r1-dice]")?.getBoundingClientRect()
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
		const row = tagsBox.current?.querySelector<HTMLElement>(".r1-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-r1-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-r1-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// What is in sight, for the roll bar under the header and for the page's one amber fill: the dice, the results'
	// top edge, the stage. (What the dock sees of the taste row is the dock's own.)
	const [gone, setGone] = useState({ dice: false, edge: false, list: false })
	const guestPage = !member
	useEffect(() => {
		const dice = document.querySelector("[data-r1-dice]")
		const stage = document.querySelector(".r1-stage")
		const edge = guestPage ? document.querySelector(".r1-results") : null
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
	// More than stand anywhere: the taste row takes each trait's own from them, the dock's tray the first four.
	const allRecs = useRanked(guest ? loved.titles : NO_LOVED, blocked, RECS_ASKED, taste)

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
	const kept = lovedCount >= LOVED_ENOUGH
	// The view's one amber fill, after the dice: the dock's cap while it is on show, else the bar's "Roll again". The
	// taste row's own button is the site's light one, so it never takes the fill.
	const capFill = gone.dice
	const rollFill = !dock.cap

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
					recommendations: `${allRecs.ranked.length} read${allRecs.loading ? ", reading" : ""}${allRecs.failed ? ", failed" : ""}`,
					dock: { off: "away (the taste row has it)", empty: "the empty pill", handle: "the handle (the taste row shows in part)", pill: "the pill", tray: "the tray, risen" }[dock.mode],
					keep: kept
						? dock.cap
							? `the dock's cap (${capFill ? "filled" : "outlined"})`
							: "the taste row's light button"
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
	// A phone: the tags' room, one line or two (r1.css `.r1-card[data-r1-tagl]`).
	const tagLines = door
		? 1
		: tagsFit(
				(spark?.parts ?? NO_PARTS).map((part) => part.name),
				spark?.parts.length === 2,
			).lines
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
			<nav ref={trailBox} className="r1-trail" aria-label="Rolled so far" data-r1-trail>
				<Caption className="max-sm:hidden">Rolled so far</Caption>
				{trail.map((seen) => (
					<button
						key={seen.id}
						type="button"
						className="r1-crumb"
						style={{ "--r1-tag-hue": seen.hue ?? undefined } as CSSProperties}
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
		<div className="r1-page" {...(guest ? { "data-r1-guest": "" } : {})}>
			{settled && <Readout state={readout} />}
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="r1-name"
				guest={guest}
				>
				<div className="r1-top">
					<div className="r1-wrap r1-strip">
						<div className="r1-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="r1-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="r1-door-die" />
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
								<p className="r1-pitch">
									<b>Find something to watch.</b> <HowLink />
								</p>
							)}
						</div>
						<div className="r1-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="r1-card" {...(tagLines === 2 ? { "data-r1-tagl": 2 } : {})}>
						<div className="r1-words" data-start-obstacle="">
							<Reel className="r1-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="r1-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="r1-gap" />
						<div className="r1-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="r1-tags-box">
								<Reel
									className="r1-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="r1-tag" tabIndex={live ? undefined : -1}>
												<span className="r1-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="r1-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="r1-tag-row"
												data-size={
													tagsFit(
														value.parts.map((part) => part.name),
														value.parts.length === 2,
													).size
												}
											>
												{value.parts.map((part, slot) => {
													const kept = value.kept === keyOf(part)
													return (
														<button
															key={keyOf(part)}
															type="button"
															className="r1-tag"
															style={{ "--r1-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-r1-slot={live ? slot : undefined}
															data-r1-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="r1-tag-name font-display">{part.name}</span>
															<span className="r1-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="r1-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="r1-tag r1-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-r1-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="r1-tag-name">
															<span className="r1-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="r1-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="r1-go">
								<div className="r1-go-in" {...(hold ? { "data-r1-tight": "" } : {})}>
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
					<div aria-hidden className="r1-band" />
				</div>

				<div className="r1-wrap r1-results" data-start-obstacle="">
					<ShortList
						list={list}
						layout={layout}
						columns={columns}
						guest={guest}
						turn={turn}
						name={words.name}
						bar={
							guest ? (
								<p className="r1-prompt" data-r1-prompt>
									Tap the ones you loved
								</p>
							) : (
								trailNav
							)
						}
						link={
							// A member's list has its page over the dice and as its last card already.
							door || !spark ? null : guest ? (
								<a href={spark.href} className="r1-pill r1-own" data-r1-page>
									Show all
									<ArrowRightIcon aria-hidden />
								</a>
							) : (
								<PrimaryButton variant="outline" href={spark.href} className="r1-show" data-r1-page>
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
						<span className="r1-dock-door" tabIndex={-1} data-r1-dock-door="" />
						<TasteRow loved={loved.titles} taste={taste} recs={allRecs} onRemove={loved.remove} />
						{/* The rolls so far: their row is there from the start, so the second roll moves nothing. */}
						<div className="r1-wrap r1-trail-row">{trailNav}</div>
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

			<div className="r1-wrap r1-discover-rest">
				<DiscoverLink />
			</div>

			<div className="r1-after">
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
	key: "r1",
	name: "Taste row",
	notes:
		"Under the results one calm band says it all: the loved posters, the taste as two or three coloured trait words with their small lead-in words, and the way to keep it as the band's closing cell; right under it the recommendations stand as plain cards in the band's own columns on a lit surface, each with a thin bar in its traits' colours, and not a single thread. Keeps the painted room (shorter for a guest; on a phone the tags and the dice stand right under the name and the sofa after them) and z4's dock; a member's page is y1's.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
