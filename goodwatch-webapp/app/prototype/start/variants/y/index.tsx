// PROTOTYPE (start page, round 5) - throwaway, never merge.
// Variant y, "It learns you": the owner's round 5 request on variant k's title card, with a panel that visibly gets
// to know the visitor.
//
// Kept from k, as it was: the roll's words centered over the painted room ("How about", the spark's name as the H1,
// its line, its two or three tags as large hued words, the amber dice), the room framed high and narrow, the address
// that carries the roll, the roll in reach in a bar once the dice has scrolled away, and the whole member page (their
// lists as a pill group, eight posters across, posters that open titles, no panel). A tag opens the kit's one picker
// (`<TagPicker>`), as in round 4.
// For a guest (ROUND5.md), as in variant u: the rolled results ARE the quiz (two rows of bigger posters, every one
// the kit's LovePoster; one plain sentence on the results' top edge says so, "Show all" and "Its own page" beside it
// as quiet pills), the loved titles live for the session (loved.ts) and stay through every roll.
// This variant's own:
// - the panel under the results has two parts (Panel.tsx): "Your taste so far" (the loved titles small, and a read
//   of what they share in plain words, taste.ts) beside "Your picks so far" (ranked again with every loved title:
//   the picks that share the most learned qualities first, each naming the ones it shares; picks.ts);
// - the dice can use the taste: from two loved titles "Roll something for me" stands beside "Roll again" whenever
//   the pool holds a roll whose tags the loved titles belong to (taste.ts `sparksFor`). The roll it brings says so
//   over its name, and its fitting tags carry a small heart.
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { HeartIcon, InformationCircleIcon } from "@heroicons/react/20/solid"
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
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Caption, Kicker } from "~/ui/eyebrow"
import { PageTitle } from "~/ui/heading"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { Segmented } from "~/ui/selection/Segmented"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { type Door, type DoorKey, type Strip, doorsOf, orderDoors, tileText } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import { Dice, Die, ForMe } from "./Dice"
import { TastePanel } from "./Panel"
import { Reel } from "./Reel"
import { type Love, ShortList, useColumns, useList } from "./Results"
import { Stage } from "./Stage"
import { FACTS, useFactsVersion } from "./facts"
import { LOVED_ENOUGH, useLoved } from "./loved"
import {
	GUEST_LAYOUT,
	KIND_NAME,
	MEMBER_LAYOUT,
	SHORT_ROWS,
	addressOf,
	faceOf,
	fetchSpark,
	gradeOf,
	picksFor,
	reducedMotion,
	tagsSize,
	tokenOfPart,
	warmPosters,
} from "./model"
import { sparksFor, tagShares, textOf } from "./taste"
import { usePicks } from "./usePicks"
import { samePart, useRoll } from "./useRoll"
import { useTaste } from "./useTaste"
import "./y.css"

/** What the words on the stage say: a spark, or one of a member's lists. */
type Words = { id: string; kicker: string; name: string; line: string }

