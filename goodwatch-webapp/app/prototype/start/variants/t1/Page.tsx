// PROTOTYPE (start page, round 10) - throwaway, never merge.
// Variants t1 to t5: round 9's s2 (the owner: "s2!"), optimized after his three points (ROUND10.md). One page, five
// close settings of it (model.ts `Options`; each variant's index.tsx says which). The same in all five:
// 1. No round blue arrow buttons over posters anywhere, and no "Show all". Where "Show all" stood, two quiet pills page
//    the row by one full view (Pager.tsx): the results (on a phone's two-row grid: the next eight slide in), and the
//    recommendations where there are more than fit.
// 2. The slogan row on top is gone. "How it works" is a mini trailer button under the dice, with air around it
//    (Intro.tsx; four looks, `Options.trailer`). The page's one H1 is still the stable sentence "Find something to
//    watch", now visually hidden (the hero's headline is the roll's tags, a new one on every visit; a member's page,
//    not indexed, keeps the roll's name as its hidden H1).
// 3. A phone's recommendations, in the dock's sheet and in the page's own section, are small posters: a grid of
//    eight, a rail, or a marquee (Shelf.tsx; `Options.recs`), and the sheet's top can be compact (`Options.head`).
// Everything else is s2's (round 9: the tags as the headline, the two-row grid on a phone, the taste band on the seam,
// trait words that run their line to their recommendations, "Save your taste" with the amber pill).
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	type MemberVariantProps,
	type ProtoState,
	type RecKey,
	type Spark,
	type StartVariant,
	type StartVariantProps,
	TagPicker,
	recKey,
	useMemberData,
	useProtoState,
} from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Caption, Kicker } from "~/ui/eyebrow"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { Segmented } from "~/ui/selection/Segmented"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { type Door, type DoorKey, type Strip, doorsOf, orderDoors } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import { Bar } from "./Bar"
import { Dock, type DockState } from "./Dock"
import { Dice, Die } from "./Dice"
import { Horizon } from "./Horizon"
import { Trailer } from "./Intro"
import { Reel } from "./Reel"
import { type Love, ShortList, useColumns, useList } from "./Results"
import { Stage } from "./Stage"
import { type Row, TagsRow, keyOf } from "./Tags"
import { LOVED_ENOUGH, useLoved } from "./loved"
import {
	GUEST_LAYOUT,
	MEMBER_LAYOUT,
	type Options,
	PAGER,
	RAIL_HELD,
	RECS_MOST,
	addressOf,
	faceOf,
	gradeOf,
	reducedMotion,
} from "./model"
import { useRanked } from "./useRanked"
import { samePart, useRoll } from "./useRoll"
import { useTaste } from "./useTaste"
import "./t.css"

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

const NO_PARTS: Spark["parts"] = []

/** What an option can be. The address may say one too (`&recs=marquee`, `&trailer=ring`): any variant, any mix. */
const CHOICES: { [K in keyof Options]: readonly Options[K][] } = {
	results: ["peek", "grid2", "rail2"],
	cue: ["fade", "track", "dots"],
	hero: ["tags", "sentence"],
	cta: ["ledge", "glow"],
	ctaLabel: ["Create account", "Save it"],
	pager: ["more", "these", "next"],
	trailer: ["still", "pill", "ticket", "ring"],
	recs: ["grid", "rail", "marquee"],
	drift: ["one", "two"],
	head: ["compact", "roomy"],
}

function optionsOf(preset: Options, params: URLSearchParams): Options {
	const pick = <K extends keyof Options>(key: K): Options[K] => {
		const asked = params.get(key)
		return (CHOICES[key] as readonly string[]).includes(asked ?? "") ? (asked as Options[K]) : preset[key]
	}
	return {
		results: pick("results"),
		cue: pick("cue"),
		hero: pick("hero"),
		cta: pick("cta"),
		ctaLabel: pick("ctaLabel"),
		pager: pick("pager"),
		trailer: pick("trailer"),
		recs: pick("recs"),
		drift: pick("drift"),
		head: pick("head"),
	}
}

