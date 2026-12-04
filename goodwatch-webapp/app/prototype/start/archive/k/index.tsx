// PROTOTYPE (start page, round 3) - throwaway, never merge.
// Variant k, "Title card": round 2's "The whole room" (h) after the owner's list, done straight.
//
// - The roll's words stand centered over the painted room like a title card: "How about", the spark's name (the
//   H1), its line, its two or three tags as large hued words, the amber dice. The room is framed as in variant i:
//   the painting hangs high and is narrower than the screen, so the window and the sofa sit in the first screen's
//   upper half and the bookcases fade into the night at its sides instead of standing as walls.
// - Every tag can be changed by hand: pressing one opens its choices (TagMenu.tsx: a popover under the tag, a sheet
//   on a phone) as hued words grouped by kind, with "Keep while rolling" for that tag and, for a spark of three,
//   "Remove". A ghost tag adds a third when there are two. A choice lands like a roll.
// - The spark's list starts right under the card and is short: two rows of posters, the first on the room's floor,
//   then "Show all" (the rest opens in place and grows as the visitor scrolls) beside "Its own page".
// - A guest gets the quiz right after it ("Tap three you loved", then picks: the kit's QuizCard, today's look),
//   then How GoodWatch works and Where to start. A member gets their lists as a pill group on top instead; a chosen
//   list fills the same two rows.
// - As in h: the address carries the roll (`?spark=` with the deal's `seed`), the rolls so far stand on the grid's
//   top edge once there are two, and the roll stays in reach in a bar once the dice has scrolled away. h's "Or pick
//   one" is gone: the tags are the way to choose by hand now.
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	QuizCard,
	type QuizInput,
	type Spark,
	type SparkPart,
	type StartVariant,
	type StartVariantProps,
	titleId,
	useMemberData,
	useProtoState,
	useQuiz,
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
import { ShortList, useList } from "./Results"
import { Stage } from "./Stage"
import { type OpenTag, TagMenu } from "./TagMenu"
import { COLUMNS_MAX, KIND_NAME, SHORT_ROWS, addressOf, faceOf, gradeOf, reducedMotion, tagsSize } from "./model"
import { useRoll } from "./useRoll"
import "./k.css"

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
		<Kicker className="k-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "k-name" : undefined}
			className={`k-name ${
				words.name.length > 52
					? "k-name-longer k-name-longest"
					: words.name.length > 40
						? "k-name-longer"
						: words.name.length > 30
							? "k-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="k-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="k-tag-lock">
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
		<div className={wide ? "k-note k-note-wide" : "k-note"}>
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

	// The tag whose choices are open.
	const [menu, setMenu] = useState<OpenTag | null>(null)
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
	const onPick = (next: Spark, focus: string | null) => {
		focusTag.current = focus ?? "first"
		setMenu(null)
		roll.show(next)
	}
	const onTag = (slot: number | "add", anchor: HTMLElement) =>
		setMenu((was) => (was?.slot === slot ? null : { slot, anchor }))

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
		const row = tagsBox.current?.querySelector<HTMLElement>(".k-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-k-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-k-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// The roll again, in reach once the dice has scrolled away, for as long as the spark's list is in sight (the quiz
	// and the sections under it are not the roll's).
	const [gone, setGone] = useState({ dice: false, list: false })
	useEffect(() => {
		const dice = document.querySelector("[data-k-dice]")
		const stage = document.querySelector(".k-stage")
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

	// The list on show: two rows, and the rest of it on "Show all".
	const list = useList(spark, door)
	const [all, setAll] = useState<string | null>(null)
	const showAll = all === list.id
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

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
	const isLoved = quiz.isLoved
	const quizTitles = useMemo(() => {
		const above = new Set((spark?.titles ?? []).slice(0, COLUMNS_MAX * SHORT_ROWS).map(titleId))
		return [...quizPool.slice(quizFrom), ...quizPool.slice(0, quizFrom)]
			.filter((title) => isLoved(title) || !above.has(titleId(title)))
			.slice(0, 16)
	}, [quizPool, quizFrom, spark, isLoved])

	const hold = door ? null : roll.hold
	useProtoState({
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		tag: menu ? (menu.slot === "add" ? "adding a third" : `changing ${spark?.parts[menu.slot]?.name ?? "?"}`) : "closed",
		loaded: list.cards.length,
		list: showAll ? "all" : "two rows",
		more: list.hasMore,
		quiz: member ? "none (member)" : `${quiz.loved.length} of ${quiz.needed}${quiz.done ? ", picks" : ""}`,
	})

	// The tags: the reel rolls them with the spark. The row's value is stable between rolls.
	const doorKey = door?.key
	const keptKey = hold ? keyOf(hold.part) : null
	const menuSlot = menu?.slot ?? null
	const row: Row = useMemo(
		() => ({ parts: door ? NO_PARTS : (spark?.parts ?? NO_PARTS), link: door, kept: keptKey, open: menuSlot }),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[spark?.parts, doorKey, keptKey, menuSlot],
	)
	const face = faceOf(spark?.id ?? "none")
	// The rolls so far, the latest first: the one on show stays in sight, and the one before it is right beside it.
	const trail = roll.visited.length > 1 ? [...roll.visited].reverse() : []
	const trailBox = useRef<HTMLElement>(null)
	const trailSize = trail.length
	useEffect(() => {
		if (trailSize && trailBox.current) trailBox.current.scrollLeft = 0
	}, [trailSize])

	return (
		<div className="k-page">
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="k-name"
			>
				<div className="k-top">
					<div className="k-wrap k-strip">
						<div className="k-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="k-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="k-door-die" />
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
								<p className="k-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="k-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="k-card">
						<div className="k-words" data-start-obstacle="">
							<Reel className="k-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="k-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="k-gap" />
						<div className="k-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="k-tags-box">
								<Reel
									className="k-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="k-tag" tabIndex={live ? undefined : -1}>
												<span className="k-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="k-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="k-tag-row"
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
															className="k-tag"
															style={{ "--k-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-k-slot={live ? slot : undefined}
															data-k-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="k-tag-name font-display">{part.name}</span>
															<span className="k-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="k-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="k-tag k-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-k-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="k-tag-name">
															<span className="k-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="k-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="k-go">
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
					<div aria-hidden className="k-band" />
				</div>

				<div className="k-wrap k-results" data-start-obstacle="">
					<ShortList
						list={list}
						turn={turn}
						name={words.name}
						open={showAll}
						onOpen={(on) => setAll(on ? list.id : null)}
						bar={
							trail.length > 0 ? (
								<nav ref={trailBox} className="k-trail" aria-label="Rolled so far" data-k-trail>
									<Caption className="max-sm:hidden">Rolled so far</Caption>
									{trail.map((seen) => (
										<button
											key={seen.id}
											type="button"
											className="k-crumb"
											style={{ "--k-tag-hue": seen.hue ?? undefined } as CSSProperties}
											aria-current={!door && seen.id === spark?.id ? "true" : undefined}
											onClick={() => onShow(seen)}
										>
											<i aria-hidden />
											{seen.label}
										</button>
									))}
								</nav>
							) : null
						}
						link={
							// A member's list has its page over the dice and as its last card already.
							door ? null : spark ? (
								<a href={spark.href} className="k-quiet" data-k-page>
									Its own page
									<ArrowRightIcon aria-hidden />
								</a>
							) : null
						}
						empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
						note={door?.strip && !door.pending && door.titles.length > 0 ? <Note strip={door.strip} wide /> : null}
					/>
				</div>
			</Stage>

			<TagMenu
				spark={door ? null : spark}
				open={door ? null : menu}
				roll={roll}
				onPick={onPick}
				onClose={(refocus) => {
					if (refocus) menu?.anchor.focus({ preventScroll: true })
					setMenu(null)
				}}
			/>

			<div className="k-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="k-wrap">
					<div className="k-mini-in">
						<span className="k-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "k-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			{!member && (
				<section className="k-wrap k-quiz" aria-label="Picks from three you loved">
					<QuizCard
						quiz={quiz}
						titles={quizTitles}
						line="Three you’ve seen and loved are enough for picks made for you."
						onShuffle={
							quizPool.length > 20
								? () => setQuizFrom((from) => (from + 12) % quizPool.length)
								: undefined
						}
						shuffleLabel="Other titles"
					/>
				</section>
			)}

			<div className="k-wrap k-discover-rest">
				<DiscoverLink />
			</div>

			<div className="k-after">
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
	key: "k",
	name: "Title card",
	notes:
		"The owner's round 3 list done straight on h: a centered title card (name, line, two or three large tags that each open their choices, the dice) over the room framed like i, two rows of posters right under it with Show all, then the quiz. Keeps the painted room, hung higher and narrower so the bookcases fade out at its sides, lit softly in the spark's color.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