/** `mine`: the roll was chosen for what the visitor loved ("Roll something for me"). */
const wordsOfSpark = (spark: Spark, mine = false): Words => ({
	id: spark.id,
	kicker: spark.personal ? "From your taste" : mine ? "For your taste" : "How about",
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
		<Kicker className="y-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "y-name" : undefined}
			className={`y-name ${
				words.name.length > 52
					? "y-name-longer y-name-longest"
					: words.name.length > 40
						? "y-name-longer"
						: words.name.length > 30
							? "y-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="y-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="y-tag-lock">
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
	/** The tags of a roll for the visitor that fit what they loved ("mood:dark,genre:comedy"). */
	fits: string
	/** The tag whose choices are open. */
	open: number | "add" | null
}

/** What a member's list says when it is short or empty, and where to go. */
function Note({ strip, wide }: { strip: Strip; wide?: boolean }) {
	return (
		<div className={wide ? "y-note y-note-wide" : "y-note"}>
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
	/** The roll the visitor's taste chose, and the tags of it the loved titles belong to (their id tokens). */
	const [mine, setMine] = useState<{ id: string; matched: readonly string[] } | null>(null)
	const isMine = !!spark && mine?.id === spark.id

	const words: Words = useMemo(
		() =>
			door
				? wordsOfDoor(door)
				: spark
					? wordsOfSpark(spark, isMine)
					: { id: "none", kicker: "One moment", name: "Find something to watch", line: "The dice are warming up." },
		// A door's words are fixed by its key.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[door?.key, spark, isMine],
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
		// stays where it is, so the new posters land in sight and the panel under them stays put. From deeper in the
		// list the page goes back to the results' top edge, under the bar that names the roll.
		const grid = member ? null : document.querySelector("[data-y-grid]")?.getBoundingClientRect()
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
		const row = tagsBox.current?.querySelector<HTMLElement>(".y-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-y-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-y-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// The roll again, in reach once the dice has scrolled away, for as long as the spark's list is in sight (the duel
	// and the sections under it are not the roll's).
	const [gone, setGone] = useState({ dice: false, list: false })
	useEffect(() => {
		const dice = document.querySelector("[data-y-dice]")
		const stage = document.querySelector(".y-stage")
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

	// The list on show: two rows, and the rest of it on "Show all".
	const layout = guest ? GUEST_LAYOUT : MEMBER_LAYOUT
	const columns = useColumns(layout)
	const list = useList(spark, door, layout, love)
	const [all, setAll] = useState<string | null>(null)
	const showAll = all === list.id
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// What the results show (the two rows; everything loaded once "Show all" is open): never one of the picks.
	const shownTitles = list.titles
	const short = (columns ?? layout.max) * SHORT_ROWS
	const blocked = useMemo<ReadonlySet<RecKey>>(
		() => new Set((showAll ? shownTitles : shownTitles.slice(0, short)).map(recKey)),
		[shownTitles, showAll, short],
	)
	const taste = useTaste(guest ? loved.titles : NO_LOVED)
	const picks = usePicks(guest ? loved.titles : NO_LOVED, blocked, picksFor(columns ?? layout.max), taste)

	// "Roll something for me": the pool's rolls whose tags the loved titles belong to, without the ones already
	// rolled. Offered from two loved titles, and only while there is one.
	const pool = roll.pool
	const entries = useMemo(() => {
		const all = new Map<string, { id: string; label: string }>()
		for (const list of pool?.values() ?? []) for (const entry of list) all.set(entry.id, entry)
		return [...all.values()]
	}, [pool])
	const factsVersion = useFactsVersion()
	const lovedTitles = loved.titles
	const fitting = useMemo(() => {
		if (!guest || lovedTitles.length < 2 || !entries.length) return []
		const shares = tagShares(
			FACTS,
			lovedTitles.map((title) => ({ key: recKey(title), year: title.release_year ?? null })),
		)
		const kinds = new Set(lovedTitles.map((title) => title.media_type))
		return sparksFor(entries, shares, kinds.size > 1 ? null : kinds.has("show") ? "shows" : "movies")
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `factsVersion` moves when facts arrive
	}, [guest, lovedTitles, entries, factsVersion])
	const [lost, setLost] = useState<readonly string[]>([])
	const forMe = useMemo(() => {
		const rolled = new Set([...roll.visited.map((was) => was.id), ...lost])
		return fitting.filter((entry) => !rolled.has(entry.id))
	}, [fitting, roll.visited, lost])
	const [forMeBusy, setForMeBusy] = useState(false)
	const onForMe = async () => {
		if (forMeBusy || !forMe.length) return
		// One of the best few, so two visitors with one taste don't get one roll.
		const best = forMe.filter((entry) => entry.score >= forMe[0].score - 0.45).slice(0, 6)
		const choice = best[Math.floor(Math.random() * best.length)]
		setForMeBusy(true)
		try {
			const next = await fetchSpark(choice.id)
			if (!next || next.parts.length < 2 || next.parts.length > 3) {
				setLost((was) => [...was, choice.id])
				return
			}
			warmPosters(next, 14)
			setMine({ id: next.id, matched: choice.matched })
			onShow(next)
		} catch (error) {
			console.error("Start prototype (y): rolling for the taste failed", error)
		} finally {
			setForMeBusy(false)
		}
	}
	const fits =
		isMine && spark && mine
			? spark.parts
					.filter((part) => mine.matched.includes(tokenOfPart(spark, part) ?? ""))
					.map(keyOf)
					.join(",")
			: ""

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
		list: showAll ? "all" : "two rows",
		more: list.hasMore,
		...(guest
			? {
					loved: loved.titles.length ? loved.titles.map((title) => title.title).join(", ") : "nothing yet",
					taste: textOf(taste.read) || "no read yet",
						shared: taste.learned.keys.length
							? `${taste.learned.keys.join(", ")} (${taste.learned.among} of ${taste.learned.count})`
							: "nothing",
						picks: `${picks.ranked.length} of ${picksFor(columns ?? layout.max)}${picks.loading ? ", reading" : ""}${picks.failed ? ", failed" : ""}`,
						forMe: forMe.length ? `${forMe.length} rolls fit, best: ${forMe[0].label}` : "no roll fits (control hidden)",
					foot: loved.titles.length >= LOVED_ENOUGH ? "the sign-up nudge" : `${loved.titles.length} of ${LOVED_ENOUGH}`,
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
		() => ({ parts: door ? NO_PARTS : (spark?.parts ?? NO_PARTS), link: door, kept: keptKey, open: menuSlot, fits }),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[spark?.parts, doorKey, keptKey, menuSlot, fits],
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
			<nav ref={trailBox} className="y-trail" aria-label="Rolled so far" data-y-trail>
				<Caption className="max-sm:hidden">Rolled so far</Caption>
				{trail.map((seen) => (
					<button
						key={seen.id}
						type="button"
						className="y-crumb"
						style={{ "--y-tag-hue": seen.hue ?? undefined } as CSSProperties}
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
		<div className="y-page">
			{settled && <Readout state={readout} />}
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="y-name"
				guest={guest}
				>
				<div className="y-top">
					<div className="y-wrap y-strip">
						<div className="y-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="y-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="y-door-die" />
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
								<p className="y-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="y-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="y-card">
						<div className="y-words" data-start-obstacle="">
							<Reel className="y-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="y-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="y-gap" />
						<div className="y-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="y-tags-box">
								<Reel
									className="y-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="y-tag" tabIndex={live ? undefined : -1}>
												<span className="y-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="y-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="y-tag-row"
												data-size={tagsSize(
													value.parts.map((part) => part.name),
													value.parts.length === 2,
												)}
											>
												{value.parts.map((part, slot) => {
													const kept = value.kept === keyOf(part)
													const fit = value.fits.split(",").includes(keyOf(part))
													return (
														<button
															key={keyOf(part)}
															type="button"
															className="y-tag"
															style={{ "--y-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}${fit ? ", fits what you loved" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-y-slot={live ? slot : undefined}
															data-y-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="y-tag-name font-display">{part.name}</span>
															<span className="y-tag-foot">
																{kept && <Lock />}
																{fit && <HeartIcon aria-hidden className="y-tag-heart" />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="y-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="y-tag y-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-y-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="y-tag-name">
															<span className="y-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="y-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="y-go">
								<div className="y-go-in" {...(hold ? { "data-y-tight": "" } : {})}>
									<Dice
										face={face}
										turn={roll.turn}
										busy={roll.busy}
										note={hold ? (roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`) : null}
										label={door ? "Roll the dice" : "Roll again"}
										onRoll={onRoll}
									/>
									{forMe.length > 0 && <ForMe busy={forMeBusy} onRoll={onForMe} />}
								</div>
							</div>
						</div>
					</div>
					<div aria-hidden className="y-band" />
				</div>

				<div className="y-wrap y-results" data-start-obstacle="">
					<ShortList
						list={list}
						layout={layout}
						columns={columns}
						guest={guest}
						turn={turn}
						name={words.name}
						open={showAll}
						onOpen={(on) => setAll(on ? list.id : null)}
						bar={
							guest ? (
								<p className="y-prompt" data-y-prompt>
									<HeartIcon aria-hidden className="y-prompt-heart" />
									<span>
										Seen any of these? <b>Tap the ones you loved</b>
										<span className="y-prompt-then"> and your picks land below</span>.
									</span>
									<span className="y-prompt-more">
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
							door ? null : spark ? (
								<a href={spark.href} className={guest ? "y-pill y-own" : "y-quiet"} data-y-page>
									Its own page
									<ArrowRightIcon aria-hidden />
								</a>
							) : null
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
							picks={picks}
							count={columns === null ? null : picksFor(columns)}
							onRemove={loved.remove}
						/>
						{/* The rolls so far: their row is there from the start, so the second roll moves nothing. */}
						<div className="y-wrap y-trail-row">{trailNav}</div>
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

			<div className="y-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="y-wrap">
					<div className="y-mini-in">
						<span className="y-mini-name">{words.name}</span>
						{forMe.length > 0 && <ForMe busy={forMeBusy} onRoll={onForMe} tabIndex={away ? undefined : -1} />}
						<button
							type="button"
							className={primaryButtonClass("pill", "y-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="y-wrap y-discover-rest">
				<DiscoverLink />
			</div>

			<div className="y-after">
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
	key: "y",
	name: "It learns you",
	notes:
		"Under variant k's title card the rolled results are the quiz, and the panel under them visibly gets to know the guest: every loved title drops into \"Your taste so far\" and sharpens a plain-words read of what they share, the picks beside it are ranked again by those qualities and name the ones they share, and from two loved titles the dice can roll something for that taste. Keeps the painted room exactly as k frames it; a member's page is k's.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