/** What a member's list says when it is short or empty, and where to go. */
function Note({ strip, wide }: { strip: Strip; wide?: boolean }) {
	return (
		<div className={wide ? "t-note t-note-wide" : "t-note"}>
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
 * The switcher's readout. It reports through a context around the whole page, and a change of that context while
 * "Where to start" is still being hydrated (it hydrates by itself, later) makes React draw that section again from
 * scratch, with an error in the console. So the readout starts a moment after the page has.
 */
function Readout({ state }: { state: ProtoState }) {
	useProtoState(state)
	return null
}

const NO_LOVED: never[] = []
const NO_DOCK: DockState = { mode: "off", cap: false }

function Page({
	sparks,
	seed,
	titles,
	browse,
	member,
	options: preset,
	variant,
}: StartVariantProps & { member: MemberStartData | null; options: Options; variant: string }) {
	const [params] = useSearchParams()
	const options = optionsOf(preset, params)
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

	// The tags that flick past while the reel turns: two others of the deal.
	const past = useMemo<Row[]>(() => {
		const others = sparks.filter((s) => s.id !== words.id)
		if (others.length < 2) return []
		const from = turn % others.length
		return [others[from], others[(from + 5) % others.length]].map((other) => ({
			parts: other.parts,
			link: null,
			kept: null,
			open: null,
		}))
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
		if (window.scrollY <= 60) return
		const behavior = reducedMotion() ? "auto" : "smooth"
		// A guest taps in the results and rolls from there (the bar's roll): while the row's top edge is on screen the
		// page stays where it is, so the new posters land in sight and the panel under them stays put. From further
		// down the page goes back to where the dice stands right over the row.
		const grid = member ? null : document.querySelector("[data-t-grid]")?.getBoundingClientRect()
		if (!grid) return window.scrollTo({ top: 0, behavior })
		if (grid.top > 60 && grid.top < window.innerHeight - 160) return
		const dice = document.querySelector("[data-t-dice]")?.getBoundingClientRect()
		window.scrollTo({ top: Math.max(0, window.scrollY + (dice ? dice.top - 88 : grid.top - 240)), behavior })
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
		const address = addressOf(window.location.search, { variant, seed, spark: sparkId, door: open.door })
		if (address !== window.location.search)
			window.history.replaceState(window.history.state, "", address + window.location.hash)
	}, [sparkId, open.door, seed, variant])

	// A choice has landed: its tag takes the focus the menu had.
	useEffect(() => {
		const want = focusTag.current
		focusTag.current = null
		if (!want) return
		const row = tagsBox.current?.querySelector<HTMLElement>(".t-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-t-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-t-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// What is in sight, for the roll bar under the header: the dice, the results' top edge, the stage.
	const [gone, setGone] = useState({ dice: false, edge: false, list: false })
	const guestPage = !member
	useEffect(() => {
		const dice = document.querySelector("[data-t-dice]")
		const stage = document.querySelector(".t-stage")
		const edge = guestPage ? document.querySelector(".t-results") : null
		if (!dice || !stage || typeof IntersectionObserver === "undefined") return
		// Nothing is set while nothing changes: the page's first frames stay free of updates.
		const set = (key: "dice" | "edge" | "list", value: boolean) =>
			setGone((was) => (was[key] === value ? was : { ...was, [key]: value }))
		// Several changes can arrive in one call: the last one is how things stand.
		const last = (entries: IntersectionObserverEntry[]) => entries[entries.length - 1]
		const onDice = new IntersectionObserver((entries) => set("dice", !last(entries).isIntersecting), {
			rootMargin: "-64px 0px 0px 0px",
		})
		// A guest's rail has all but gone up under the header (a strip of its posters' feet is left at most): a bar
		// there covers nothing a visitor taps. While more of the rail shows, no bar stands over it.
		const onEdge = new IntersectionObserver(
			(entries) => set("edge", !last(entries).isIntersecting && last(entries).boundingClientRect.top < 200),
			{ rootMargin: "-200px 0px 0px 0px" },
		)
		const onStage = new IntersectionObserver((entries) => set("list", !last(entries).isIntersecting), {
			rootMargin: "-220px 0px 0px 0px",
		})
		onDice.observe(dice)
		onStage.observe(stage)
		if (edge) onEdge.observe(edge)
		return () => {
			onDice.disconnect()
			onEdge.disconnect()
			onStage.disconnect()
		}
	}, [guestPage])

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

	// A guest's loved titles (the session's), and their posters as the toggles.
	const guest = !member
	const loved = useLoved()
	const love = useMemo<Love | null>(
		() => (guest ? { isLoved: loved.isLoved, toggle: loved.toggle } : null),
		[guest, loved.isLoved, loved.toggle],
	)

	// The list on show: a guest's rail, a member's two rows.
	const layout = guest ? GUEST_LAYOUT : MEMBER_LAYOUT
	const columns = useColumns(layout)
	const list = useList(spark, door, layout, love)
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// What the rail starts with is never one of the recommendations.
	const shownTitles = list.titles
	const blocked = useMemo<ReadonlySet<RecKey>>(() => new Set(shownTitles.slice(0, RAIL_HELD).map(recKey)), [shownTitles])
	const taste = useTaste(guest ? loved.titles : NO_LOVED)
	// The page's own row holds the most (seven beside its heading, a rail of eight on a phone); the dock's tray shows
	// the first of the same.
	const recs = useRanked(guest ? loved.titles : NO_LOVED, blocked, RECS_MOST, taste)

	// The dock at the foot of the screen (a guest's): what it shows just now.
	const [dock, setDock] = useState<DockState>(NO_DOCK)
	const onDock = useCallback(
		(next: DockState) =>
			setDock((was) => (was.mode === next.mode && was.cap === next.cap ? was : next)),
		[],
	)
	// The roll bar under the header: the roll's name once the dice is gone and the stage is still there (for a guest:
	// once the rail has gone up too, so the bar never stands over posters that are being tapped).
	const lovedCount = guest ? loved.titles.length : 0
	const barOn = gone.dice && !gone.list && (gone.edge || !guest)

	const [settled, setSettled] = useState(false)
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(true), 1500)
		return () => window.clearTimeout(timer)
	}, [])

	const hold = door ? null : roll.hold
	const readout: ProtoState = {
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		tag: menu === null ? "closed" : menu === "add" ? "adding a third" : `changing ${spark?.parts[menu]?.name ?? "?"}`,
		loaded: list.cards.length,
		more: list.hasMore,
		bar: barOn ? "the roll's tags, with the roll" : "off",
		results: guest ? options.results : "two rows",
		cue: options.cue,
		hero: options.hero,
		cta: `${options.cta}, "${options.ctaLabel}"`,
		...(guest
			? {
					pills: `${PAGER[options.pager].back} / ${PAGER[options.pager].more}`,
					trailer: options.trailer,
					"phone recs": options.recs === "marquee" ? `marquee, ${options.drift === "two" ? "two rows" : "one row"}` : options.recs,
					"sheet head": options.head,
				}
			: {}),
		...(guest
			? {
					loved: loved.titles.length ? loved.titles.map((title) => title.title).join(", ") : "nothing yet",
					taste: taste.read.sentence.text || "no read yet",
					traits: taste.read.traits.length
						? taste.read.traits.map((trait) => `${trait.label} (${trait.reach} of ${trait.of})`).join(", ")
						: "none",
					recommendations: `${recs.ranked.length} read${recs.loading ? ", reading" : ""}${recs.failed ? ", failed" : ""}`,
					dock: { off: "away (the band has it)", empty: "the empty pill", pill: "the pill", tray: "the tray, risen" }[dock.mode],
					keep: lovedCount >= LOVED_ENOUGH ? `the light button, ${dock.cap ? "in the dock" : "in the band"}` : `${lovedCount} of ${LOVED_ENOUGH}`,
				}
			: {}),
	}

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

	const trailNav =
		trail.length > 0 ? (
			<nav ref={trailBox} className="t-trail" aria-label="Rolled so far" data-t-trail>
				<Caption className="max-sm:hidden">Rolled so far</Caption>
				{trail.map((seen) => (
					<button
						key={seen.id}
						type="button"
						className="t-crumb"
						style={{ "--t-tag-hue": seen.hue ?? undefined } as CSSProperties}
						aria-current={!door && seen.id === spark?.id ? "true" : undefined}
						onClick={() => onShow(seen)}
					>
						<i aria-hidden />
						{seen.label}
					</button>
				))}
			</nav>
		) : null

	return (
		<div
			className="t-page"
			data-t-results={options.results}
			data-t-cue={options.cue}
			data-t-hero={options.hero}
			data-t-cta={options.cta}
			data-t-trailer={guest ? options.trailer : "none"}
			data-t-recs={options.recs}
			data-t-head={options.head}
			{...(guest ? { "data-t-guest": "" } : {})}
		>
			{settled && <Readout state={readout} />}
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="t-name"
				guest={guest}
			>
				{/* The page's one H1, visually hidden: a member's roll by its name, a guest's page by what it is for. */}
				<h1 id="t-name" className="sr-only">
					{member ? words.name : "Find something to watch"}
				</h1>
				<div className="t-top">
					<div className="t-wrap t-strip">
						<div className="t-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="t-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="t-door-die" />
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
							) : null}
						</div>
					</div>

					<div className="t-card">
						<div className="t-eyebrow" data-start-obstacle="">
							<Kicker className="t-kicker" id="t-kicker">
								{words.kicker}
							</Kicker>
						</div>
						<div className="t-ctrl" data-start-obstacle="">
							{/* biome-ignore lint/a11y/useSemanticElements: a labelled group of buttons, not a fieldset */}
							<div
								ref={tagsBox}
								className="t-tags-box"
								role="group"
								aria-label={door ? door.label : spark ? `${words.kicker}: ${spark.parts.map((part) => part.name).join(" + ")}` : undefined}
								data-t-tags=""
							>
								<Reel
									className="t-tags"
									id={words.id}
									value={row}
									past={door ? [] : past}
									row={(value, live) => <TagsRow value={value} live={live} hero={options.hero} onTag={onTag} />}
								/>
							</div>
							<div className="t-go">
								<div className="t-go-in" {...(hold ? { "data-t-tight": "" } : {})}>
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
							{/* Round 10: "How it works", a mini trailer button under the dice. */}
							{guest ? <Trailer look={options.trailer} /> : null}
						</div>
						<div aria-hidden className="t-gap" />
					</div>
					<div aria-hidden className="t-band" />
				</div>

				<div className="t-wrap t-results" data-start-obstacle="">
					<ShortList
						list={list}
						layout={layout}
						columns={columns}
						guest={guest}
						options={options}
						turn={turn}
						name={words.name}
						bar={
							guest ? (
								<>
									<p className="t-prompt" data-t-prompt>
										Tap the ones you loved
									</p>
									{/* A wide screen: the rolls so far, beside the paging pills. */}
									{trailNav ? <div className="t-bar-trail">{trailNav}</div> : null}
								</>
							) : (
								trailNav
							)
						}
						href={
							// A guest's list: the forward pill is the link to the spark's own page (Pager.tsx).
							guest && !door && spark ? spark.href : null
						}
						link={
							// A member's list has its page over the dice and as its last card already.
							door || !spark || guest ? null : (
								<PrimaryButton variant="outline" href={spark.href} className="t-show" data-t-page>
									Show all
									<ArrowRightIcon aria-hidden />
								</PrimaryButton>
							)
						}
						empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
						note={door?.strip && !door.pending && door.titles.length > 0 ? <Note strip={door.strip} wide /> : null}
					/>
				</div>

				{guest && (
					<>
						{/* The door: where the Tab key goes from the results into the dock (Dock.tsx). */}
						<span className="t-dock-door" tabIndex={-1} data-t-dock-door="" />
						{/* Stacked: the rolls so far, under the results. */}
						{trailNav ? <div className="t-wrap t-below">{trailNav}</div> : null}
					</>
				)}
			</Stage>

			{/* The split and what is under it: the taste band, the recommendations on their own surface. */}
			{guest && <Horizon loved={loved.titles} taste={taste} recs={recs} onRemove={loved.remove} options={options} />}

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

			<Bar
				on={barOn}
				name={words.name}
				parts={door ? NO_PARTS : (spark?.parts ?? NO_PARTS)}
				canRoll={gone.dice}
				rollFill
				rollLabel={door ? "Roll the dice" : "Roll again"}
				dieFace={face}
				onRoll={onRoll}
			/>

			{guest && (
				<Dock loved={loved.titles} taste={taste} recs={recs} onRemove={loved.remove} onState={onDock} options={options} />
			)}

			<div className="t-after">
				{!member && <HowItWorksCorner />}
				<StartBrowse data={browse} />
			</div>
		</div>
	)
}

/** One of the round's five variants: the page with its options. */
export function makeVariant(spec: { key: string; name: string; notes: string; options: Options }): StartVariant {
	function Guest(props: StartVariantProps) {
		return <Page {...props} member={null} options={spec.options} variant={spec.key} />
	}
	function Member({ start, later, ...rest }: MemberVariantProps) {
		const data = useMemberData(start, later)
		return <Page {...rest} member={data} options={spec.options} variant={spec.key} />
	}
	return { key: spec.key, name: spec.name, notes: spec.notes, Guest, Member, deal: { parts: "2-3" } }
}
