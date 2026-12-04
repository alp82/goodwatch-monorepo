// PROTOTYPE (start page, round 2) - throwaway, never merge.
// Variant h, "The whole room": variant b's one roll, with the painted room as the whole first screen.
//
// - The room fills the screen under the header, lit in the rolled spark's color. The roll's words stand centered
//   over the wall and the window like a title card: "How about", the spark's name (the H1), its line, what it is
//   made of (a part can be kept for the next rolls), the amber dice, and the next two rolls to pick by name. On a
//   phone the name stands on the wall above the window and the parts and the dice lower, in the thumb's reach.
// - On the floor, the spark's list begins as one row of posters that scrolls sideways (arrows where a mouse is, a
//   full view a step) and loads more as it goes. So the first screen is the room and one row.
// - Under the room the same list goes on as an endless grid, from where the row has got to: "The rest of <name>".
//   The row and the grid are one list (Results.tsx says how they share it).
// - As in b: the address carries the roll (`?spark=` with the deal's `seed`), the rolls so far stand on the row's
//   top edge once there are two, and the roll stays in reach in a bar once the dice has scrolled away. A member's
//   first roll is one of their own sparks; their lists are a pill group on top, and a chosen list fills the same
//   row and grid.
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
import { type Door, type DoorKey, type Strip, doorsOf, orderDoors, tileText } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import { Dice, Die } from "./Dice"
import { Reel } from "./Reel"
import { FloorRail, type Freeze, GridBelow, railCount, useInSight, useList, useRailWindow } from "./Results"
import { Stage } from "./Stage"
import { KIND_NAME, addressOf, faceOf, gradeOf, reducedMotion } from "./model"
import { type Roll, samePart, useRoll } from "./useRoll"
import "./h.css"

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
		<Kicker className="h-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "h-name" : undefined}
			className={`h-name ${words.name.length > 30 ? "h-name-long" : ""}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const NO_PARTS: SparkPart[] = []

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const line = (words: Words) => <p className="h-line-text">{words.line}</p>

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
			<span className="h-part-name">{alone ? ALONE[part.kind].name : part.name}</span>
			<span className="h-part-foot">
				{alone ? ALONE[part.kind].foot : KIND_NAME[part.kind]}
				{/* Until the pool says which parts can be kept, the word keeps its room, unseen. */}
				{(can || (live && !roll.ready)) && (
					<span className="h-keep" {...(can ? {} : { "data-off": "", "aria-hidden": true })}>
						<Lock closed={kept} />
						{kept ? "Kept" : "Keep"}
					</span>
				)}
			</span>
		</>
	)
	const style = { "--h-part-hue": part.hue ?? undefined } as CSSProperties
	return (
		<>
			{!first && (
				<span aria-hidden className="h-plus">
					+
				</span>
			)}
			{can ? (
				<button
					type="button"
					className="h-part"
					style={style}
					aria-pressed={kept}
					title={
						kept
							? `Rolls keep ${part.name}. Press to let go.`
							: `Keep ${part.name}: the next rolls all have it. ${part.description ?? ""}`
					}
					data-h-keep={part.key}
					data-h-part={live ? `${part.kind}:${part.key}` : undefined}
					onClick={() => onKeep(part)}
				>
					{body}
				</button>
			) : (
				<div
					className="h-part"
					style={style}
					title={part.description ?? undefined}
					data-h-part={live ? `${part.kind}:${part.key}` : undefined}
				>
					{body}
				</div>
			)}
		</>
	)
}

/** What a member's list says when it is short or empty, and where to go. */
function Note({ strip, wide }: { strip: Strip; wide?: boolean }) {
	return (
		<div className={wide ? "h-note h-note-wide" : "h-note"}>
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
		const dice = document.querySelector("[data-h-dice]")
		if (!dice || typeof IntersectionObserver === "undefined") return
		const observer = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting), {
			rootMargin: "-64px 0px 0px 0px",
		})
		observer.observe(dice)
		return () => observer.disconnect()
	}, [])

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

	// The list on show: one row on the floor, and the rest of it under the room.
	const list = useList(spark, door)
	const win = useRailWindow(list.id)
	const [below, gridInSight] = useInSight()
	const inRow = railCount(list, win, gridInSight)

	useProtoState({
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		next: roll.next.map((s) => s.label).join(" / ") || "on its way",
		loaded: list.cards.length,
		row: `${inRow} in the row, ${win.shown ?? "?"} shown${gridInSight ? " (ends where the grid begins)" : ""}`,
		more: list.hasMore,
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
		for (const el of partsBox.current?.querySelectorAll<HTMLElement>("[data-h-part]") ?? [])
			at.set(el.dataset.hPart ?? "", el.getBoundingClientRect().left)
		stood.current = { at, focus: `${part.kind}:${part.key}` }
		roll.toggleKeep(part)
	}
	const holdToken = hold?.token
	const glide = (el: HTMLElement, from: number) => {
		const dx = from - el.getBoundingClientRect().left
		if (Math.abs(dx) > 1 && !reducedMotion())
			el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
				duration: 360,
				easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
			})
	}
	useLayoutEffect(() => {
		const was = stood.current
		stood.current = null
		if (!was || !partsBox.current) return
		for (const el of partsBox.current.querySelectorAll<HTMLElement>("[data-h-part]")) {
			const key = el.dataset.hPart ?? ""
			if (key === was.focus) el.focus({ preventScroll: true })
			const from = was.at.get(key)
			if (from !== undefined) glide(el, from)
		}
	}, [holdToken])
	// A kept part stands in the middle when it is the whole spark, and left of the middle when others roll beside
	// it: between two such sparks it glides over.
	const keptAt = useRef<number | null>(null)
	const wordsId = words.id
	useLayoutEffect(() => {
		const el = partsBox.current?.querySelector<HTMLElement>(".h-part-held [data-h-part]")
		const from = keptAt.current
		keptAt.current = el ? el.getBoundingClientRect().left : null
		if (el && from !== null) glide(el, from)
	}, [wordsId, holdToken])
	const face = faceOf(spark?.id ?? "none")
	// The rolls so far, the latest first: the one on show stays in sight, and the one before it is right beside it.
	const trail = roll.visited.length > 1 ? [...roll.visited].reverse() : []
	const trailBox = useRef<HTMLElement>(null)
	const trailSize = trail.length
	useEffect(() => {
		if (trailSize && trailBox.current) trailBox.current.scrollLeft = 0
	}, [trailSize])

	return (
		<div className="h-page">
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="h-name"
			>
				<div className="h-top">
					<div className="h-wrap h-strip">
						<div className="h-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="h-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="h-door-die" />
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
								<p className="h-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="h-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="h-card">
						<div className="h-words" data-start-obstacle="">
							<Reel className="h-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="h-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="h-gap" />
						<div className="h-ctrl" data-start-obstacle="">
							<div className="h-parts" ref={partsBox} {...(held && row.parts.length > 0 ? { "data-held": "" } : {})}>
								{held && (
									<div className="h-part-held">
										<Part part={held} first live roll={roll} alone={false} onKeep={onKeep} />
									</div>
								)}
								<Reel
									className="h-part-row"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="h-part" tabIndex={live ? undefined : -1}>
												<span className="h-part-name">{tileText(value.link, value.link.titles.length).top}</span>
												<span className="h-part-foot">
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
							<div className="h-go">
								<Dice
									face={face}
									turn={roll.turn}
									busy={roll.busy}
									note={hold ? (roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`) : null}
									label={door ? "Roll the dice" : "Roll again"}
									onRoll={onRoll}
								/>
								<div className="h-peeks">
									{roll.next.length > 0 && <Caption>Or pick one</Caption>}
									{roll.next.map((next) => (
										<button
											key={next.id}
											type="button"
											className="h-peek"
											data-h-peek={next.id}
											style={{ "--h-part-hue": next.hue ?? undefined } as CSSProperties}
											onClick={() => onShow(next)}
										>
											<i aria-hidden />
											<span>{next.label}</span>
										</button>
									))}
								</div>
							</div>
						</div>
					</div>
					<div aria-hidden className="h-band" />
				</div>

				<div className="h-wrap h-floor">
					<FloorRail
						list={list}
						count={inRow}
						turn={turn}
						name={words.name}
						grows={!gridInSight}
						freeze={freeze}
						onMeasure={win.measure}
						bar={
							<>
								{trail.length > 0 ? (
									<nav ref={trailBox} className="h-trail" aria-label="Rolled so far" data-h-trail>
										<Caption className="max-sm:hidden">Rolled so far</Caption>
										{trail.map((seen) => (
											<button
												key={seen.id}
												type="button"
												className="h-crumb"
												style={{ "--h-part-hue": seen.hue ?? undefined } as CSSProperties}
												aria-current={!door && seen.id === spark?.id ? "true" : undefined}
												onClick={() => onShow(seen)}
											>
												<i aria-hidden />
												{seen.label}
											</button>
										))}
									</nav>
								) : null}
								{!door && spark && (
									<a href={spark.href} className="h-quiet" data-h-page>
										Its own page
										<ArrowRightIcon aria-hidden />
									</a>
								)}
							</>
						}
						empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
					/>
				</div>
			</Stage>

			<div ref={below} className="h-below">
				<div className="h-wrap">
					<GridBelow
						list={list}
						from={win.shown}
						name={words.name}
						side={
							<div className="h-discover-rest">
								<DiscoverLink />
							</div>
						}
						above={
							door?.strip && !door.pending && door.titles.length > 0 ? <Note strip={door.strip} wide /> : null
						}
					/>
				</div>
			</div>

			<div className="h-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="h-wrap">
					<div className="h-mini-in">
						<span className="h-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "h-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="h-after">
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
	key: "h",
	name: "The whole room",
	notes:
		"One roll, with the room as the whole first screen: the roll's words stand over the wall and the window like a title card, the spark's list begins as one sideways row of posters on the floor, and the page under the room is the rest of that list. Keeps the painted room, full-bleed, lit in the rolled spark's color.",
	Guest,
	Member,
}
export default variant
