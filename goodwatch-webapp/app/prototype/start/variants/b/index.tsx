// PROTOTYPE (start page, round 1) - throwaway, never merge.
// Variant b, "One roll": the page shows one spark at a time, and the page itself is that spark's results.
//
// - On arrival a spark is already rolled: its name is the H1, with its line, what it is made of, and its whole list
//   right under it, growing as the visitor scrolls. One amber button, the dice, rolls the next one: the name, the line
//   and the parts turn over like a slot machine's reels and the posters hand over column by column (b.css).
// - Around it: the next two rolls to pick by name, a part to keep for the next rolls (they then come from the pool's
//   sparks that share it), and the rolls so far to go back to. The address carries the spark (`?spark=` with the
//   deal's `seed`), so a roll can be shared and a reload shows it again: the server renders it when it is in the deal,
//   otherwise the deal's first and the page rolls to the one asked for.
// - A member's first roll is one of their own sparks. Their lists (Continue watching, Wishlist, For you, Hot) are a
//   pill group over the roll: picking one turns the page into that list, in the same place and with the same motion.
// - The painted room stays, as the lit stage on top: each spark lights it in its own color (ui/start/lighting).
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type Spark,
	type SparkPart,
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
import { Dice, Die } from "./Dice"
import { Reel } from "./Reel"
import { DoorResults, type Freeze, HandOver, SparkResults } from "./Results"
import { Stage } from "./Stage"
import { KIND_NAME, addressOf, faceOf, gradeOf, reducedMotion } from "./model"
import { type Roll, samePart, useRoll } from "./useRoll"
import "./b.css"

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
		<Kicker className="b-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "b-name" : undefined}
			className={`b-name ${words.name.length > 30 ? "b-name-long" : ""}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const NO_PARTS: SparkPart[] = []

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const line = (words: Words) => <p className="b-line-text">{words.line}</p>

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
			<span className="b-part-name">{alone ? ALONE[part.kind].name : part.name}</span>
			<span className="b-part-foot">
				{alone ? ALONE[part.kind].foot : KIND_NAME[part.kind]}
				{/* Until the pool says which parts can be kept, the word keeps its room, unseen. */}
				{(can || (live && !roll.ready)) && (
					<span className="b-keep" {...(can ? {} : { "data-off": "", "aria-hidden": true })}>
						<Lock closed={kept} />
						{kept ? "Kept" : "Keep"}
					</span>
				)}
			</span>
		</>
	)
	const style = { "--b-part-hue": part.hue ?? undefined } as CSSProperties
	return (
		<>
			{!first && (
				<span aria-hidden className="b-plus">
					+
				</span>
			)}
			{can ? (
				<button
					type="button"
					className="b-part"
					style={style}
					aria-pressed={kept}
					title={
						kept
							? `Rolls keep ${part.name}. Press to let go.`
							: `Keep ${part.name}: the next rolls all have it. ${part.description ?? ""}`
					}
					data-b-keep={part.key}
					data-b-part={live ? `${part.kind}:${part.key}` : undefined}
					onClick={() => onKeep(part)}
				>
					{body}
				</button>
			) : (
				<div
					className="b-part"
					style={style}
					title={part.description ?? undefined}
					data-b-part={live ? `${part.kind}:${part.key}` : undefined}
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
		const dice = document.querySelector("[data-b-dice]")
		if (!dice || typeof IntersectionObserver === "undefined") return
		const observer = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting), {
			rootMargin: "-64px 0px 0px 0px",
		})
		observer.observe(dice)
		return () => observer.disconnect()
	}, [])

	// The room's shelf: the member's own titles, or today's, without any the list under it is showing.
	const shelf = useMemo(() => {
		const all = member ? memberShelf(member, titles) : titles
		const shown = new Set(
			door
				? door.titles.map((t) => `${t.card.media_type}:${t.card.tmdb_id}`)
				: (spark?.titles ?? []).map((t) => `${t.media_type}:${t.tmdb_id}`),
		)
		return all.filter((t) => !shown.has(`${t.media_type}:${t.tmdb_id}`))
		// The door's titles only change when its list arrives.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [member, titles, spark, door?.key, door?.pending])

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
		for (const el of partsBox.current?.querySelectorAll<HTMLElement>("[data-b-part]") ?? [])
			at.set(el.dataset.bPart ?? "", el.getBoundingClientRect().left)
		stood.current = { at, focus: `${part.kind}:${part.key}` }
		roll.toggleKeep(part)
	}
	const holdToken = hold?.token
	useLayoutEffect(() => {
		const was = stood.current
		stood.current = null
		if (!was || !partsBox.current) return
		for (const el of partsBox.current.querySelectorAll<HTMLElement>("[data-b-part]")) {
			const key = el.dataset.bPart ?? ""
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
	const trailBox = useRef<HTMLElement>(null)
	const trailSize = trail.length
	useEffect(() => {
		if (trailSize && trailBox.current) trailBox.current.scrollLeft = 0
	}, [trailSize])

	return (
		<div className="b-page">
			<Stage grade={door ? null : gradeOf(spark)} hue={door ? null : (spark?.hue ?? null)} shelf={shelf} labelledBy="b-name">
				<div className="b-strip">
					{member ? (
						<div className="b-doors">
							<Segmented
								label="What the page shows"
								value={open.door ?? "roll"}
								onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
								options={[
									{
										key: "roll",
										label: (
											<>
												<Die face={5} className="b-door-die" />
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
						<p className="b-pitch">
							<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
							<Link to="/how-it-works" discover="none">
								How it works
							</Link>
						</p>
					)}
				</div>

				<div className="b-words">
					<Reel className="b-head" id={words.id} value={words} past={past} row={head} />
					<Reel className="b-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
					<div className="b-parts" ref={partsBox}>
						{held && (
							<div className="b-part-held">
								<Part part={held} first live roll={roll} alone={false} onKeep={onKeep} />
							</div>
						)}
						<Reel
							className="b-part-row"
							id={words.id}
							value={row}
							delay={190}
							row={(value, live) =>
								value.link ? (
									<Link to={value.link.href} discover="none" className="b-part" tabIndex={live ? undefined : -1}>
										<span className="b-part-name">{tileText(value.link, value.link.titles.length).top}</span>
										<span className="b-part-foot">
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
					<div className="b-go">
						<Dice
							face={face}
							turn={roll.turn}
							busy={roll.busy}
							note={hold ? (roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`) : null}
							label={door ? "Roll the dice" : "Roll again"}
							onRoll={onRoll}
						/>
						<div className="b-peeks">
							<div className="b-peeks-top">
								{roll.next.length > 0 && <Caption>Or pick one</Caption>}
								<div className="b-discover">
									<DiscoverLink />
								</div>
							</div>
							{roll.next.map((next) => (
								<button
									key={next.id}
									type="button"
									className="b-peek"
									data-b-peek={next.id}
									style={{ "--b-part-hue": next.hue ?? undefined } as CSSProperties}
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

			<div className="b-wrap">
				<div className="b-bar">
					{trail.length > 0 && (
						<nav ref={trailBox} className="b-trail" aria-label="Rolled so far" data-b-trail>
							<Caption className="max-sm:hidden">Rolled so far</Caption>
							{trail.map((seen) => (
								<button
									key={seen.id}
									type="button"
									className="b-crumb"
									style={{ "--b-part-hue": seen.hue ?? undefined } as CSSProperties}
									aria-current={!door && seen.id === spark?.id ? "true" : undefined}
									onClick={() => onShow(seen)}
								>
									<i aria-hidden />
									{seen.label}
								</button>
							))}
						</nav>
					)}
					{!door && spark && (
						<a href={spark.href} className="b-quiet" data-b-page>
							Its own page
							<ArrowRightIcon aria-hidden />
						</a>
					)}
				</div>
				<HandOver freeze={freeze}>
					{door ? (
						<DoorResults door={door} turn={turn} />
					) : spark ? (
						<SparkResults spark={spark} turn={turn} />
					) : null}
				</HandOver>
			</div>

			<div className="b-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="b-wrap">
					<div className="b-mini-in">
						<span className="b-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "b-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="b-after">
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
	key: "b",
	name: "One roll",
	notes:
		"One spark at a time: its name is the H1 and the page under it is its whole list; the dice rolls the next one like a slot machine, with the next two to pick, a part to keep, and the rolls so far. Keeps the painted room as the lit stage on top, each spark lighting it in its own color.",
	Guest,
	Member,
}
export default variant
