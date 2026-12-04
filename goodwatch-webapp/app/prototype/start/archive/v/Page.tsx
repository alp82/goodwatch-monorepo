// PROTOTYPE (start page, round 5) - throwaway, never merge.
// Variant v, "One screen": the page. Variant k's title card, unchanged (the roll's words centered over the painted
// room, the tags, the amber dice; a tag opens the kit's one picker now), and for a member k's page as it was.
//
// A guest's page is cause and effect on one screen:
// - under the card ONE row of bigger rolled results (Ask.tsx): a rail of love toggles with the prompt "Tap the ones
//   you loved" on its top edge, "Show all" and the list's own page beside it;
// - right under it, a seam apart, "Your picks so far" (Panel.tsx): one row of dashed places in the rail's own
//   columns, filled from the first loved title;
// - a tap ties the two together (fly.ts): a small copy of the loved poster drops into "Because you loved", the seam
//   lights up, and the places fill one after another once it has landed. When the picks' row is not in sight at
//   that moment, the page moves just far enough to show both rows (never past the prompt);
// - "Show all" opens the rail into rows in place and the panel moves down; while it is out of sight the picks stand
//   as a slim bar at the screen's foot (Panel.tsx `PicksBar`), which is where the copy lands then.
// What was loved stays for the session (taste.ts), through every roll. Once the dice has scrolled out of sight, a
// small "Roll again" stands beside the prompt (a wide screen; a phone keeps the dice on the screen), and the panel's
// foot offers the roll to someone who knows none of the titles: both change the rail in place.
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type ProtoState,
	type RecKey,
	type Spark,
	type SparkPart,
	type SparkTitle,
	type StartVariant,
	type StartVariantProps,
	TagPicker,
	recKey,
	useMemberData,
	useProtoState,
} from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Caption, Kicker } from "~/ui/eyebrow"
import { PageTitle } from "~/ui/heading"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { Segmented } from "~/ui/selection/Segmented"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { type Door, type DoorKey, type Strip, doorsOf, orderDoors, tileText } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import { Ask } from "./Ask"
import { Dice, Die } from "./Dice"
import { Panel, PicksBar } from "./Panel"
import { Reel } from "./Reel"
import { ShortList, useList } from "./Results"
import { Stage } from "./Stage"
import { FLIGHT, beat, fly } from "./fly"
import { HEADER, KIND_NAME, addressOf, faceOf, footOf, gradeOf, reducedMotion, tagsSize } from "./model"
import { NUDGE_FROM, useTaste } from "./taste"
import { usePicks } from "./usePicks"
import { samePart, useRoll } from "./useRoll"

