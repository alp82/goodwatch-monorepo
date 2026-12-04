// PROTOTYPE (start page, round 3) - throwaway, never merge.
// Variant l, "Roll, then tap three": variant h's title card over the big room, with the quiz inside the results.
//
// - The room is framed higher and closer than in h: the wall and the window stand behind the words, the sofa's back
//   shows under the dice, and the bookcases at both edges go over into night (Stage.tsx, l.css).
// - The title card, centered: "How about", the spark's name (the H1), its line, two or three big tags, the dice. A
//   tag's word opens its choices in one line right under the tags (Tags.tsx); its pin keeps it while rolling.
// - On the room's floor, one framed module in today's spotlight-card look holds the spark's results: two rows, and
//   "Show all" opens the rest in place (Module.tsx). The quiz is not a section of its own: for a guest every result
//   carries the loved heart, the module's head asks for three and shows them in today's three Loved slots, and the
//   loved titles stay through every roll. At three, the module turns into the picks (the kit's QuizPicks). As on
//   today's page, a new choice after three starts a new three.
// - A member has no quiz: their lists are h's pill group on top, and a chosen list fills the same module.
// - The address carries the roll (`?spark=` with the deal's `seed`); the loved titles last for the browser session
//   (the prototype's own key, never the guest's real progress: the quiz hook's `save` stays off).
import { ArrowRightIcon, ArrowUturnLeftIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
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
import { Module, useList } from "./Module"
import { Reel } from "./Reel"
import { Stage } from "./Stage"
import { type Slot, Tags } from "./Tags"
import { addressOf, faceOf, gradeOf, readLoved, reducedMotion, writeLoved } from "./model"
import { useRoll } from "./useRoll"
import "./l.css"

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
		<Kicker className="l-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "l-name" : undefined}
			className={`l-name ${words.name.length > 44 ? "l-name-xlong" : words.name.length > 30 ? "l-name-long" : ""}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => (
	<p className={`l-line-text ${words.line.length > 70 ? "l-line-long" : ""}`}>{words.line}</p>
)

function Page({
	sparks,
	seed,
	titles,
	browse,
	member,
}: StartVariantProps & { member: MemberStartData | null }) {
	const [params] = useSearchParams()
	const freeze = useRef<(() => void) | null>(null)
	const roll = useRoll(sparks, params.get("spark"), freeze)
	const viewer = usePathViewer()
	const guest = member === null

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

	// The quiz: three loved titles, kept through every roll (and, for the browser session, through a reload).
	const quiz = useQuiz()
	const restored = useRef(false)
	// biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page is up
	useEffect(() => {
		if (!guest || restored.current) return
		restored.current = true
		for (const title of readLoved()) quiz.toggle(title)
	}, [])
	const lovedKey = quiz.loved.map(titleId).join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: lovedKey names the loved titles
	useEffect(() => {
		if (guest && restored.current) writeLoved(quiz.loved)
	}, [lovedKey, guest])

	// The tag whose choices are open, and the list that is shown in full (a new list is short again).
	const [slot, setSlot] = useState<Slot>(null)
	const [allOf, setAllOf] = useState<string | null>(null)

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
	/** Any new choice: the tag's choices close, and after three loved titles a new three begins (as on today's page). */
	const choose = () => {
		setSlot(null)
		quiz.panel.onChoice()
		toTop()
	}
	const showDoor = (key: DoorKey | null) => {
		if (key === open.door) return
		setSlot(null)
		setOpen((was) => ({ door: key, turns: was.turns + 1 }))
	}
	const onRoll = () => {
		choose()
		// A roll from one of the member's lists leaves the list: the spark that comes is the page again.
		if (open.door) setOpen((was) => ({ door: null, turns: was.turns }))
		roll.roll()
	}
	const onPick = (next: Spark) => {
		choose()
		roll.show(next)
	}
	const onBack = () => {
		choose()
		roll.back()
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
		const dice = document.querySelector("[data-l-dice]")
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

	// The list on show, in the module on the floor.
	const list = useList(spark, door)
	const all = allOf === list.id
	const onAll = useCallback((on: boolean) => setAllOf(on ? list.id : null), [list.id])
	// The spark with what the server says about its tags, once its first page has arrived.
	const dressed = spark && list.spark?.id === spark.id ? { ...spark, parts: list.spark.parts } : spark
	const picks = guest && quiz.done

	useProtoState({
		spark: spark?.label ?? "none",
		open: door ? door.label : picks ? "the picks" : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		tag: slot === null ? "closed" : slot === "add" ? "adding a third" : `choosing for tag ${slot + 1}`,
		loved: guest ? `${quiz.loved.length} of ${quiz.needed}${quiz.loved.length ? `: ${quiz.loved.map((t) => t.title).join(", ")}` : ""}` : "no quiz",
		picks: quiz.picks ? (quiz.picks.status === "ready" ? `${quiz.picks.titles.length} (${quiz.picks.source})` : "loading") : "none",
		loaded: door ? door.titles.length : list.titles.length,
		list: all ? "shown in full" : "two rows",
		more: list.hasMore,
	})

	const face = faceOf(spark?.id ?? "none")
	const hold = door ? null : roll.hold
	const tile = door ? tileText(door, door.titles.length) : null
	const rollLabel = door ? "Roll the dice" : "Roll again"

	return (
		<div className="l-page" style={{ "--l-hue": (door ? null : spark?.hue) ?? undefined } as CSSProperties}>
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="l-name"
			>
				<div className="l-top">
					<div className="l-wrap l-strip">
						<div className="l-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="l-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="l-door-die" />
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
								<p className="l-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="l-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="l-card">
						<div className="l-words" data-start-obstacle="">
							<Reel className="l-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="l-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						{door && tile ? (
							<>
								<div className="l-tags" data-start-obstacle="">
									<div key={door.key} className="l-tag" {...(turn > 0 ? { "data-land": "" } : {})}>
										<Link to={door.href} discover="none" className="l-tag-word">
											<span className="l-tag-name">{tile.top}</span>
										</Link>
										<span className="l-tag-foot">
											{tile.sub}
											<ArrowRightIcon aria-hidden className="l-go-arrow" />
										</span>
									</div>
								</div>
								<div className="l-slot" />
							</>
						) : dressed ? (
							<Tags spark={dressed} roll={roll} turn={turn} slot={slot} onSlot={setSlot} onPick={onPick} />
						) : (
							<>
								<div className="l-tags" />
								<div className="l-slot" />
							</>
						)}
						<div className="l-go" data-start-obstacle="">
							<button
								type="button"
								className="l-back"
								aria-label={roll.before ? `Back to ${roll.before.label}` : "Back to the roll before"}
								title={roll.before ? `Back to ${roll.before.label}` : undefined}
								data-l-back=""
								{...(roll.before && !door ? {} : { "data-off": "", tabIndex: -1, "aria-hidden": true })}
								onClick={onBack}
							>
								<ArrowUturnLeftIcon aria-hidden />
							</button>
							<Dice
								face={face}
								turn={roll.turn}
								busy={roll.busy}
								note={hold ? (roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`) : null}
								label={rollLabel}
								onRoll={onRoll}
							/>
						</div>
					</div>
				</div>

				<div className="l-wrap l-floor">
					<Module
						list={list}
						name={words.name}
						note={door ? door.line : (spark?.because ?? null)}
						href={door ? door.href : (spark?.href ?? null)}
						hrefLabel={door ? "The whole list" : "Its own page"}
						hue={door ? null : (spark?.hue ?? null)}
						quiz={guest ? quiz : null}
						turn={turn}
						all={all}
						onAll={onAll}
						face={face}
						onRoll={onRoll}
					/>
					<div className="l-discover-low">
						<DiscoverLink />
					</div>
				</div>
			</Stage>

			<div className="l-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="l-wrap">
					<div className="l-mini-in">
						<span className="l-mini-name">{picks ? "Picks for you" : words.name}</span>
						{all && !picks && (
							<button
								type="button"
								className="l-mini-less"
								tabIndex={away ? undefined : -1}
								onClick={() => {
									setAllOf(null)
									window.scrollTo({ top: 0, behavior: "auto" })
								}}
							>
								Show less
							</button>
						)}
						<button
							type="button"
							className={primaryButtonClass("pill", "l-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{rollLabel}
						</button>
					</div>
				</div>
			</div>

			<div className="l-after">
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
	key: "l",
	name: "Roll, then tap three",
	notes:
		"The rolled results are the quiz: a centered title card with big tags and the dice, and on the floor one framed module whose posters each carry the loved heart, kept through every roll until three turn the module into picks for you. Keeps the painted room, framed higher and closer so the window and the sofa lead and the bookcases fade at the edges.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
