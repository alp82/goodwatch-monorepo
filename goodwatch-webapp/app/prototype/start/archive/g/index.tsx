// PROTOTYPE (start page, round 2) - throwaway, never merge.
// Variant g, "Three reels": variant b's roll inside the whole painted room, with the spark's ingredients on three reels.
//
// - On arrival a spark is already rolled: its name is the H1, with its line, and its whole list right under it, growing
//   as the visitor scrolls. What it is made of stands on three reels: a mood, a story (a trope or a theme) and a kind
//   (a genre, an era, a place or a style); a reel the spark has nothing for says "any". The amber dice turns every reel
//   at once: with nothing kept that is b's roll through the deal.
// - A word is a button that keeps it: the dice then only lands on blends that hold it. The two arrows beside a reel
//   turn that reel alone, to its next word that makes a real blend with the other two (useReels.ts). Every landing is
//   a Browse place or blend with posters, named by hand where the pool has it and by Browse where it doesn't.
// - The address carries the spark (`?spark=` with the deal's `seed`), the rolls so far stay in reach, and a member's
//   lists are a pill group over the roll, as in b. "Or pick one" is gone: the reels are the way to steer.
// - The room is the whole painting: the sofa, the window and the lamp stand right of the words, lit in the spark's
//   color, and the first row of posters stands on the rug.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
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
import { Room } from "./Room"
import {
	KIND_NAME,
	REELS,
	addressOf,
	faceOf,
	gradeOf,
	homeOf,
	lineOf,
	nameOf,
	partOfToken,
	reducedMotion,
	tokensOf,
} from "./model"
import { type Machine, useReels } from "./useReels"
import "./g.css"

/** What the words over the room say: a spark, or one of a member's lists. */
type Words = { id: string; kicker: string; name: string; line: string }

const wordsOfSpark = (spark: Spark, dialed = false): Words => ({
	id: spark.id,
	kicker: spark.personal ? "From your taste" : dialed ? "Your mix" : "How about",
	name: nameOf(spark),
	line: lineOf(spark),
})

const wordsOfDoor = (door: Door): Words => ({
	id: `door:${door.key}`,
	kicker: "Yours",
	name: door.label,
	line: door.note,
})

const sizeOfName = (name: string) => (name.length > 46 ? "g-name-xl" : name.length > 30 ? "g-name-long" : "")