/** The server draws nothing a layout effect could change: it only runs in the browser. */
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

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
		<Kicker className="v-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "v-name" : undefined}
			className={`v-name ${
				words.name.length > 52
					? "v-name-longer v-name-longest"
					: words.name.length > 40
						? "v-name-longer"
						: words.name.length > 30
							? "v-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="v-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []
const NO_KEYS: readonly RecKey[] = []
const NOTHING: ReadonlySet<RecKey> = new Set()

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/**
 * The switcher's readout. It is mounted a moment after the page: reporting from the page's first effect, while
 * "Where to start" is still being hydrated (it hydrates by itself, later), makes React draw that section again
 * from scratch, with an error in the console.
 */
function Readout({ state }: { state: ProtoState }) {
	useProtoState(state)
	return null
}

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="v-tag-lock">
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
		<div className={wide ? "v-note v-note-wide" : "v-note"}>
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
	const guest = !member
	const page = useRef<HTMLDivElement>(null)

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
		return [others[from], others[(from + 5) % others.length]].map(wordsOfSpark)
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
		if (window.scrollY > 60)
			window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" })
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

	// A choice has landed: its tag takes the focus the picker had.
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new spark is a landed choice
	useEffect(() => {
		const want = focusTag.current
		focusTag.current = null
		if (!want) return
		const row = tagsBox.current?.querySelector<HTMLElement>(".v-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-v-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-v-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// The roll again, in reach once it has scrolled away, for as long as the spark's list is in sight. A member's
	// mark is the dice (k's); a guest's is the prompt on the rail's top edge, so the bar never lies over the two rows
	// while both are on the screen.
	const [gone, setGone] = useState({ dice: false, list: false })
	useEffect(() => {
		const dice = document.querySelector(guest ? "[data-v-askbar]" : "[data-v-dice]")
		const stage = document.querySelector(".v-stage")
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
		onDice.observe(dice)
		onStage.observe(stage)
		return () => {
			onDice.disconnect()
			onStage.disconnect()
		}
	}, [guest])
	const away = gone.dice && !gone.list
	// A guest's dice is out of sight while both rows are on the screen: the roll stands beside the prompt then.
	const [diceAway, setDiceAway] = useState(false)
	useEffect(() => {
		const dice = document.querySelector("[data-v-dice]")
		if (!guest || !dice || typeof IntersectionObserver === "undefined") return
		const watch = new IntersectionObserver(([entry]) => setDiceAway(!entry.isIntersecting), {
			rootMargin: "-72px 0px 0px 0px",
		})
		watch.observe(dice)
		return () => watch.disconnect()
	}, [guest])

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

	// The list on show: a member's two rows (k's), a guest's rail; the rest of it on "Show all".
	const list = useList(spark, door)
	const [all, setAll] = useState<string | null>(null)
	const showAll = all === list.id
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// ---------------------------------------------------------------------------------------------------------
	// A guest's taste: what they loved, and the picks it brings. Never a pick: what stands in the results above.
	const taste = useTaste()
	const listTitles = list.titles
	const above = useMemo(() => (guest ? new Set(listTitles.map(recKey)) : NOTHING), [guest, listTitles])
	const picks = usePicks(guest ? taste.keys : NO_KEYS, above)
	const lovedCount = taste.loved.length

	// The picks' panel is out of sight below (the list is open above it): the picks stand in a bar at the foot.
	const [below, setBelow] = useState(false)
	useEffect(() => {
		if (!guest || !showAll || typeof IntersectionObserver === "undefined") {
			setBelow(false)
			return
		}
		const panel = page.current?.querySelector("[data-v-panel]")
		if (!panel) return
		const watch = new IntersectionObserver(
			([entry]) => setBelow(!entry.isIntersecting && entry.boundingClientRect.top > 0),
			{ rootMargin: `0px 0px -${footOf() + 64}px 0px` },
		)
		watch.observe(panel)
		return () => watch.disconnect()
	}, [guest, showAll])
	const barOn = guest && showAll && below

	// A tap: the loved poster's copy flies to where the picks are, and the page shows both rows.
	/** The last tap that loved a title, until its copy has left. */
	const tapped = useRef<RecKey | null>(null)
	/** When that copy lands: the picks wait for it (Panel.tsx). */
	const landAt = useRef(0)
	const [fresh, setFresh] = useState<RecKey | null>(null)
	const toggle = taste.toggle
	const onLove = useCallback(
		(title: SparkTitle) => {
			if (toggle(title) !== "loved") return
			const key = recKey(title)
			tapped.current = key
			if (!reducedMotion()) landAt.current = performance.now() + FLIGHT
			setFresh(key)
		},
		[toggle],
	)
	useEffect(() => {
		if (!fresh) return
		const timer = window.setTimeout(() => setFresh((was) => (was === fresh ? null : was)), FLIGHT + 700)
		return () => window.clearTimeout(timer)
	}, [fresh])
	const lovedKeys = taste.keys
	useBrowserLayoutEffect(() => {
		const key = tapped.current
		const root = page.current
		if (!key || !root || !lovedKeys.includes(key)) return
		tapped.current = null
		const from = root.querySelector<HTMLElement>(`[data-v-ask] [data-sk-love="${key}"]`)
		const panel = root.querySelector<HTMLElement>("[data-v-panel]")
		const to = barOn
			? root.querySelector<HTMLElement>("[data-v-dock] [data-v-land]")
			: root.querySelector<HTMLElement>(`[data-v-chip="${key}"]`)
		if (from && to) {
			const image = from.querySelector("img")
			fly(root, from, to, image?.currentSrc || image?.src || null)
		}
		if (barOn) {
			beat(to, [{ transform: "scale(1)" }, { transform: "scale(1.3)", offset: 0.4 }, { transform: "scale(1)" }], 420, FLIGHT - 60)
			return
		}
		beat(
			root.querySelector("[data-v-seam]"),
			[{ opacity: 0.32 }, { opacity: 1, offset: 0.35 }, { opacity: 0.32 }],
			900,
			FLIGHT - 260,
		)
		// Both rows on one screen: when the picks' row is cut off, the page moves just far enough to show the panel,
		// and never so far that the prompt leaves.
		const bar = root.querySelector<HTMLElement>("[data-v-askbar]")
		const slots = panel?.querySelector<HTMLElement>(".v-slots")
		if (!panel || !bar || !slots) return
		const wide = window.matchMedia("(min-width: 1024px)").matches
		const floor = window.innerHeight - (wide ? 0 : footOf() - 82)
		if (slots.getBoundingClientRect().bottom <= floor - 4) return
		const over = panel.getBoundingClientRect().bottom + 8 - (window.innerHeight - footOf())
		const room = bar.getBoundingClientRect().top - HEADER - 8
		const by = Math.min(over, room)
		if (by > 16) window.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" })
	}, [lovedKeys, barOn])

	/** From the bar at the foot to the panel itself. */
	const toPanel = () => {
		const panel = page.current?.querySelector<HTMLElement>("[data-v-panel]")
		if (!panel) return
		const top = panel.getBoundingClientRect().top + window.scrollY - HEADER - 84
		window.scrollTo({ top, behavior: reducedMotion() ? "auto" : "smooth" })
	}
	/** The panel's own roll: the rail above changes in place (an open list folds, so that one starts at the top). */
	const rollHere = () => {
		if (showAll) return onRoll()
		setMenu(null)
		roll.roll()
	}

	const hold = door ? null : roll.hold
	const state: ProtoState = {
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		tag: menu === null ? "closed" : menu === "add" ? "adding a third" : `changing ${spark?.parts[menu]?.name ?? "?"}`,
		loaded: list.cards.length,
		list: showAll ? "all, as rows" : guest ? "one rail" : "two rows",
		more: list.hasMore,
		loved: guest ? (lovedCount ? taste.loved.map((title) => title.title).join(", ") : "nothing yet") : "none (member)",
		picks: guest ? (picks.failed ? "failed" : picks.loading ? `${picks.count}, more on their way` : picks.count) : "none (member)",
		nudge: guest && lovedCount >= NUDGE_FROM,
		"picks bar": barOn,
	}
	const [settled, setSettled] = useState(false)
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(true), 1500)
		return () => window.clearTimeout(timer)
	}, [])

	// The tags: the reel rolls them with the spark. The row's value is stable between rolls.
	const doorKey = door?.key
	const keptKey = hold ? keyOf(hold.part) : null
	const menuPart = typeof menu === "number" && !door ? (spark?.parts[menu] ?? null) : null
	const menuKept = !!menuPart && !!roll.hold && samePart(roll.hold.part, menuPart)
	const row: Row = useMemo(
		() => ({ parts: door ? NO_PARTS : (spark?.parts ?? NO_PARTS), link: door, kept: keptKey, open: menu }),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[spark?.parts, doorKey, keptKey, menu],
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
			<nav ref={trailBox} className="v-trail" aria-label="Rolled so far" data-v-trail>
				<Caption className="max-sm:hidden">Rolled so far</Caption>
				{trail.map((seen) => (
					<button
						key={seen.id}
						type="button"
						className="v-crumb"
						style={{ "--v-tag-hue": seen.hue ?? undefined } as CSSProperties}
						aria-current={!door && seen.id === spark?.id ? "true" : undefined}
						onClick={() => onShow(seen)}
					>
						<i aria-hidden />
						{seen.label}
					</button>
				))}
			</nav>
		) : null
	const ownPage =
		// A member's list has its page over the dice and as its last card already.
		door ? null : spark ? (
			<a href={spark.href} className="v-quiet" data-v-page>
				Its own page
				<ArrowRightIcon aria-hidden />
			</a>
		) : null

	return (
		<div ref={page} className="v-page" {...(guest ? { "data-v-guest": "" } : {})}>
			{settled && <Readout state={state} />}
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="v-name"
				guest={guest}
			>
				<div className="v-top">
					<div className="v-wrap v-strip">
						<div className="v-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="v-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="v-door-die" />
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
								<p className="v-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="v-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="v-card">
						<div className="v-words" data-start-obstacle="">
							<Reel className="v-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="v-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="v-gap" />
						<div className="v-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="v-tags-box">
								<Reel
									className="v-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="v-tag" tabIndex={live ? undefined : -1}>
												<span className="v-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="v-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="v-tag-row"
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
															className="v-tag"
															style={{ "--v-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-v-slot={live ? slot : undefined}
															data-v-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="v-tag-name font-display">{part.name}</span>
															<span className="v-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="v-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="v-tag v-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-v-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="v-tag-name">
															<span className="v-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="v-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="v-go">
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
					<div aria-hidden className="v-band" />
				</div>

				<div className="v-wrap v-results" data-start-obstacle="">
					{guest ? (
						<>
							<Ask
								list={list}
								turn={turn}
								name={words.name}
								taste={taste}
								open={showAll}
								onOpen={(on) => setAll(on ? list.id : null)}
								onLove={onLove}
								link={ownPage}
								roll={
									<button
										type="button"
										className="v-ask-roll"
										data-v-bar-roll
										aria-hidden={!diceAway}
										tabIndex={diceAway ? undefined : -1}
										aria-busy={roll.busy || undefined}
										{...(diceAway ? { "data-on": "" } : {})}
										onClick={rollHere}
									>
										<Die face={face} className="v-say-die" />
										Roll again
									</button>
								}
							/>
							<Panel taste={taste} picks={picks} fresh={fresh} landAt={landAt} busy={roll.busy} onRoll={rollHere} />
							<div className="v-trail-box">{trailNav}</div>
						</>
					) : (
						<ShortList
							list={list}
							turn={turn}
							name={words.name}
							open={showAll}
							onOpen={(on) => setAll(on ? list.id : null)}
							bar={trailNav}
							link={ownPage}
							empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
							note={door?.strip && !door.pending && door.titles.length > 0 ? <Note strip={door.strip} wide /> : null}
						/>
					)}
				</div>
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

			<div className="v-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="v-wrap">
					<div className="v-mini-in">
						<span className="v-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "v-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			{guest && <PicksBar on={barOn} picks={picks} onGo={toPanel} />}

			<div className="v-wrap v-discover-rest">
				<DiscoverLink />
			</div>

			<div className="v-after">
				{guest && <HowItWorksCorner />}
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

export const variant: StartVariant = {
	key: "v",
	name: "One screen",
	notes:
		"Cause and effect on one screen: under k's title card one rail of bigger rolled results that are love toggles (\"Tap the ones you loved\"), and a seam under it \"Your picks so far\" with one row of places in the same columns; a tap drops the poster's small copy into the panel and its places fill, and with the list opened by Show all the picks stay in sight as a bar at the screen's foot. Keeps the painted room exactly as k frames it (a member's page is k's).",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
