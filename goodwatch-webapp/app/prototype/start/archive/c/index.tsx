// PROTOTYPE (start page, round 1) - throwaway, never merge.
// Variant c, "Pull a thread": posters first, words second. The page is a wall of well-known posters; every poster
// hangs on a thread (a spark of the deal: a mood, a trope, an era, a mix). Pointing at or tapping a poster shows its
// thread by it and lights the thread's other posters; following the thread regroups the wall: its posters glide to
// the top and everything else on the thread continues under them, endlessly. A member's own lists and their taste's
// sparks are the first threads of the wall. Leaves the painted room.
import { ArrowPathIcon } from "@heroicons/react/20/solid"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type StartVariant,
	type StartVariantProps,
	useMemberData,
	useProtoState,
	useSparks,
} from "~/prototype/start/kit"
import { PrimaryButton, primaryButtonClass } from "~/ui/button/PrimaryButton"
import { PageTitle } from "~/ui/heading"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { type Door, doorsOf } from "~/ui/start/member/doors"
import { WallBrowse } from "./Browse"
import { ThreadView } from "./ThreadView"
import { Wall } from "./Wall"
import {
	type Rects,
	captureRects,
	playFlip,
	reducedMotion,
	useBrowserLayoutEffect,
} from "./flip"
import { type PoolSpark, kindsOfId, usePool } from "./onward"
import { PLAIN_HUE, type Thread, type WallItem, buildWall, eyebrowOf } from "./weave"
import "./c.css"

type Open = { thread: Thread; lead: WallItem[] }

/** A spark of the pool that isn't on the wall, as a thread: its parts and titles come with its results. */
const poolThread = (spark: PoolSpark): Thread => ({
	id: spark.id,
	label: spark.label,
	line: spark.line,
	eyebrow: eyebrowOf(kindsOfId(spark.id)),
	hue: PLAIN_HUE,
	href: "",
	spark: null,
	door: null,
	personal: false,
	pending: false,
})

const scrollNow = (top: number) =>
	window.scrollTo({ top: Math.max(0, top), behavior: "instant" as ScrollBehavior })

