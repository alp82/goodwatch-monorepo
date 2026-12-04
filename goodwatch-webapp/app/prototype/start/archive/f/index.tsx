// PROTOTYPE (start page, round 2) - throwaway, never merge.
// Variant f, "Roll in the room": variant b's one roll, inside the whole painted room of today's start page.
//
// - The room stands at its generous size: the window, the sofa, the lamp and the bookcase with its covers. Where
//   today's page has the search field and the mood picker, the roll's words stand on a soft veil (b's header block:
//   the name as the H1, its line, its parts to keep, the dice, the next two to pick).
// - A roll relights the room in the spark's color (ui/start/lighting), and the covers on the bookcase flip to the
//   spark's titles (ui/start/room/ShelfCovers).
// - Where today's page has the ledge on the floor, the results rise: their bar (the rolls so far, the list's own
//   page) and the first row of posters stand on the floor in front of the sofa, inside the painting, and the list
//   goes on under it as the page. Stage.tsx and f.css size the room so that row is on the first screen.
// - Everything else is b's: the reels, Keep, the trail, `?spark=` in the address, the sticky bar, a member's lists as
//   a pill group over the roll.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type Spark,
	type SparkPart,
	type SparkTitle,
	type StartVariant,
	type StartVariantProps,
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
import { type Door, type DoorKey, doorsOf, orderDoors, tileText } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"
import { Dice, Die } from "./Dice"
import { Reel } from "./Reel"
import { DoorResults, type Freeze, HandOver, SparkResults } from "./Results"
import { Stage } from "./Stage"
import { KIND_NAME, addressOf, faceOf, gradeOf, reducedMotion, shelfOf } from "./model"
import { type Roll, samePart, useRoll } from "./useRoll"
import "./f.css"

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
		<Kicker className="f-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "f-name" : undefined}
			className={`f-name ${words.name.length > 30 ? "f-name-long" : ""}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const NO_PARTS: SparkPart[] = []

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const line = (words: Words) => <p className="f-line-text">{words.line}</p>

/** A small padlock, drawn for 12 px: open while a part can be kept, closed once it is. */
function Lock({ closed }: { closed: boolean }) {
	return (
		<svg viewBox="0 0 12 12" aria-hidden>
			<path
				d={closed ? "M3.9 5.4V3.9a2.1 2.1 0 0 1 4.2 0v1.5" : "M3.9 5.4V3.4a2.1 2.1 0 0 1 4.1-.6"}
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
			/>
			<rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.4" fill="currentColor" />
		</svg>
	)
}

/** A spark of one part with the part's own name: the part says what it is ("A trope", a story pattern). */
const ALONE: Record<SparkPart["kind"], { name: string; foot: string }> = {
	trope: { name: "A trope", foot: "Story pattern" },
	mood: { name: "A mood", foot: "How it feels" },
	theme: { name: "A theme", foot: "What it's about" },
	style: { name: "A style", foot: "How it's made" },
	genre: { name: "A genre", foot: "Genre" },
	era: { name: "A decade", foot: "Era" },
	place: { name: "A country", foot: "From" },
}

/** One part of the spark: the word in its color, what kind of thing it is, and (when other sparks share it) Keep. */
function Part({
	part,
	first,
	live,
	roll,
	alone,
	onKeep,
}: {
	part: SparkPart
	first: boolean
	live: boolean
	roll: Roll
	/** The part is the whole spark and carries its name: it says what kind of thing it is instead. */
	alone: boolean
	onKeep: (part: SparkPart) => void
}) {
	const kept = live && !!roll.hold && samePart(roll.hold.part, part)
	const can = live && (kept || roll.canKeep(part))
	const body = (
		<>
			<span className="f-part-name">{alone ? ALONE[part.kind].name : part.name}</span>
			<span className="f-part-foot">
				{alone ? ALONE[part.kind].foot : KIND_NAME[part.kind]}
				{/* Until the pool says which parts can be kept, the word keeps its room, unseen. */}
				{(can || (live && !roll.ready)) && (
					<span className="f-keep" {...(can ? {} : { "data-off": "", "aria-hidden": true })}>
						<Lock closed={kept} />
						{kept ? "Kept" : "Keep"}
					</span>
				)}
			</span>
		</>
	)
	const style = { "--f-part-hue": part.hue ?? undefined } as CSSProperties
	return (
		<>
			{!first && (
				<span aria-hidden className="f-plus">
					+
				</span>
			)}
			{can ? (
				<button
					type="button"
					className="f-part"
					style={style}
					aria-pressed={kept}
					title={
						kept
							? `Rolls keep ${part.name}. Press to let go.`
							: `Keep ${part.name}: the next rolls all have it. ${part.description ?? ""}`
					}
					data-f-keep={part.key}
					data-f-part={live ? `${part.kind}:${part.key}` : undefined}
					onClick={() => onKeep(part)}
				>
					{body}
				</button>
			) : (
				<div
					className="f-part"
					style={style}
					title={part.description ?? undefined}
					data-f-part={live ? `${part.kind}:${part.key}` : undefined}
				>
					{body}
				</div>
			)}
		</>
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
	const freeze: Freeze = useRef<(() => void) | null>(null)
	const roll = useRoll(sparks, params.get("spark"), freeze)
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
		return [others[from], others[(from + 5) % others.length]].map(wordsOfSpark)
		// Only a new roll picks new ones.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [turn])

	const toTop = () => {
		if (window.scrollY > 60)
			window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" })
	}
	const showDoor = (key: DoorKey | null) => {
		if (key === open.door) return
		freeze.current?.()
		setOpen((was) => ({ door: key, turns: was.turns + 1 }))
	}
	const onRoll = () => {
		toTop()
		// A roll from one of the member's lists leaves the list: the spark that comes is the page again.
		if (open.door) setOpen((was) => ({ door: null, turns: was.turns }))
		roll.roll()
	}
	const onShow = (next: Spark) => {
		toTop()
		if (open.door) {
			// Back to the spark that was on show all along: the list hands over to it.
			if (next.id === spark?.id) return showDoor(null)
			setOpen((was) => ({ door: null, turns: was.turns }))
		}
		roll.show(next)
	}

	// The address carries the roll, without a navigation: nothing is read again.
	const sparkId = spark?.id
	useEffect(() => {
		if (!sparkId) return
		const address = addressOf(window.location.search, { seed, spark: sparkId, door: open.door })
		if (address !== window.location.search)
			window.history.replaceState(window.history.state, "", address + window.location.hash)
	}, [sparkId, open.door, seed])

	// The roll again, in reach once the dice has scrolled away.
	const [away, setAway] = useState(false)
	useEffect(() => {
		const dice = document.querySelector("[data-f-dice]")
		if (!dice || typeof IntersectionObserver === "undefined") return
		const observer = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting), {
			rootMargin: "-64px 0px 0px 0px",
		})
		observer.observe(dice)
		return () => observer.disconnect()
	}, [])

	// The room's shelf. On a roll: the spark's own titles from further down its list, so no cover repeats a poster
	// near the room; they come with the first page of its results, and the covers flip to them (until then the shelf
	// keeps what it had). On one of a member's lists: their own titles, without any the list is showing.
	const [firstPage, setFirstPage] = useState<{ id: string; titles: readonly SparkTitle[] } | null>(null)
	const onFirstPage = useCallback(
		(id: string, list: readonly SparkTitle[]) => setFirstPage({ id, titles: list }),
		[],
	)
	const wanted = useMemo((): readonly ShelfTitle[] | null => {
		const all = member ? memberShelf(member, titles) : titles
		if (!door) {
			if (!spark) return all
			return firstPage?.id === spark.id ? shelfOf(firstPage.titles, all) : null
		}
		const shown = new Set(door.titles.map((t) => `${t.card.media_type}:${t.card.tmdb_id}`))
		return all.filter((t) => !shown.has(`${t.media_type}:${t.tmdb_id}`))
		// The door's titles only change when its list arrives.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [member, titles, spark, firstPage, door?.key, door?.pending])
	const lastShelf = useRef<readonly ShelfTitle[]>([])
	if (wanted) lastShelf.current = wanted
	const shelf = lastShelf.current

	useProtoState({
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		next: roll.next.map((s) => s.label).join(" / ") || "on its way",
	})

	// The parts: a kept one stands first and stays put while the others roll with the spark.
	const parts = door ? NO_PARTS : roll.parts
	const hold = door ? null : roll.hold
	const held = (hold && parts.find((part) => samePart(part, hold.part))) || null
	const doorKey = door?.key
	const row = useMemo(
		() => ({
			parts: held ? parts.filter((part) => part !== held) : parts,
			held: !!held,
			link: door,
			alone: parts.length === 1 && sameName(parts[0].name, words.name),
		}),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[parts, held, doorKey, words.name],
	)
	// Keeping or letting go of a part moves the words: each glides from where it stood (transform only).
	const partsBox = useRef<HTMLDivElement>(null)
	const stood = useRef<{ at: Map<string, number>; focus: string } | null>(null)
	const onKeep = (part: SparkPart) => {
		const at = new Map<string, number>()
		for (const el of partsBox.current?.querySelectorAll<HTMLElement>("[data-f-part]") ?? [])
			at.set(el.dataset.fPart ?? "", el.getBoundingClientRect().left)
		stood.current = { at, focus: `${part.kind}:${part.key}` }
		roll.toggleKeep(part)
	}
	const holdToken = hold?.token
	useLayoutEffect(() => {
		const was = stood.current
		stood.current = null
		if (!was || !partsBox.current) return
		for (const el of partsBox.current.querySelectorAll<HTMLElement>("[data-f-part]")) {
			const key = el.dataset.fPart ?? ""
			if (key === was.focus) el.focus({ preventScroll: true })
			const from = was.at.get(key)
			if (from === undefined || reducedMotion()) continue
			const dx = from - el.getBoundingClientRect().left
			if (Math.abs(dx) > 1)
				el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
					duration: 360,
					easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
				})
		}
	}, [holdToken])
	const face = faceOf(spark?.id ?? "none")
	// The rolls so far, the latest first: the one on show stays in sight, and the one before it is right beside it.
	const trail = roll.visited.length > 1 ? [...roll.visited].reverse() : []
	// (A phone scrolls the bar's run, a wider screen the trail itself.)
	const trailBox = useRef<HTMLElement>(null)
	const runBox = useRef<HTMLDivElement>(null)
	const trailSize = trail.length
	useEffect(() => {
		if (!trailSize) return
		if (trailBox.current) trailBox.current.scrollLeft = 0
		if (runBox.current) runBox.current.scrollLeft = 0
	}, [trailSize])

	return (
		<div className="f-page">
			<Stage grade={door ? null : gradeOf(spark)} hue={door ? null : (spark?.hue ?? null)} shelf={shelf} labelledBy="f-name">
				<div className="f-strip">
					{member ? (
						<div className="f-doors">
							<Segmented
								label="What the page shows"
								value={open.door ?? "roll"}
								onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
								options={[
									{
										key: "roll",
										label: (
											<>
												<Die face={5} className="f-door-die" />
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
						<p className="f-pitch">
							<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
							<Link to="/how-it-works" discover="none">
								How it works
							</Link>
						</p>
					)}
				</div>

				<div className="f-words" data-start-obstacle="">
					<Reel className="f-head" id={words.id} value={words} past={past} row={head} />
					<Reel className="f-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
				</div>
				<div aria-hidden className="f-gap" />
				<div className="f-ctrl" data-start-obstacle="">
					<div className="f-parts" ref={partsBox}>
						{held && (
							<div className="f-part-held">
								<Part part={held} first live roll={roll} alone={false} onKeep={onKeep} />
							</div>
						)}
						<Reel
							className="f-part-row"
							id={words.id}
							value={row}
							delay={190}
							row={(value, live) =>
								value.link ? (
									<Link to={value.link.href} discover="none" className="f-part" tabIndex={live ? undefined : -1}>
										<span className="f-part-name">{tileText(value.link, value.link.titles.length).top}</span>
										<span className="f-part-foot">
											{tileText(value.link, value.link.titles.length).sub}
											<ArrowRightIcon aria-hidden className="h-3 w-3" />
										</span>
									</Link>
								) : (
									value.parts.map((part, i) => (
										<Part
											key={`${part.kind}:${part.key}`}
											part={part}
											first={i === 0 && !value.held}
											live={live}
											roll={roll}
											alone={value.alone}
											onKeep={onKeep}
										/>
									))
								)
							}
						/>
					</div>
					<div className="f-go">
						<Dice
							face={face}
							turn={roll.turn}
							busy={roll.busy}
							note={hold ? (roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`) : null}
							label={door ? "Roll the dice" : "Roll again"}
							onRoll={onRoll}
						/>
						<div className="f-peeks">
							<div className="f-peeks-top">{roll.next.length > 0 && <Caption>Or pick one</Caption>}</div>
							{roll.next.map((next) => (
								<button
									key={next.id}
									type="button"
									className="f-peek"
									data-f-peek={next.id}
									style={{ "--f-part-hue": next.hue ?? undefined } as CSSProperties}
									onClick={() => onShow(next)}
								>
									<i aria-hidden />
									<span>{next.label}</span>
								</button>
							))}
						</div>
					</div>
				</div>
			</Stage>

			<div className="f-below">
				<div className="f-rise">
					<div className="f-wrap">
						<div className="f-bar">
							<div ref={runBox} className="f-bar-run">
								{trail.length > 0 && (
									<nav ref={trailBox} className="f-trail" aria-label="Rolled so far" data-f-trail>
										<Caption className="max-md:hidden">Rolled so far</Caption>
										{trail.map((seen) => (
											<button
												key={seen.id}
												type="button"
												className="f-crumb"
												style={{ "--f-part-hue": seen.hue ?? undefined } as CSSProperties}
												aria-current={!door && seen.id === spark?.id ? "true" : undefined}
												onClick={() => onShow(seen)}
											>
												<i aria-hidden />
												{seen.label}
											</button>
										))}
									</nav>
								)}
								<div className="f-discover">
									<DiscoverLink>
										<span>
											Search by anything<span className="f-discover-more"> in Discover</span>
										</span>
									</DiscoverLink>
								</div>
							</div>
							{!door && spark && (
								<a href={spark.href} className="f-quiet" data-f-page>
									Its own page
									<ArrowRightIcon aria-hidden />
								</a>
							)}
						</div>
						<HandOver freeze={freeze}>
							{door ? (
								<DoorResults door={door} turn={turn} />
							) : spark ? (
								<SparkResults spark={spark} turn={turn} onFirstPage={onFirstPage} />
							) : null}
						</HandOver>
					</div>
				</div>
			</div>

			<div className="f-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="f-wrap">
					<div className="f-mini-in">
						<span className="f-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "f-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="f-after">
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
	key: "f",
	name: "Roll in the room",
	notes:
		"One roll inside the whole painted room: the dice relights the room in the spark's color and flips the bookcase's covers to its titles, and the results rise from the floor in front of the sofa, the first row inside the painting and the endless list going on under it. Keeps the painted room, at today's generous size.",
	Guest,
	Member,
}
export default variant