const head = (words: Words, live: boolean) => (
	<>
		<Kicker className="g-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "g-name" : undefined}
			className={`g-name ${sizeOfName(words.name)}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="g-line-text">{words.line}</p>

/** A small padlock, drawn for 12 px: open while a word can be kept, closed once it is. */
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

function Chevron({ up }: { up?: boolean }) {
	return (
		<svg viewBox="0 0 14 14" aria-hidden>
			<path
				d={up ? "M3 8.8 7 4.8l4 4" : "M3 5.2l4 4 4-4"}
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	)
}

/** What stands in a reel's window: one ingredient of the spark, or nothing. */
type Cell = { reel: number; part: SparkPart | null }

/** How long a word may be at full size on each reel before it is set smaller (g.css `data-long`). */
const ROOMY = [10, 19, 15]

/** A reel's word: in its own color, with what kind of thing it is, and a button that keeps it. */
function Word({ cell, live, machine }: { cell: Cell; live: boolean; machine: Machine }) {
	const reel = REELS[cell.reel]
	const part = cell.part
	if (!part)
		return (
			// Wide: "Any story" over what the reel turns through. A phone's one row: the reel's name, then "Any trope or theme".
			<div className="g-part g-part-any">
				<span className="g-part-kind">
					<span className="g-narrow">{reel.name}</span>
					<span className="g-wide">{reel.holds}</span>
				</span>
				<span className="g-part-name">
					Any <span className="g-wide">{reel.one}</span>
					<span className="g-narrow">{reel.holds}</span>
				</span>
			</div>
		)
	const kept = live && machine.kept[cell.reel]
	const can = live && machine.canKeep(cell.reel)
	const over = part.name.length - ROOMY[cell.reel]
	const body = (
		<>
			<span className="g-part-kind">{KIND_NAME[part.kind]}</span>
			<span className="g-part-name" {...(over > 0 ? { "data-long": over > 6 ? "2" : "1" } : {})}>
				{part.name}
			</span>
			{can && (
				<span className="g-keep">
					<Lock closed={kept} />
					<span className="g-keep-text">{kept ? "Kept" : "Keep"}</span>
				</span>
			)}
		</>
	)
	const style = { "--g-part-hue": part.hue ?? undefined } as CSSProperties
	return can ? (
		<button
			type="button"
			className="g-part"
			style={style}
			aria-pressed={kept}
			title={
				kept
					? `The dice keeps ${part.name}. Press to let go.`
					: `Keep ${part.name}: the dice only turns the other reels. ${part.description ?? ""}`
			}
			data-g-keep={reel.key}
			onClick={() => machine.toggleKeep(cell.reel)}
		>
			{body}
		</button>
	) : (
		<div className="g-part" style={style} title={part.description ?? undefined}>
			{body}
		</div>
	)
}

/** One reel: its window, and the two arrows that turn it alone. */
function Slot({
	cell,
	ghosts,
	machine,
}: {
	cell: Cell
	/** What flicks past while it turns. */
	ghosts: readonly Cell[]
	machine: Machine
}) {
	const at = cell.reel
	const reel = REELS[at]
	const kept = machine.kept[at]
	const can = machine.canNudge(at)
	const waiting = machine.nudging?.reel === at ? machine.nudging.dir : 0
	// A reel turned from the keyboard keeps the focus: its new word takes it (the old one has left the window).
	const box = useRef<HTMLDivElement>(null)
	const refocus = useRef(false)
	const spin = machine.spins[at]
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per turn of this reel
	useEffect(() => {
		if (!refocus.current) return
		refocus.current = false
		const word = box.current?.querySelector<HTMLElement>(".g-reel-row:not([aria-hidden]) button.g-part")
		;(word ?? box.current?.querySelector<HTMLElement>(".g-step button:not(:disabled)"))?.focus({
			preventScroll: true,
		})
	}, [spin])
	return (
		<div
			ref={box}
			className="g-slot"
			// biome-ignore lint/a11y/useSemanticElements: one reel of the machine, not a form's fieldset
			role="group"
			aria-label={`${reel.name} reel`}
			data-g-reel={reel.key}
			{...(kept ? { "data-kept": "" } : {})}
			{...(waiting ? { "data-waiting": "" } : {})}
			// The arrow keys turn the reel that has the focus (and stay away from the switcher's).
			onKeyDown={(event) => {
				if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
				event.preventDefault()
				if (!can) return
				refocus.current = (event.target as HTMLElement).closest(".g-part") !== null
				machine.nudge(at, event.key === "ArrowUp" ? -1 : 1)
			}}
		>
			<Reel
				className="g-slot-reel"
				id={String(machine.spins[at])}
				value={cell}
				past={ghosts}
				reverse={machine.dirs[at] < 0}
				delay={machine.dialed ? 0 : 150 + at * 120}
				row={(value, live) => <Word cell={value} live={live} machine={machine} />}
			/>
			<div className="g-step">
				{([-1, 1] as const).map((dir) => (
					<button
						key={dir}
						type="button"
						aria-label={`${dir < 0 ? "Previous" : "Next"} ${reel.one}`}
						title={kept ? "Kept: let it go to turn this reel" : dir < 0 ? `Previous ${reel.one}` : `Next ${reel.one}`}
						disabled={!can}
						data-g-step={`${reel.key}:${dir < 0 ? "up" : "down"}`}
						{...(waiting === dir ? { "data-on": "" } : {})}
						onClick={() => machine.nudge(at, dir)}
						onPointerEnter={(event) => {
							if (event.pointerType === "mouse") machine.warm(at, dir)
						}}
					>
						<Chevron up={dir < 0} />
					</button>
				))}
			</div>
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
	const freeze: Freeze = useRef<(() => void) | null>(null)
	const machine = useReels(sparks, params.get("spark"), freeze)
	const viewer = usePathViewer()

	// A member's own lists, in the doors' usual order (the ones with titles first), fixed from the first render.
	const doors = useMemo(() => (member ? doorsOf(member, viewer) : []), [member, viewer])
	const [doorOrder] = useState(() => orderDoors(doors).map((door) => door.key))
	const [open, setOpen] = useState<{ door: DoorKey | null; turns: number }>(() => {
		const asked = params.get("door")
		return { door: doors.find((door) => door.key === asked)?.key ?? null, turns: 0 }
	})
	const door = doors.find((d) => d.key === open.door) ?? null
	const spark = machine.spark
	const turn = machine.turn + open.turns
	const dialed = machine.dialed !== null

	const words: Words = useMemo(
		() =>
			door
				? wordsOfDoor(door)
				: spark
					? wordsOfSpark(spark, dialed)
					: { id: "none", kicker: "One moment", name: "Find something to watch", line: "The dice are warming up." },
		// A door's words are fixed by its key.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[door?.key, spark, dialed],
	)

	// The names that flick past while the name's reel turns: two others of the deal.
	const past = useMemo(() => {
		const others = sparks.filter((s) => s.id !== words.id)
		if (others.length < 2) return []
		const from = turn % others.length
		return [others[from], others[(from + 5) % others.length]].map((s) => wordsOfSpark(s))
		// Only a new roll picks new ones.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [turn])

	// The reels' windows: the spark's ingredients where they stand, and for each reel two other words of the deal to
	// flick past while it turns.
	const slots = machine.slots
	const cells = useMemo(
		() => [0, 1, 2].map((reel): Cell => ({ reel, part: spark ? partOfToken(spark, slots[reel]) : null })),
		[spark, slots],
	)
	const vocabulary = useMemo(() => {
		const byReel: Cell[][] = [[], [], []]
		const had = new Set<string>()
		for (const s of sparks)
			tokensOf(s.id).forEach((token, at) => {
				const reel = homeOf(token)
				const part = s.parts[at]
				if (reel < 0 || !part || had.has(token)) return
				had.add(token)
				byReel[reel].push({ reel, part })
			})
		return byReel
	}, [sparks])
	const spins = machine.spins
	const ghosts = useMemo(
		() =>
			[0, 1, 2].map((reel) => {
				const others = vocabulary[reel].filter((cell) => cell.part?.key !== cells[reel].part?.key)
				if (others.length < 2) return others
				const from = (spins[reel] * 3 + reel) % others.length
				return [others[from], others[(from + 2) % others.length]]
			}),
		// A reel picks new ones when it turns.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[spins],
	)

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
		machine.roll()
	}
	const onShow = (next: Spark) => {
		toTop()
		if (open.door) {
			// Back to the spark that was on show all along: the list hands over to it.
			if (next.id === spark?.id) return showDoor(null)
			setOpen((was) => ({ door: null, turns: was.turns }))
		}
		machine.show(next)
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
		const dice = document.querySelector("[data-g-dice]")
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

	const keeping = machine.keptParts.map((part) => part.name).join(" + ")
	useProtoState({
		spark: spark ? nameOf(spark) : "none",
		open: door ? door.label : dialed ? "a blend dialed in on the reels" : "the roll",
		reels: cells.map((cell) => cell.part?.name ?? "any").join(" / "),
		rolls: machine.turn,
		keeping: keeping ? `${keeping}${machine.lastKept ? " (last one)" : ""}` : "nothing",
	})

	const face = faceOf(spark?.id ?? "none")
	// The rolls so far, the latest first: the one on show stays in sight, and the one before it is right beside it.
	const trail = machine.visited.length > 1 ? [...machine.visited].reverse() : []
	const trailBox = useRef<HTMLElement>(null)
	const trailSize = trail.length
	useEffect(() => {
		if (trailSize && trailBox.current) trailBox.current.scrollLeft = 0
	}, [trailSize])
	const doorTile = door ? tileText(door, door.titles.length) : null

	return (
		<div className="g-page">
			<section className="g-top" aria-labelledby="g-name">
				<Room grade={door ? null : gradeOf(spark)} hue={door ? null : (spark?.hue ?? null)} shelf={shelf} />
				<div className="g-wrap g-head">
					<div className="g-strip">
						{member ? (
							<div className="g-doors">
								<Segmented
									label="What the page shows"
									value={open.door ?? "roll"}
									onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
									options={[
										{
											key: "roll",
											label: (
												<>
													<Die face={5} className="g-door-die" />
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
							<p className="g-pitch">
								<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
								<Link to="/how-it-works" discover="none">
									How it works
								</Link>
							</p>
						)}
					</div>

					<div className="g-words">
						<Reel className="g-title" id={words.id} value={words} past={past} row={head} />
						<Reel className="g-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						{door && doorTile ? (
							<div className="g-door">
								<Link to={door.href} discover="none">
									<span className="g-door-top">{doorTile.top}</span>
									<span className="g-door-sub">
										{doorTile.sub}
										<ArrowRightIcon aria-hidden className="h-3 w-3" />
									</span>
								</Link>
							</div>
						) : (
							// biome-ignore lint/a11y/useSemanticElements: three reels of one machine, not a form's fieldset
							<div className="g-reels" role="group" aria-label="What it is made of">
								{cells.map((cell) => (
									<Slot key={cell.reel} cell={cell} ghosts={ghosts[cell.reel]} machine={machine} />
								))}
							</div>
						)}
						<div className="g-go">
							<Dice
								face={face}
								turn={machine.rolls}
								busy={machine.busy}
								note={
									keeping && !door ? (machine.lastKept ? `last one with ${keeping}` : `keeping ${keeping}`) : null
								}
								label={door ? "Roll the dice" : "Roll again"}
								onRoll={onRoll}
							/>
						</div>
					</div>
				</div>

				<div className="g-wrap g-under">
					<div className="g-bar">
						{trail.length > 0 && (
							<nav ref={trailBox} className="g-trail" aria-label="Rolled so far" data-g-trail>
								<Caption className="max-sm:hidden">Rolled so far</Caption>
								{trail.map((seen) => (
									<button
										key={seen.id}
										type="button"
										className="g-crumb"
										style={{ "--g-part-hue": seen.hue ?? undefined } as CSSProperties}
										aria-current={!door && seen.id === spark?.id ? "true" : undefined}
										onClick={() => onShow(seen)}
									>
										<i aria-hidden />
										{nameOf(seen)}
									</button>
								))}
							</nav>
						)}
						<div className="g-discover">
							<DiscoverLink />
						</div>
						{!door && spark && (
							<a href={spark.href} className="g-quiet" data-g-page>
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
			</section>

			<div className="g-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="g-wrap">
					<div className="g-mini-in">
						<span className="g-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "g-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="g-after">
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
	key: "g",
	name: "Three reels",
	notes:
		"One roll with the spark's ingredients on three reels (mood, story, kind): the dice turns them all, a word can be kept, and the arrows beside a reel turn it alone to its next real blend. Keeps the painted room, whole: the sofa and window stand right of the words in the spark's light and the first posters stand on the rug.",
	Guest,
	Member,
}
export default variant