function Page({
	sparks: first,
	seed,
	browse,
	doors,
}: StartVariantProps & { doors: readonly Door[] | null }) {
	const member = doors !== null
	const deal = useSparks(first, seed)
	const blocks = useMemo(() => buildWall(deal.sparks, doors), [deal.sparks, doors])
	const threads = useMemo(
		() => new Map(blocks.flatMap((block) => block.threads.map((thread) => [thread.id, thread] as const))),
		[blocks],
	)
	const [open, setOpen] = useState<Open | null>(null)
	const [leaving, setLeaving] = useState<string | null>(null)
	/** The thread whose posters glide back to the wall. */
	const [returned, setReturned] = useState<string | null>(null)
	/** How the wall's posters come in: one after the other for a new deal, together when the wall comes back. Never on the page's first paint. */
	const [arrive, setArrive] = useState<"deal" | "back" | null>(null)
	const wallRef = useRef<HTMLDivElement>(null)
	const threadRef = useRef<HTMLDivElement>(null)
	const rects = useRef<Rects | null>(null)
	const wallScroll = useRef(0)
	const after = useRef<"thread" | "wall" | "hop" | null>(null)
	const timer = useRef<number | undefined>(undefined)
	const pool = usePool(open !== null)
	useEffect(() => () => window.clearTimeout(timer.current), [])

	const follow = useCallback(
		(thread: Thread) => {
			if (leaving || open) return
			const lead = blocks
				.flatMap((block) => block.cells)
				.filter((cell) => cell.thread.id === thread.id && !cell.blank)
			wallScroll.current = window.scrollY
			const go = () => {
				rects.current = captureRects(
					wallRef.current,
					lead.map((cell) => cell.id),
				)
				after.current = "thread"
				setLeaving(null)
				setReturned(null)
				setOpen({ thread, lead })
			}
			if (reducedMotion()) return go()
			// The rest of the wall lets go first; then the thread's posters glide to their new place.
			setLeaving(thread.id)
			timer.current = window.setTimeout(go, 160)
		},
		[blocks, leaving, open],
	)

	const back = useCallback(() => {
		if (!open) return
		rects.current = captureRects(
			threadRef.current,
			open.lead.map((item) => item.id),
		)
		after.current = "wall"
		setArrive("back")
		setReturned(open.lead.length ? open.thread.id : null)
		setOpen(null)
	}, [open])

	const hop = useCallback(
		(spark: PoolSpark) => {
			after.current = "hop"
			setOpen({ thread: threads.get(spark.id) ?? poolThread(spark), lead: [] })
		},
		[threads],
	)

	const { shuffle } = deal
	const dealAgain = useCallback(() => {
		after.current = null
		rects.current = null
		setReturned(null)
		setArrive("deal")
		setOpen(null)
		shuffle()
		window.scrollTo({ top: 0, behavior: reducedMotion() ? ("instant" as ScrollBehavior) : "smooth" })
	}, [shuffle])

	// After the page changed: put the view where it belongs, then let the posters glide from where they were.
	const openId = open?.thread.id ?? null
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the open thread changes
	useBrowserLayoutEffect(() => {
		const what = after.current
		after.current = null
		const from = rects.current
		rects.current = null
		if (what === "wall") {
			scrollNow(wallScroll.current)
			if (from) playFlip(wallRef.current, from)
			return
		}
		const root = threadRef.current
		if (!what || !root) return
		// A thread starts at the page's top, under its title.
		if (window.scrollY > 0) scrollNow(0)
		if (what === "thread" && from) playFlip(root, from)
	}, [openId])

	// Escape leads back to the wall.
	useEffect(() => {
		if (!open) return
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape" && !event.defaultPrevented) back()
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [open, back])

	// A member's list that arrived after the thread was opened: the thread shows it.
	const shown = open ? { ...open, thread: threads.get(open.thread.id) ?? open.thread } : null
	const posters = blocks.reduce((sum, block) => sum + block.cells.length, 0)
	useProtoState({
		view: open ? "a thread" : "the wall",
		threads: threads.size,
		posters,
		seed: deal.seed,
	})

	const dealButton = (
		<PrimaryButton
			variant="outline"
			className="c-deal"
			onClick={dealAgain}
			disabled={deal.loading}
			data-busy={deal.loading ? "" : undefined}
			data-c-deal=""
		>
			<ArrowPathIcon aria-hidden />
			Deal a fresh wall
		</PrimaryButton>
	)

	return (
		<>
			<div className="c-page">
				<div className="c-lamp" aria-hidden />
				<header className="c-intro" data-thread={open ? "" : undefined}>
					<div className="min-w-0">
						<div className="c-intro-title">
							<PageTitle className="text-[1.625rem] leading-[1.15] text-white sm:text-5xl sm:leading-[1.1]">
								Find something to watch
							</PageTitle>
							<button
								type="button"
								className={primaryButtonClass("outline", "c-deal-small")}
								onClick={dealAgain}
								disabled={deal.loading}
								data-busy={deal.loading ? "" : undefined}
								aria-label="Deal a fresh wall"
								title="Deal a fresh wall"
							>
								<ArrowPathIcon aria-hidden />
							</button>
						</div>
						<p className="c-lede">
							{member ? "Your own threads hang first" : "Every poster on this wall hangs on a thread: a mood, a trope, an era"}
							<span className="c-wide">
								{member ? ": next episodes, your wishlist, what fits your taste" : ", an odd little mix"}
							</span>
							{". "}
							<span className="c-how-point">Point at</span>
							<span className="c-how-touch">Tap</span>
							{member ? " a poster to see what it belongs to." : " one that looks good"}
							{member ? null : (
								<>
									<span className="c-wide"> and see what it belongs to</span>.
								</>
							)}
						</p>
					</div>
					<div className="c-intro-acts">
						{dealButton}
						<DiscoverLink />
					</div>
				</header>
				{deal.failed ? (
					<p className="mb-4 text-sm text-red-300" role="status">
						Couldn't deal a new wall. Try again.
					</p>
				) : null}

				{blocks.length ? (
					<div hidden={open !== null}>
						<Wall
							key={deal.seed}
							blocks={blocks}
							rootRef={wallRef}
							active={open === null}
							arrive={arrive}
							leaving={leaving}
							lead={returned}
							onFollow={follow}
						/>
						<div className="c-foot">
							<p>None of these tonight?</p>
							<PrimaryButton
								variant="outline"
								className="c-deal"
								onClick={dealAgain}
								disabled={deal.loading}
								data-busy={deal.loading ? "" : undefined}
							>
								<ArrowPathIcon aria-hidden />
								Deal a fresh wall
							</PrimaryButton>
							<DiscoverLink className="c-foot-discover">Search by anything in Discover</DiscoverLink>
						</div>
					</div>
				) : (
					<p className="py-16 text-center text-gray-400">
						The wall is still being hung. Give it a moment, then reload.
					</p>
				)}

				{shown ? (
					<ThreadView
						key={shown.thread.id}
						thread={shown.thread}
						lead={shown.lead}
						rootRef={threadRef}
						pool={pool}
						dealing={deal.loading}
						onBack={back}
						onDeal={dealAgain}
						onOpen={hop}
					/>
				) : null}
			</div>

			{/* A followed thread never ends, so the rest of the page waits behind the wall. */}
			<div className="c-under" hidden={open !== null}>
				{member ? null : <HowItWorksCorner />}
				<WallBrowse data={browse} />
			</div>
			<div className="c-end" />
		</>
	)
}

function Guest(props: StartVariantProps) {
	return <Page {...props} doors={null} />
}

function Member({ start, later, ...rest }: MemberVariantProps) {
	const data = useMemberData(start, later)
	const doors = useMemo(() => doorsOf(data), [data])
	return <Page {...rest} doors={doors} />
}

const variant: StartVariant = {
	key: "c",
	name: "Pull a thread",
	notes:
		"A wall of posters where each hangs on a named thread (a mood, trope, era or mix): point at or tap a poster to see its thread, follow it and the wall regroups into that thread's full, endless results. Leaves the painted room; the By mood rail is dropped because the moods hang on the wall.",
	Guest,
	Member,
}
export default variant
