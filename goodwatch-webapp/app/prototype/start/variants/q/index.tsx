// PROTOTYPE (start page, round 4) - throwaway, never merge.
// Variant q, "This or that": variant k's title card, with the member page's duel as the guests' way into the
// recommendations.
//
// Kept from k, as it was (ROUND4.md): the roll's words centered over the painted room ("How about", the spark's name
// as the H1, its line, its two or three tags as large hued words, the amber dice), the room framed high and narrow,
// two rows of posters right under the card with "Show all" and the spark's own page, the rolls so far on the grid's
// top edge, the roll in reach in a bar once the dice has scrolled away, the address that carries the roll, and a
// member's own lists as a pill group on top.
// New in round 4:
// - a tag opens the kit's one picker (`<TagPicker>`: search, tabs, tropes, Keep while rolling, Remove); k's own
//   popover and sheet are gone;
// - under the list a guest gets "This or that" (Duel.tsx, useDuel.ts, pairs.ts): two posters and one question,
//   "Which would you rather watch tonight?", and beside them (below, on a phone) "Your picks so far", the kit's
//   recommendations for the choices, sharpening with each one. After five choices the module turns into the picks
//   with today's sign-up nudge and "Keep going". Then How GoodWatch works and Where to start.
//   A member has no duel (they have For you).
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type RecKey,
	type Spark,
	type SparkPart,
	type StartVariant,
	type StartVariantProps,
	TagPicker,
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
import { ThisOrThat } from "./Duel"
import { Reel } from "./Reel"
import { ShortList, useList } from "./Results"
import { Stage } from "./Stage"
import { KIND_NAME, addressOf, faceOf, gradeOf, reducedMotion, tagsSize } from "./model"
import { useDuel } from "./useDuel"
import { samePart, useRoll } from "./useRoll"
import "./q.css"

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
		<Kicker className="q-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "q-name" : undefined}
			className={`q-name ${
				words.name.length > 52
					? "q-name-longer q-name-longest"
					: words.name.length > 40
						? "q-name-longer"
						: words.name.length > 30
							? "q-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="q-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="q-tag-lock">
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
		<div className={wide ? "q-note q-note-wide" : "q-note"}>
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

/**
 * A guest's duel under the list. `above`: the titles the list is showing, which the duel never deals and never
 * picks.
 */
function GuestDuel({
	seed,
	titles,
	browse,
	above,
}: Pick<StartVariantProps, "seed" | "titles" | "browse"> & { above: readonly RecKey[] }) {
	const duel = useDuel({ seed, titles, browse, above })
	useProtoState({
		duel:
			duel.view === "duel" && duel.pair
				? `pair ${duel.turn} (${duel.pair.kind}): ${duel.pair.left.title.title} or ${duel.pair.right.title.title}`
				: duel.view === "enough"
					? "enough, the picks"
					: "no pair left, the picks",
		chosen: duel.chosen.length ? duel.chosen.map((candidate) => candidate.title.title).join(", ") : "nothing yet",
		picks: duel.picks.length,
		learned: duel.learned.toward.length
			? `${duel.learned.toward.join(", ")}${duel.learned.away.length ? `; away from ${duel.learned.away.join(", ")}` : ""}`
			: duel.chosen.length
				? "the titles themselves"
				: "nothing yet",
	})
	return <ThisOrThat duel={duel} />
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

	// The tag whose choices are open (its place in the spark's tags, or "add"), and the button the picker hangs from.
	const [menu, setMenu] = useState<number | "add" | null>(null)
	const menuAnchor = useRef<HTMLElement | null>(null)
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
	/** A tag's choice lands like a roll. `focus`: the tag that takes the keyboard's focus once it has. */
	const onPick = (next: Spark, focus: string | null) => {
		focusTag.current = focus
		setMenu(null)
		roll.show(next)
	}
	const onTag = (slot: number | "add", anchor: HTMLElement) => {
		menuAnchor.current = anchor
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
		const row = tagsBox.current?.querySelector<HTMLElement>(".q-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-q-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-q-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// The roll again, in reach once the dice has scrolled away, for as long as the spark's list is in sight (the duel
	// and the sections under it are not the roll's).
	const [gone, setGone] = useState({ dice: false, list: false })
	useEffect(() => {
		const dice = document.querySelector("[data-q-dice]")
		const stage = document.querySelector(".q-stage")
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

	// What the list is showing, for the duel under it: never dealt there, never one of its picks.
	const cards = list.cards
	const above = useMemo<RecKey[]>(
		() => (list.own ? [] : cards.flatMap((card) => (/^(movie|show)-\d+$/.test(card.key) ? [card.key.replace("-", ":")] : []))),
		[cards, list.own],
	)

	const hold = door ? null : roll.hold
	useProtoState({
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		tag: menu === null ? "closed" : menu === "add" ? "adding a third" : `changing ${spark?.parts[menu]?.name ?? "?"}`,
		loaded: list.cards.length,
		list: showAll ? "all" : "two rows",
		more: list.hasMore,
	})

	// The tags: the reel rolls them with the spark. The row's value is stable between rolls.
	const doorKey = door?.key
	const keptKey = hold ? keyOf(hold.part) : null
	const menuSlot = menu
	const menuPart = typeof menu === "number" && !door ? (spark?.parts[menu] ?? null) : null
	const menuKept = !!menuPart && !!roll.hold && samePart(roll.hold.part, menuPart)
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
		<div className="q-page">
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="q-name"
			>
				<div className="q-top">
					<div className="q-wrap q-strip">
						<div className="q-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="q-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="q-door-die" />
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
								<p className="q-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="q-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="q-card">
						<div className="q-words" data-start-obstacle="">
							<Reel className="q-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="q-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="q-gap" />
						<div className="q-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="q-tags-box">
								<Reel
									className="q-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="q-tag" tabIndex={live ? undefined : -1}>
												<span className="q-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="q-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="q-tag-row"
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
															className="q-tag"
															style={{ "--q-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-q-slot={live ? slot : undefined}
															data-q-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="q-tag-name font-display">{part.name}</span>
															<span className="q-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="q-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="q-tag q-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-q-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="q-tag-name">
															<span className="q-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="q-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="q-go">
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
					<div aria-hidden className="q-band" />
				</div>

				<div className="q-wrap q-results" data-start-obstacle="">
					<ShortList
						list={list}
						turn={turn}
						name={words.name}
						open={showAll}
						onOpen={(on) => setAll(on ? list.id : null)}
						bar={
							trail.length > 0 ? (
								<nav ref={trailBox} className="q-trail" aria-label="Rolled so far" data-q-trail>
									<Caption className="max-sm:hidden">Rolled so far</Caption>
									{trail.map((seen) => (
										<button
											key={seen.id}
											type="button"
											className="q-crumb"
											style={{ "--q-tag-hue": seen.hue ?? undefined } as CSSProperties}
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
								<a href={spark.href} className="q-quiet" data-q-page>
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

			{spark && !door && (
				<TagPicker
					spark={spark}
					slot={menu ?? 0}
					anchorRef={menuAnchor}
					open={menu !== null}
					onClose={() => setMenu(null)}
					onChoose={(choice, next, byKey) => onPick(next, byKey ? `${choice.part.kind}:${choice.part.key}` : null)}
					kept={menuKept}
					canKeep={menuKept || (!!menuPart && roll.canKeep(menuPart))}
					onToggleKeep={() => menuPart && roll.toggleKeep(menuPart)}
					onRemove={(next) => onPick(next, "first")}
				/>
			)}

			<div className="q-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="q-wrap">
					<div className="q-mini-in">
						<span className="q-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "q-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			{!member && <GuestDuel seed={seed} titles={titles} browse={browse} above={above} />}

			<div className="q-wrap q-discover-rest">
				<DiscoverLink />
			</div>

			<div className="q-after">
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
	key: "q",
	name: "This or that",
	notes:
		"Variant k's title card with the member page's duel as the guests' showcase: which of two posters would you rather watch tonight, and beside it the picks that sharpen with every choice, then the sign-up nudge after five. Keeps the painted room exactly as k frames it.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
