// PROTOTYPE (start page, round 2) - throwaway, never merge.
// Variant i, "Tonight's pick": variant b's one roll inside the whole painted room, and a roll puts one title in the
// visitor's hands.
//
// - The room stands at its generous size, lit in the spark's color (ui/start/lighting). On its left, b's header block
//   on a soft veil: the name as the H1, its line, its parts to keep, the dice, the next two to pick.
// - In the room stands the spark's lead title as a spotlight card (Lead.tsx): the poster, the title and year, the
//   GoodWatch score, the film's own line, a link to its page, and "Not this one", which hands over to the spark's
//   next title in place. The card goes through the spark's first few and starts over.
// - The rest of the spark begins right under the room ("More like this: all of ..."): its whole list without the
//   title on the card, growing as the visitor scrolls. A title the card let go drops back into the list.
// - A roll changes the spark, the title on the card and the list together.
// - A member's lists are b's pill group: the card then holds the list's first title with the member's own line
//   (the next episode, why it is talked about), and the grid the rest of the list.
// - Everything else is b's: the reels, Keep, the trail, `?spark=` in the address, the sticky bar.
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
	titleId,
	useMemberData,
	useProtoState,
} from "~/prototype/start/kit"
import { useUserData } from "~/routes/api.user-data"
import { type MediaKey, isSeen } from "~/types/user-data"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Caption, Kicker } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { Segmented } from "~/ui/selection/Segmented"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { type Door, type DoorKey, doorsOf, orderDoors, tileText } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import { Dice, Die } from "./Dice"
import { LeadCard, useLeadFacts, warmLead } from "./Lead"
import { Reel } from "./Reel"
import { DoorResults, type Freeze, HandOver, SparkResults } from "./Results"
import { Stage } from "./Stage"
import { KIND_NAME, LEADS, addressOf, faceOf, gradeOf, leadOfDoor, leadsOf, reducedMotion } from "./model"
import { type Roll, samePart, useRoll } from "./useRoll"
import "./i.css"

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
		<Kicker className="i-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "i-name" : undefined}
			className={`i-name ${words.name.length > 30 ? "i-name-long" : ""}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const NO_PARTS: SparkPart[] = []

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const line = (words: Words) => <p className="i-line-text">{words.line}</p>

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
			<span className="i-part-name">{alone ? ALONE[part.kind].name : part.name}</span>
			<span className="i-part-foot">
				{alone ? ALONE[part.kind].foot : KIND_NAME[part.kind]}
				{/* Until the pool says which parts can be kept, the word keeps its room, unseen. */}
				{(can || (live && !roll.ready)) && (
					<span className="i-keep" {...(can ? {} : { "data-off": "", "aria-hidden": true })}>
						<Lock closed={kept} />
						{kept ? "Kept" : "Keep"}
					</span>
				)}
			</span>
		</>
	)
	const style = { "--i-part-hue": part.hue ?? undefined } as CSSProperties
	return (
		<>
			{!first && (
				<span aria-hidden className="i-plus">
					+
				</span>
			)}
			{can ? (
				<button
					type="button"
					className="i-part"
					style={style}
					aria-pressed={kept}
					title={
						kept
							? `Rolls keep ${part.name}. Press to let go.`
							: `Keep ${part.name}: the next rolls all have it. ${part.description ?? ""}`
					}
					data-i-keep={part.key}
					data-i-part={live ? `${part.kind}:${part.key}` : undefined}
					onClick={() => onKeep(part)}
				>
					{body}
				</button>
			) : (
				<div
					className="i-part"
					style={style}
					title={part.description ?? undefined}
					data-i-part={live ? `${part.kind}:${part.key}` : undefined}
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

	// The lead: the one title on the spotlight card. A spark's first titles (a member's unseen ones first), or the
	// first titles of the member's list on show; "Not this one" goes through them and starts over.
	const mine = useUserData().data
	const known = mine !== undefined
	const sourceId = door ? `door:${door.key}:${door.pending ? "wait" : "there"}` : (spark?.id ?? "none")
	const leads = useMemo(
		() => {
			if (door) return door.pending ? [] : door.titles.slice(0, LEADS).map(leadOfDoor)
			if (!spark) return []
			return leadsOf(
				spark.titles,
				(id) => !!mine && (isSeen(mine, id as MediaKey) || id in mine.notInterested),
			)
		},
		// What the member has seen is read once per spark (and once more when their data arrives): rating a title
		// doesn't take it off the card it is on.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[sourceId, known],
	)
	const [pick, setPick] = useState<{ source: string; at: number; back: string | null }>({
		source: sourceId,
		at: 0,
		back: null,
	})
	const at = pick.source === sourceId ? Math.min(pick.at, Math.max(0, leads.length - 1)) : 0
	const lead = leads[at] ?? null
	const back = pick.source === sourceId ? pick.back : null
	const onNext = () => {
		if (leads.length < 2) return
		setPick({ source: sourceId, at: (at + 1) % leads.length, back: lead?.id ?? null })
	}
	// What the cards say beyond the poster: read for the titles "Not this one" can reach, and for the next rolls.
	const ahead = roll.next.flatMap((next) => next.titles.slice(0, 2).map(titleId))
	const facts = useLeadFacts([...leads.map((l) => l.id), ...ahead])
	// The next title's poster is fetched before it is asked for, and so are the next rolls' first.
	const nextLead = leads.length > 1 ? leads[(at + 1) % leads.length] : null
	useEffect(() => warmLead(nextLead), [nextLead])
	const nextFirst = roll.next.map((next) => next.titles[0]).filter(Boolean)
	const nextKey = nextFirst.map(titleId).join(",")
	useEffect(() => {
		for (const title of nextFirst)
			warmLead({ ...title, id: titleId(title), year: title.release_year, note: null })
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [nextKey])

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
		const dice = document.querySelector("[data-i-dice]")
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
		pick: lead ? `${lead.title} (${at + 1} of ${leads.length})` : "none",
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
		for (const el of partsBox.current?.querySelectorAll<HTMLElement>("[data-i-part]") ?? [])
			at.set(el.dataset.iPart ?? "", el.getBoundingClientRect().left)
		stood.current = { at, focus: `${part.kind}:${part.key}` }
		roll.toggleKeep(part)
	}
	const holdToken = hold?.token
	useLayoutEffect(() => {
		const was = stood.current
		stood.current = null
		if (!was || !partsBox.current) return
		for (const el of partsBox.current.querySelectorAll<HTMLElement>("[data-i-part]")) {
			const key = el.dataset.iPart ?? ""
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
		<div className="i-page">
			<Stage grade={door ? null : gradeOf(spark)} hue={door ? null : (spark?.hue ?? null)} shelf={shelf} labelledBy="i-name">
				<div className="i-strip">
					{member ? (
						<div className="i-doors">
							<Segmented
								label="What the page shows"
								value={open.door ?? "roll"}
								onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
								options={[
									{
										key: "roll",
										label: (
											<>
												<Die face={5} className="i-door-die" />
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
						<p className="i-pitch">
							<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
							<Link to="/how-it-works" discover="none">
								How it works
							</Link>
						</p>
					)}
				</div>

				<div className="i-words" data-start-obstacle="">
					<Reel className="i-head" id={words.id} value={words} past={past} row={head} />
					<Reel className="i-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
				</div>
				<div aria-hidden className="i-gap" />
				<div className="i-card-slot">
					<LeadCard
						lead={lead}
						facts={facts}
						at={at}
						count={leads.length}
						turn={turn}
						kicker={door?.key === "continue" ? "Up next" : door?.key === "hot" ? "Most talked about" : "Tonight's pick"}
						hue={door ? null : (spark?.hue ?? null)}
						pending={!!door?.pending}
						onNext={onNext}
					/>
				</div>
				<div className="i-parts" ref={partsBox}>
					{held && (
						<div className="i-part-held">
							<Part part={held} first live roll={roll} alone={false} onKeep={onKeep} />
						</div>
					)}
					<Reel
						className="i-part-row"
						id={words.id}
						value={row}
						delay={190}
						row={(value, live) =>
							value.link ? (
								<Link to={value.link.href} discover="none" className="i-part" tabIndex={live ? undefined : -1}>
									<span className="i-part-name">{tileText(value.link, value.link.titles.length).top}</span>
									<span className="i-part-foot">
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
				<div className="i-go">
					<Dice
						face={face}
						turn={roll.turn}
						busy={roll.busy}
						note={hold ? (roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`) : null}
						label={door ? "Roll the dice" : "Roll again"}
						onRoll={onRoll}
					/>
					<div className="i-peeks">
						<div className="i-peeks-top">
							{roll.next.length > 0 && <Caption>Or pick one</Caption>}
							<div className="i-discover">
								<DiscoverLink />
							</div>
						</div>
						{roll.next.map((next) => (
							<button
								key={next.id}
								type="button"
								className="i-peek"
								data-i-peek={next.id}
								style={{ "--i-part-hue": next.hue ?? undefined } as CSSProperties}
								onClick={() => onShow(next)}
							>
								<i aria-hidden />
								<span>{next.label}</span>
							</button>
						))}
					</div>
				</div>
				<div className="i-trail-slot">
					{trail.length > 0 && (
						<nav ref={trailBox} className="i-trail" aria-label="Rolled so far" data-i-trail>
							<Caption className="max-sm:hidden">Rolled so far</Caption>
							{trail.map((seen) => (
								<button
									key={seen.id}
									type="button"
									className="i-crumb"
									style={{ "--i-part-hue": seen.hue ?? undefined } as CSSProperties}
									aria-current={!door && seen.id === spark?.id ? "true" : undefined}
									onClick={() => onShow(seen)}
								>
									<i aria-hidden />
									{seen.label}
								</button>
							))}
						</nav>
					)}
				</div>
			</Stage>

			<div className="i-wrap">
				<div className="i-bar">
					<div className="i-more">
						<SectionHeading id="i-more">{door ? `The rest of ${door.label}` : "More like this"}</SectionHeading>
						{!door && (
							<p className="i-more-of">
								all of <b>{words.name}</b>
							</p>
						)}
					</div>
					{!door && spark && (
						<a href={spark.href} className="i-quiet" data-i-page>
							Its own page
							<ArrowRightIcon aria-hidden />
						</a>
					)}
				</div>
				<HandOver freeze={freeze}>
					{door ? (
						<DoorResults door={door} turn={turn} leadId={lead?.id ?? null} backId={back} />
					) : spark ? (
						<SparkResults spark={spark} turn={turn} leadId={lead?.id ?? null} backId={back} />
					) : null}
				</HandOver>
			</div>

			<div className="i-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="i-wrap">
					<div className="i-mini-in">
						<span className="i-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "i-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="i-after">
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
	key: "i",
	name: "Tonight's pick",
	notes:
		"A roll names a kind of evening and puts one title in your hands: the spark's lead title stands in the room as a spotlight card with \"Not this one\" to flick through its best few, and the rest of the spark is the list right under the room. Keeps the painted room at its full size, lit in the spark's color.",
	Guest,
	Member,
}
export default variant
