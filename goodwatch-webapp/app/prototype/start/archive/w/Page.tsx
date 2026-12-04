// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant w, "Because you loved": the page.
// What the variant is stands in index.tsx; this is k's page with the kit's tag picker, a guest's love toggles and the
// lanes panel.
import { ArrowDownIcon, ArrowRightIcon, ChevronDownIcon, HeartIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type ProtoState,
	type RecKey,
	type Spark,
	type SparkPart,
	type SparkTitle,
	type StartVariantProps,
	TagPicker,
	recKey,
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
import { LanesPanel } from "./Lanes"
import { type Love, ShortList, useList } from "./Results"
import { Stage } from "./Stage"
import { type Handover, type Lanes, NO_LANES, lovedKeys, readLanes, remove, tap, undo, writeLanes } from "./loved"
import {
	GUEST_COLUMNS,
	KIND_NAME,
	MEMBER_COLUMNS,
	PHONE_MEDIA,
	SHORT_ROWS,
	addressOf,
	faceOf,
	gradeOf,
	reducedMotion,
	tagsSize,
} from "./model"
import { usePicks, warmPicks } from "./usePicks"
import { samePart, useRoll } from "./useRoll"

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
		<Kicker className="w-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "w-name" : undefined}
			className={`w-name ${
				words.name.length > 52
					? "w-name-longer w-name-longest"
					: words.name.length > 40
						? "w-name-longer"
						: words.name.length > 30
							? "w-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="w-line-text">{words.line}</p>

/**
 * The switcher's readout. It reports through a context around the whole page, and a change of that context while
 * "Where to start" is still being hydrated (it hydrates by itself, later) makes React draw that section again from
 * scratch, with an error in the console. So the readout starts a moment after the page has.
 */
function Readout({ state }: { state: ProtoState }) {
	useProtoState(state)
	return null
}

const NO_PARTS: SparkPart[] = []
const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** How long the panel says who took whose lane (and offers it back). */
const HANDOVER_MS = 12000

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="w-tag-lock">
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
		<div className={wide ? "w-note w-note-wide" : "w-note"}>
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

export function Page({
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

	const [settled, setSettled] = useState(false)
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(true), 1500)
		return () => window.clearTimeout(timer)
	}, [])

	// The tag whose choices are open (the kit's picker hangs from its button).
	const [menu, setMenu] = useState<number | "add" | null>(null)
	const anchor = useRef<HTMLElement | null>(null)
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
	const onTag = (slot: number | "add", button: HTMLElement) => {
		anchor.current = button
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
		const row = tagsBox.current?.querySelector<HTMLElement>(".w-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-w-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-w-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// The roll again, in reach once the dice has scrolled away, for as long as the spark's list is in sight (the
	// showcase and the sections under it are not the roll's).
	const [gone, setGone] = useState({ dice: false, list: false })
	useEffect(() => {
		const dice = document.querySelector("[data-w-dice]")
		const stage = document.querySelector(".w-stage")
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
	const columns = member ? MEMBER_COLUMNS : GUEST_COLUMNS
	const list = useList(spark, door, columns)
	const [all, setAll] = useState<string | null>(null)
	const showAll = all === list.id
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// What a guest loved, each title in its lane. Kept for the session: read once the page is up (the server's lanes
	// are empty), written with every change.
	const [lanes, setLanes] = useState<Lanes>(NO_LANES)
	const [handover, setHandover] = useState<Handover | null>(null)
	/** The lane a tap just filled, and the poster that was tapped: the page brings the lane into view. */
	const [filled, setFilled] = useState<{ lane: number; key: RecKey; n: number } | null>(null)
	const lanesNow = useRef(lanes)
	lanesNow.current = lanes
	const guest = !member
	useEffect(() => {
		if (!guest) return
		const had = readLanes()
		if (had) setLanes(had)
	}, [guest])
	const keep = useCallback((next: Lanes) => {
		lanesNow.current = next
		setLanes(next)
		writeLanes(next)
	}, [])
	const onLove = useCallback(
		(title: SparkTitle) => {
			const next = tap(lanesNow.current, title)
			keep(next.lanes)
			setHandover(next.handover)
			if (next.lane < 0) return
			warmPicks(title)
			setFilled((was) => ({ lane: next.lane, key: recKey(title), n: (was?.n ?? 0) + 1 }))
		},
		[keep],
	)
	const onRemove = useCallback(
		(lane: number) => {
			keep(remove(lanesNow.current, lane))
			setHandover(null)
		},
		[keep],
	)
	const onUndo = () => {
		if (handover) keep(undo(lanesNow.current, handover))
		setHandover(null)
	}
	useEffect(() => {
		if (!handover) return
		const timer = window.setTimeout(() => setHandover(null), HANDOVER_MS)
		return () => window.clearTimeout(timer)
	}, [handover])

	const taken = lanes.filter(Boolean).length
	// The way down to the panel from the roll's bar (the whole list may stand between the posters and the picks).
	const toPicks = () => {
		const panel = document.querySelector("[data-w-panel]")
		if (!panel) return
		const top = panel.getBoundingClientRect().top + window.scrollY - 76
		window.scrollTo({ top, behavior: reducedMotion() ? "auto" : "smooth" })
	}

	// A title's picks are read while the pointer rests on its poster, so the tap that follows is answered at once.
	const resting = useRef(0)
	const warm = useCallback((title: SparkTitle | null, now?: boolean) => {
		window.clearTimeout(resting.current)
		if (!title) return
		if (now) warmPicks(title)
		else resting.current = window.setTimeout(() => warmPicks(title), 160)
	}, [])
	const love: Love = useMemo(() => {
		const loved = new Set(lovedKeys(lanes))
		return { has: (key) => loved.has(key), toggle: onLove, warm }
	}, [lanes, onLove, warm])

	// What stands in the results above is never a pick: the two rows, or all that is loaded once the list is open.
	const sparkTitles = spark?.titles
	const loaded = list.titles
	const above = useMemo(() => {
		const known = loaded.length ? loaded : (sparkTitles ?? [])
		return new Set<RecKey>((showAll ? known : known.slice(0, GUEST_COLUMNS.max * SHORT_ROWS)).map(recKey))
	}, [sparkTitles, loaded, showAll])
	const picks = usePicks(guest ? lanes : NO_LANES, above)

	// A lane that fills under the fold comes into view, as far as the poster that was tapped stays in sight (the
	// visitor may tap another). When that wouldn't show the lane (the whole list is open), the page stays.
	useEffect(() => {
		if (!filled) return
		const lane = document.querySelector(`[data-w-lane="${filled.lane}"]`)
		if (!lane) return
		const tapped = document.querySelector(`.w-results [data-sk-love="${filled.key}"]`)
		const phone = window.matchMedia(PHONE_MEDIA).matches
		// What covers the screen's foot: a phone's dock.
		const foot = window.innerHeight - (phone ? 92 : 20)
		const box = lane.getBoundingClientRect()
		const need = box.bottom - foot
		// The tapped poster stays under the site's header (a phone: and clear of most of the roll's bar).
		const most = tapped ? tapped.getBoundingClientRect().top - (phone ? 108 : 76) : need
		const by = Math.min(need, most)
		if (by < 8 || box.top - by > foot - 70) return
		window.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" })
	}, [filled])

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
		loved: member
			? "none (member)"
			: lanes.map((lane, i) => `${i + 1}: ${lane ? lane.title.title : "free"}`).join(" · "),
		picks: member
			? "none (member)"
			: picks.states
					.map((state, i) => `${i + 1}: ${state === "there" ? picks.rows[i].slots.filter(Boolean).length : state}`)
					.join(" · "),
		handover: handover ? `${handover.came.title} took lane ${handover.lane + 1} from ${handover.gone.title}` : "none",
	}

	// The tags: the reel rolls them with the spark. The row's value is stable between rolls.
	const doorKey = door?.key
	const keptKey = hold ? keyOf(hold.part) : null
	const menuSlot = menu
	// The tag the picker is for (any valid one while it is closed).
	const slot = menu ?? 0
	const part = typeof slot === "number" ? (spark?.parts[slot] ?? null) : null
	const kept = !!part && !!roll.hold && samePart(roll.hold.part, part)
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
		<div className="w-page" {...(guest ? { "data-w-guest": "" } : {})}>
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="w-name"
			>
				<div className="w-top">
					<div className="w-wrap w-strip">
						<div className="w-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="w-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="w-door-die" />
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
								<p className="w-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="w-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="w-card">
						<div className="w-words" data-start-obstacle="">
							<Reel className="w-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="w-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="w-gap" />
						<div className="w-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="w-tags-box">
								<Reel
									className="w-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="w-tag" tabIndex={live ? undefined : -1}>
												<span className="w-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="w-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="w-tag-row"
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
															className="w-tag"
															style={{ "--w-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-w-slot={live ? slot : undefined}
															data-w-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="w-tag-name font-display">{part.name}</span>
															<span className="w-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="w-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="w-tag w-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-w-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="w-tag-name">
															<span className="w-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="w-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="w-go">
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
					<div aria-hidden className="w-band" />
				</div>

				<div className="w-wrap w-results" data-start-obstacle="">
					<ShortList
						list={list}
						columns={columns}
						love={guest ? love : undefined}
						ask={
							guest ? (
								<p className="w-ask" data-w-ask-line="">
									<HeartIcon aria-hidden />
									Seen any of these? Tap the ones you loved.
								</p>
							) : undefined
						}
						turn={turn}
						name={words.name}
						open={showAll}
						onOpen={(on) => setAll(on ? list.id : null)}
						bar={
							trail.length > 0 ? (
								<nav ref={trailBox} className="w-trail" aria-label="Rolled so far" data-w-trail>
									<Caption className="max-sm:hidden">Rolled so far</Caption>
									{trail.map((seen) => (
										<button
											key={seen.id}
											type="button"
											className="w-crumb"
											style={{ "--w-tag-hue": seen.hue ?? undefined } as CSSProperties}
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
								<a href={spark.href} className="w-quiet" data-w-page>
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

			{spark && (
				<TagPicker
					spark={spark}
					slot={slot}
					anchorRef={anchor}
					open={!door && menu !== null}
					onClose={() => setMenu(null)}
					onChoose={(choice, next) => onPick(next, keyOf(choice.part))}
					kept={kept}
					canKeep={kept || (!!part && roll.canKeep(part))}
					onToggleKeep={part ? () => roll.toggleKeep(part) : undefined}
					onRemove={(next) => onPick(next, null)}
					phoneMedia={PHONE_MEDIA}
				/>
			)}

			{settled && <Readout state={readout} />}

			<div className="w-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="w-wrap">
					<div className="w-mini-in">
						<span className="w-mini-name">{words.name}</span>
						{guest && taken > 0 && (
							<button
								type="button"
								className="w-mini-picks"
								data-w-to-picks=""
								onClick={toPicks}
								tabIndex={away ? undefined : -1}
							>
								<HeartIcon aria-hidden className="w-mini-heart" />
								Your picks
								<ArrowDownIcon aria-hidden />
							</button>
						)}
						<button
							type="button"
							className={primaryButtonClass("pill", "w-mini-roll")}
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
				<LanesPanel lanes={lanes} picks={picks} handover={handover} onRemove={onRemove} onUndo={onUndo} />
			)}

			<div className="w-wrap w-discover-rest">
				<DiscoverLink />
			</div>

			<div className="w-after">
				{!member && <HowItWorksCorner />}
				<StartBrowse data={browse} />
			</div>
		</div>
	)
}

