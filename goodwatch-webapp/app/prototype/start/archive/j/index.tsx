// PROTOTYPE (start page, round 2) - throwaway, never merge.
// Variant j, "Quiet roll": today's start page, almost untouched, with one roll in place of the search. The control
// for "how little do we need".
//
// - Where "Find something to watch" and the search field are today, centered on the wall over the window: the small
//   "How about", the rolled spark's name as the H1, its one line, its parts as hued words, and one amber dice. Above
//   them the one quiet sentence about GoodWatch with the way to Discover. Nothing else up there.
// - The room under them, whole: lit in the spark's color (ui/start/lighting), the bookcase's covers turned into the
//   spark's titles (ui/start/room/ShelfCovers).
// - Where the ledge is today, on the floor in front of the sofa: the results as the site's framed module. Its
//   heading row says what the posters are (movies, shows), keeps the rolls before this one to go back to, and links
//   the list's own page; the first row of posters stands in the room, and the list goes on down the page inside the
//   same frame.
// - From variant b: the reels, the posters' hand-over, `?spark=` in the address, the roll kept in reach while
//   scrolling, a member's lists (here quiet tabs in the module's heading row). Left out: Keep, "Or pick one", the
//   glow behind the name.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react"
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
import { useRoll } from "./useRoll"
import "./j.css"

