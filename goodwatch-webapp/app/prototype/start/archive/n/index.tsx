// PROTOTYPE (start page, round 3) - throwaway, never merge.
// Variant n, "Big reels": variant h's centered title card over the big room, with the tags as the machine.
//
// - The room is framed higher and closer than in h: the wall and the window stand behind the words and the reels,
//   the sofa shows around the dice, and the bookcases at both edges go over into night (Stage.tsx, n.css).
// - The title card, centered: "How about", the spark's name (the H1), its line. Then two or three wide reel windows
//   on the site's translucent panel, each showing one tag as a large word in its own color, with its neighbors
//   peeking in above and below. A reel turns by hand: drag it, use its arrows, or the wheel and the arrow keys while
//   it has the focus (BigReel.tsx). Every stop is a real spark (the kit's tag choices, read ahead for every reel).
//   A tap on the word opens the reel's list (Chooser.tsx). The lock keeps a reel; the amber dice under the reels
//   spins every reel that isn't kept, stopping left to right, and the name and the line follow (useReels.ts).
//   A spark of two can take a third reel; a reel of three can be taken away.
//   On a phone the reels lie down: three full-width rows that turn sideways, since an upright swipe scrolls the page.
// - On the room's floor, the spark's results: two rows, then "Show all" (in place) beside the spark's own page
//   (Results.tsx). While a landing's titles load, the posters that were there stay.
// - A guest then gets the quiz (the kit's card: tap three you loved, get picks), How GoodWatch works and Where to
//   start. A member has no quiz: their lists are h's pill group on top, and a chosen list fills the same floor.
// - The address carries the spark on show (`?spark=` with the deal's `seed`).
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, startTransition, useEffect, useMemo, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	QuizCard,
	type QuizInput,
	type Spark,
	type StartVariant,
	type StartVariantProps,
	titleId,
	useMemberData,
	useProtoState,
	useQuiz,
} from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Kicker } from "~/ui/eyebrow"
import { PageTitle } from "~/ui/heading"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { Segmented } from "~/ui/selection/Segmented"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { type Door, type DoorKey, doorsOf, orderDoors, tileText } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import { Dice, Die } from "./Dice"
import { NameReel } from "./NameReel"
import { type Open, ReelsRow } from "./Reels"
import { Results, useList } from "./Results"
import { Stage } from "./Stage"
import { SHORT_MAX, addressOf, faceOf, gradeOf, reducedMotion } from "./model"
import { useMachine } from "./useMachine"
import { useReels } from "./useReels"
import "./n.css"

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
		<Kicker className="n-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "n-name" : undefined}
			className={`n-name ${words.name.length > 44 ? "n-name-xlong" : words.name.length > 30 ? "n-name-long" : ""}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => (
	<p className={`n-line-text ${words.line.length > 70 ? "n-line-long" : ""}`}>{words.line}</p>
)

const joinNames = (names: readonly string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

function Page({
	sparks,
	seed,
	titles,
	browse,
	member,
}: StartVariantProps & { member: MemberStartData | null }) {
	const [params] = useSearchParams()
	const machine = useMachine(sparks, params.get("spark"))
	const reels = useReels(machine)
	const viewer = usePathViewer()
	const guest = member === null

	// A member's own lists, in the doors' usual order (the ones with titles first), fixed from the first render.
	const doors = useMemo(() => (member ? doorsOf(member, viewer) : []), [member, viewer])
	const [doorOrder] = useState(() => orderDoors(doors).map((door) => door.key))
	const [shownDoor, setShownDoor] = useState<{ door: DoorKey | null; turns: number }>(() => {
		const asked = params.get("door")
		return { door: doors.find((door) => door.key === asked)?.key ?? null, turns: 0 }
	})
	const door = doors.find((d) => d.key === shownDoor.door) ?? null
	const spark = machine.spark
	const turn = machine.turn + shownDoor.turns

	// The reel whose list is open, and the list of results that is shown in full (a new list is short again).
	const [open, setOpen] = useState<Open>(null)
	const [allOf, setAllOf] = useState<string | null>(null)

	// What the words say.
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
	// A reel moved by hand: the words follow in one short step. The dice: they roll in, past two other names.
	const byHand = !door && machine.how === "hand" && shownDoor.turns === 0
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
		if (key === shownDoor.door) return
		setOpen(null)
		setShownDoor((was) => ({ door: key, turns: was.turns + 1 }))
	}
	const onRoll = () => {
		setOpen(null)
		toTop()
		// A roll from one of the member's lists leaves the list: the spark that comes is the page again.
		if (shownDoor.door) setShownDoor((was) => ({ door: null, turns: was.turns }))
		reels.roll()
	}

	// The address carries the spark on show, without a navigation: nothing is read again.
	const sparkId = spark?.id
	useEffect(() => {
		if (!sparkId) return
		const address = addressOf(window.location.search, { seed, spark: sparkId, door: shownDoor.door })
		if (address !== window.location.search)
			window.history.replaceState(window.history.state, "", address + window.location.hash)
	}, [sparkId, shownDoor.door, seed])

	// The roll again, in reach once the dice has scrolled away.
	const [away, setAway] = useState(false)
	useEffect(() => {
		const dice = document.querySelector("[data-n-dice]")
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

	// The list on show, on the room's floor. A spark a reel was turned to is known with its titles once they came.
	const list = useList(spark, door)
	const whole = list.spark
	const learn = machine.learn
	useEffect(() => {
		if (whole) learn(whole)
	}, [whole, learn])

	// The quiz (a guest's): today's best-known titles to tap, without any the two rows above are showing.
	const quiz = useQuiz()
	const quizPool = useMemo(() => {
		const seen = new Set<string>()
		const out: QuizInput[] = []
		for (const title of [...titles, ...browse.top.movie, ...browse.top.show]) {
			const id = titleId(title)
			if (seen.has(id)) continue
			seen.add(id)
			out.push(title)
		}
		return out
	}, [titles, browse])
	const [quizFrom, setQuizFrom] = useState(0)
	// The quiz is all state (nothing to read without scripts) and stands under the first screen: it comes once the
	// page has settled, into room kept for it. (Coming with the page, its first updates reach the Browse section
	// before that has hydrated, which React reports as an error.)
	const [quizUp, setQuizUp] = useState(false)
	useEffect(() => {
		const up = () => startTransition(() => setQuizUp(true))
		if (typeof window.requestIdleCallback !== "function") {
			const timer = window.setTimeout(up, 600)
			return () => window.clearTimeout(timer)
		}
		const idle = window.requestIdleCallback(up, { timeout: 1500 })
		return () => window.cancelIdleCallback(idle)
	}, [])
	const isLoved = quiz.isLoved
	const aboveKey = list.titles.slice(0, SHORT_MAX).map(titleId).join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: aboveKey names the posters above
	const quizTitles = useMemo(() => {
		const above = new Set(aboveKey.split(","))
		return [...quizPool.slice(quizFrom), ...quizPool.slice(0, quizFrom)]
			.filter((title) => isLoved(title) || !above.has(titleId(title)))
			.slice(0, 16)
	}, [quizPool, quizFrom, aboveKey, isLoved])

	const kept = reels.seats.filter((_, i) => reels.locks[i]).map((part) => part.name)
	const allKept = kept.length > 0 && kept.length === reels.seats.length
	useProtoState({
		spark: spark?.label ?? "none",
		open: door ? door.label : "the reels",
		reels: reels.seats.map((part, i) => `${part.name}${reels.locks[i] ? " (kept)" : ""}`).join(" + ") || "none",
		came: machine.turn === 0 ? "from the server" : machine.how === "roll" ? "by the dice" : "by hand",
		rolls: machine.rolls,
		list: open === null ? "closed" : open === "add" ? "adding a third reel" : `choosing for reel ${open + 1}`,
		loaded: door ? door.titles.length : list.titles.length,
		results: allOf === list.id ? "shown in full" : "two rows",
		more: list.hasMore,
		quiz: guest
			? quiz.picks
				? quiz.picks.status === "ready"
					? `${quiz.picks.titles.length} picks (${quiz.picks.source})`
					: "finding picks"
				: `${quiz.loved.length} of ${quiz.needed} loved`
			: "no quiz",
	})

	const face = faceOf(spark?.id ?? "none")
	const tile = door ? tileText(door, door.titles.length) : null
	const rollLabel = door ? "Roll the dice" : "Roll again"
	const note = door
		? null
		: allKept
			? "every reel is kept"
			: kept.length
				? `keeping ${joinNames(kept)}`
				: null
	// After a roll the words follow the reels: they start while the last reel turns and land just after it.
	const wordsDelay = byHand || door ? 0 : Math.max(0, reels.landMs - 520)

	return (
		<div className="n-page" style={{ "--n-hue": (door ? null : spark?.hue) ?? undefined } as CSSProperties}>
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="n-name"
			>
				<div className="n-top">
					<div className="n-wrap n-strip">
						<div className="n-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="n-doors">
									<Segmented
										label="What the page shows"
										value={shownDoor.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="n-door-die" />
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
								<p className="n-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="n-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="n-card">
						<div className="n-words" data-start-obstacle="">
							<NameReel
								className="n-head"
								id={words.id}
								value={words}
								past={byHand ? [] : past}
								row={head}
								quick={byHand}
								delay={wordsDelay}
							/>
							<NameReel
								className="n-line"
								id={words.id}
								value={words}
								past={byHand ? [] : past.slice(0, 1)}
								row={line}
								quick={byHand}
								delay={byHand ? 30 : wordsDelay + 90}
							/>
						</div>
						{door && tile ? (
							<div className="n-reels-box" data-start-obstacle="">
								<Link key={door.key} to={door.href} discover="none" className="n-doorway">
									<b>{tile.top}</b>
									<span>
										{tile.sub}
										<ArrowRightIcon aria-hidden />
									</span>
								</Link>
							</div>
						) : spark ? (
							<ReelsRow spark={spark} reels={reels} turn={machine.turn} open={open} onOpen={setOpen} />
						) : (
							<div className="n-reels-box" />
						)}
						<div className="n-go" data-start-obstacle="">
							<Dice
								face={face}
								turn={machine.rolls}
								busy={reels.busy}
								stuck={reels.stuck}
								note={note}
								label={rollLabel}
								onRoll={onRoll}
							/>
						</div>
					</div>
				</div>

				<div className="n-wrap n-floor">
					<Results
						list={list}
						hold={reels.spinning && !door}
						name={words.name}
						hrefLabel={door ? "The whole list" : "Its own page"}
						turn={turn}
						allOf={allOf}
						onAll={setAllOf}
					/>
				</div>
			</Stage>

			<div className="n-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="n-wrap">
					<div className="n-mini-in">
						<span className="n-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "n-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{rollLabel}
						</button>
					</div>
				</div>
			</div>

			{guest && (
				<section className="n-wrap n-quiz" aria-label="Picks from three you loved">
					{quizUp ? (
						<QuizCard
							quiz={quiz}
							titles={quizTitles}
							heading="Tap three you loved"
							line="Seen any of these? Three you loved are enough for picks of your own."
							onShuffle={
								quizPool.length > 20 ? () => setQuizFrom((from) => (from + 12) % quizPool.length) : undefined
							}
							shuffleLabel="Other titles"
						/>
					) : (
						<div className="n-quiz-room h-[330px] sm:h-[380px] lg:h-[410px]">
							<h2>Tap three you loved</h2>
							<p>Seen any of these? Three you loved are enough for picks of your own.</p>
						</div>
					)}
				</section>
			)}

			{/* The way to Discover where the strip on top has no room for it (n.css shows one of the two). */}
			<div className="n-discover-low">
				<DiscoverLink />
			</div>

			<div className="n-after">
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

const variant: StartVariant = {
	key: "n",
	name: "Big reels",
	notes:
		"The tags are the machine: two or three big reel windows under the name, each turned by hand (drag, arrows, wheel, keys, or its list on a tap) through real combinations, kept with a lock, and spun by the amber dice with a staggered stop; results are two rows with Show all, then the quiz. Keeps the painted room, framed higher and closer so the window and the sofa lead and the bookcases fade at the edges.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