/** What the words on the wall say: a spark, or one of a member's lists. */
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
		<Kicker className="j-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "j-name" : undefined}
			className={`j-name ${words.name.length > 30 ? "j-name-long" : ""}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="j-line-text">{words.line}</p>

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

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

/** What stands under the line: a spark's parts, or how much a member's list holds. */
type PartsRow = { parts: readonly SparkPart[]; alone: boolean; own: string | null }

/** More letters than a phone's line holds beside each other: the words wrap, without their kinds (j.css). */
const tight = (parts: readonly SparkPart[]) =>
	parts.reduce((sum, part) => sum + part.name.length, 0) + 4 * (parts.length - 1) > 34

const partsRow = (row: PartsRow) => (
	<div className="j-parts" {...(tight(row.parts) ? { "data-tight": "" } : {})}>
		{row.own !== null ? (
			<div className="j-part">
				<span className="j-part-name">{row.own}</span>
			</div>
		) : (
			row.parts.map((part, i) => (
				<span key={`${part.kind}:${part.key}`} className="contents">
					{i > 0 && (
						<span aria-hidden className="j-plus">
							+
						</span>
					)}
					<div
						className="j-part"
						style={{ "--j-part-hue": part.hue ?? undefined } as CSSProperties}
						title={part.description ?? undefined}
					>
						<span className="j-part-name">{row.alone ? ALONE[part.kind].name : part.name}</span>
						<span className="j-part-foot">{row.alone ? ALONE[part.kind].foot : KIND_NAME[part.kind]}</span>
					</div>
				</span>
			))
		)}
	</div>
)

const NO_PARTS: readonly SparkPart[] = []

/** The words of the link to a member's list: how many it holds when that is more than the module shows. */
function doorLink(door: Door): string {
	const top = tileText(door, Math.min(door.titles.length, 11)).top
	return top === "Open" ? door.pageName : top
}

/** What the posters in the module are, for its heading. */
const MEDIA_NAME: Record<Spark["media"], string> = {
	movie: "Movies",
	show: "Shows",
	all: "Movies and shows",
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
		if (window.scrollY > 60) window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" })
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

	// The roll again, in reach once the dice has scrolled away, while the list is still on screen.
	const [away, setAway] = useState(false)
	useEffect(() => {
		const dice = document.querySelector("[data-j-dice]")
		const list = document.querySelector("[data-j-module]")
		if (!dice || !list || typeof IntersectionObserver === "undefined") return
		// The dice counts as on screen until it is under the header; the list, until its end nears the top.
		const seen = { dice: true, list: true }
		const watch = (target: Element, key: "dice" | "list", top: number) => {
			const observer = new IntersectionObserver(
				([entry]) => {
					seen[key] = entry.isIntersecting
					setAway(!seen.dice && seen.list)
				},
				{ rootMargin: `-${top}px 0px 0px 0px` },
			)
			observer.observe(target)
			return observer
		}
		const observers = [watch(dice, "dice", 64), watch(list, "list", 200)]
		return () => {
			for (const observer of observers) observer.disconnect()
		}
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
	// Before the first page is there (the server's HTML): the page's usual shelf, without the spark's own posters.
	const lastShelf = useRef<readonly ShelfTitle[] | null>(null)
	if (wanted) lastShelf.current = wanted
	else if (!lastShelf.current) {
		const shown = new Set((spark?.titles ?? []).map((t) => `${t.media_type}:${t.tmdb_id}`))
		lastShelf.current = (member ? memberShelf(member, titles) : titles).filter(
			(t) => !shown.has(`${t.media_type}:${t.tmdb_id}`),
		)
	}
	const shelf = lastShelf.current

	useProtoState({
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		next: roll.next[0]?.label ?? "on its way",
	})

	const doorKey = door?.key
	const doorLine = door?.line
	const row: PartsRow = useMemo(() => {
		const parts = doorKey ? NO_PARTS : (spark?.parts ?? NO_PARTS)
		return {
			parts,
			alone: parts.length === 1 && sameName(parts[0].name, words.name),
			own: doorKey ? (doorLine ?? "") : null,
		}
	}, [doorKey, doorLine, spark, words.name])

	const face = faceOf(spark?.id ?? "none")
	// The rolls before this one, the latest first.
	const earlier = useMemo(
		() =>
			roll.visited
				.filter((seen) => seen.id !== spark?.id)
				.reverse()
				.slice(0, 8),
		[roll.visited, spark?.id],
	)
	const run = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (run.current && !member) run.current.scrollLeft = 0
	}, [sparkId, member])

	return (
		<div className="j-page">
			<Stage grade={door ? null : gradeOf(spark)} shelf={shelf} labelledBy="j-name">
				<div className="j-strip">
					<p className="j-pitch">
						{!member && (
							<span>
								<b>Find something to watch</b> by mood, trope, style or era.
								<span className="j-pitch-more"> Every title has one score.</span>
							</span>
						)}
						<span className="j-pitch-links">
							{!member && (
								<>
									<Link to="/how-it-works" discover="none" className="j-how">
										How it works
									</Link>
									<i aria-hidden />
								</>
							)}
							<DiscoverLink />
						</span>
					</p>
				</div>

				<div className="j-words" data-start-obstacle="">
					<div aria-hidden className="j-pool" />
					<Reel className="j-head" id={words.id} value={words} past={past} row={head} />
					<Reel className="j-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
					<Reel className="j-part-row" id={words.id} value={row} delay={190} row={partsRow} />
					<div className="j-go">
						<Dice
							face={face}
							turn={roll.turn}
							busy={roll.busy}
							label={door ? "Roll the dice" : "Roll again"}
							onRoll={onRoll}
						/>
					</div>
				</div>
			</Stage>

			<div className="j-below">
				<div className="j-wrap">
					<section className="j-module" aria-label={`${words.name}: the titles`} data-j-module>
						<div className="j-mhead">
							<div ref={run} className="j-run">
								{member ? (
									// biome-ignore lint/a11y/useSemanticElements: the ARIA radio pattern on styled buttons
									<div role="radiogroup" aria-label="What the page shows" className="j-tabs">
										{[
											{ key: null as DoorKey | null, label: "Something new" },
											...doorOrder.flatMap((key) => {
												const d = doors.find((x) => x.key === key)
												return d ? [{ key: d.key as DoorKey | null, label: d.label }] : []
											}),
										].map((tab) => (
											<button
												key={tab.key ?? "roll"}
												type="button"
												// biome-ignore lint/a11y/useSemanticElements: the ARIA radio pattern on styled buttons
												role="radio"
												aria-checked={tab.key === open.door}
												className="j-tab"
												data-j-tab={tab.key ?? "roll"}
												onClick={() => showDoor(tab.key)}
											>
												{tab.key === null && <Die face={5} className="j-tab-die" />}
												{tab.label}
											</button>
										))}
									</div>
								) : (
									<>
										<p className="j-mtitle">
											<span key={words.id}>{spark ? MEDIA_NAME[spark.media] : ""}</span>
										</p>
										{earlier.length > 0 && (
											<nav className="j-trail" aria-label="Rolled before" data-j-trail>
												<Caption>Earlier</Caption>
												{earlier.map((seen) => (
													<button
														key={seen.id}
														type="button"
														className="j-crumb"
														style={{ "--j-part-hue": seen.hue ?? undefined } as CSSProperties}
														title={`Back to ${seen.label}`}
														onClick={() => onShow(seen)}
													>
														<i aria-hidden />
														{seen.label}
													</button>
												))}
											</nav>
										)}
									</>
								)}
							</div>
							{door ? (
								<Link to={door.href} discover="none" className="j-quiet" data-j-page>
									{doorLink(door)}
									<ArrowRightIcon aria-hidden />
								</Link>
							) : spark ? (
								<a href={spark.href} className="j-quiet" data-j-page>
									Its own page
									<ArrowRightIcon aria-hidden />
								</a>
							) : null}
						</div>
						<HandOver freeze={freeze}>
							{door ? (
								<DoorResults door={door} turn={turn} />
							) : spark ? (
								<SparkResults spark={spark} turn={turn} onFirstPage={onFirstPage} />
							) : null}
						</HandOver>
					</section>
				</div>
			</div>

			<div className="j-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="j-mini-wrap">
					<div className="j-mini-in">
						<span className="j-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "j-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="j-after">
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
	key: "j",
	name: "Quiet roll",
	notes:
		"Today's start page with one roll in place of the search: the spark's name centered on the wall as the H1 with its line, its parts and one dice, the room whole under it, and its full list as the framed module on the floor where the ledge was. Keeps the painted room at today's size, lit in the spark's color with its titles on the shelves.",
	Guest,
	Member,
}
export default variant
