// A trope on the tropes page: explained whole (`Told`: the spotlight, a group's stage, a title's trope), or as a calm
// row. What gives an ending away is covered (domain/tropes/covered.ts). Feel words stand only beside a trope that leads.
import { Link } from "@remix-run/react"
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react"
import { type Kind, kindNoun, kindOne } from "~/domain/browse/address"
import { tropeUrlOf } from "~/domain/tropes/catalog"
import { type Where, coversTitles, isCovered } from "~/domain/tropes/covered"
import { type HubRow, type HubTitle, countWords } from "~/domain/tropes/hub"
import { TWIST, many, twistWords } from "~/domain/tropes/pages"
import { poster } from "~/ui/browse/base"
import { FOCUS, QUICK_T } from "~/ui/browse/motion"
import { TraitWord } from "~/ui/browse/TraitWord"
import { NamePlate } from "~/ui/browse/tropes/parts"
import { revealIn } from "~/ui/details/page-ui"
import { CAPTION } from "~/ui/eyebrow"
import {
	CoverHost,
	Covered,
	coveredLabel,
	focusOnceShown,
	isKeyPress,
	uncover,
	useUncovered,
} from "~/ui/tropes/covered"
import { LinkedText } from "~/ui/tropes/LinkedText"
import { TropeName } from "~/ui/tropes/TropeName"
import { type To, titleTropesHref, tropeHref } from "./links"

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const kindOf = (t: HubRow, kind: Kind) => t.only ?? kind
const nounOf = (t: HubRow, kind: Kind) =>
	t.n === 1 ? kindOne(kindOf(t, kind)) : kindNoun(kindOf(t, kind))

/** "Four movies", "90 movies", "300+ movies". */
export const counted = (t: HubRow, kind: Kind, qualifier = "") =>
	`${capital(countWords(t.n, many))} ${qualifier}${nounOf(t, kind)}`

/** How a title plays a trope, in words; nothing when it plays it straight. */
export const playWords = (play: string | undefined): string | null =>
	TWIST[play as keyof typeof TWIST] ?? null

/**
 * Content that changes in place: a new one fades and lifts in (opacity and transform only). The first one is just
 * there, as the server sent it.
 */
export function Swap({
	id,
	children,
	className = "",
}: {
	id: string
	children: ReactNode
	className?: string
}) {
	const ref = useRef<HTMLDivElement>(null)
	const was = useRef(id)
	useEffect(() => {
		if (was.current === id) return
		was.current = id
		if (ref.current) revealIn(ref.current)
	}, [id])
	return (
		<div ref={ref} className={className}>
			<Fragment key={id}>{children}</Fragment>
		</div>
	)
}

/**
 * A frame for a trope that changes in place: it has room for the tallest one it takes (`className` carries the height
 * per width), and should one still be taller, the frame grows once and stays, so the page under it doesn't move again.
 */
export function Hold({
	id,
	children,
	className = "",
}: {
	id: string
	children: ReactNode
	className?: string
}) {
	const ref = useRef<HTMLDivElement>(null)
	const [min, setMin] = useState(0)
	useEffect(() => {
		const h = ref.current?.offsetHeight ?? 0
		setMin((was) => Math.max(was, h))
	}, [id])
	useEffect(() => {
		const reset = () => setMin(0)
		window.addEventListener("resize", reset)
		return () => window.removeEventListener("resize", reset)
	}, [])
	return (
		<div ref={ref} className={`grid ${className}`} style={min ? { minHeight: min } : undefined}>
			<Swap id={id} className="grid content-start">
				{children}
			</Swap>
		</div>
	)
}

function Stats({ t, kind }: { t: HubRow; kind: Kind }) {
	return (
		<span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-gray-300">
			<span className="font-semibold text-white">{counted(t, kind, "well-known ")}</span>
			<span aria-hidden className="text-gray-600 max-sm:hidden">
				·
			</span>
			<span className="max-sm:w-full">{twistWords[t.twist]}</span>
		</span>
	)
}

/** What the titles with it feel like, as a sentence of colored words. */
export function FeelLine({ t, kind }: { t: HubRow; kind: Kind }) {
	const words = t.feels ?? []
	return (
		<span className="relative z-10">
			{words.map((w, i) => (
				<span key={w.key}>
					{i > 0 && (i === words.length - 1 ? " and " : ", ")}
					<TraitWord trait={w} noun={kindNoun(kindOf(t, kind))} className="font-semibold" />
				</span>
			))}
		</span>
	)
}

/**
 * The titles a trope is named with, each a link to how it uses the trope. Covered for a trope that gives an ending
 * away: which title ends that way is the spoiler.
 */
export function Seen({
	t,
	titles = t.seen ?? [],
	named = true,
	lead = "",
	className = "",
}: {
	t: HubRow
	titles?: HubTitle[]
	/** The trope's own name shows. Until then the links don't say it in their addresses. */
	named?: boolean
	lead?: string
	className?: string
}) {
	const key = `${t.id}#titles`
	const shown = useUncovered(key)
	const covers = coversTitles(t)
	const seen = titles.slice(0, 3)
	if (!seen.length) return null
	const between = (i: number) => (i === 0 ? "" : i === seen.length - 1 ? " and " : ", ")
	const links = seen.map((s, i) => (
		<span key={s.key}>
			{between(i)}
			<Link
				ref={i === 0 && covers ? focusOnceShown(key) : undefined}
				to={titleTropesHref(s, named ? t.id : undefined)}
				prefetch="intent"
				className={`relative z-10 rounded-sm font-semibold text-gray-200 underline decoration-white/15 underline-offset-2 hover:text-white hover:decoration-white/50 ${FOCUS}`}
			>
				{s.title}
			</Link>
		</span>
	))
	if (!covers || shown)
		return (
			<span className={className}>
				{lead}
				{links}
			</span>
		)
	return (
		<CoverHost on className={`!inline-block max-w-full align-bottom ${className}`}>
			{lead}
			<span className="relative z-10 font-semibold">
				<Covered of={key} on tint={t.color} what="titles">
					{seen.map((s, i) => `${between(i)}${s.title}`).join("")}
				</Covered>
			</span>
		</CoverHost>
	)
}

/** The same titles as a few small posters. */
function SeenPosters({ t, n }: { t: HubRow; n: number }) {
	const seen = (t.seen ?? []).slice(0, n)
	if (seen.length < 2) return null
	return (
		<ul
			className="mt-2.5 grid gap-3"
			style={{ gridTemplateColumns: `repeat(${seen.length}, minmax(0, 5.5rem))` }}
		>
			{seen.map((s) => (
				<li key={s.key} className="min-w-0">
					<Link
						to={titleTropesHref(s, t.id)}
						prefetch="intent"
						title={`How ${s.title} uses it`}
						className={`group/p relative z-10 block rounded-lg ${FOCUS}`}
					>
						<img
							src={poster(s.poster, "w154")}
							alt=""
							loading="lazy"
							decoding="async"
							className={`block aspect-[2/3] w-full rounded-lg bg-gray-800 object-cover shadow-lg shadow-black/40 ring-1 ring-white/10 ${QUICK_T} group-hover/p:-translate-y-0.5 group-hover/p:ring-white/30`}
						/>
						<span className="mt-1.5 block truncate text-xs font-semibold text-gray-300 group-hover/p:text-white">
							{s.title}
						</span>
					</Link>
				</li>
			))}
		</ul>
	)
}

function MoreOnTvTropes({ t, held }: { t: HubRow; held: boolean }) {
	const cls = "font-semibold whitespace-nowrap underline underline-offset-2"
	// Its address says the covered name.
	if (held) return <span className={`invisible ${cls}`}>More on TV Tropes</span>
	return (
		<a
			href={tropeUrlOf(t.id)}
			target="_blank"
			rel="noreferrer"
			className={`relative z-10 rounded-sm text-gray-300 decoration-white/20 hover:text-white ${cls} ${FOCUS}`}
		>
			More on TV Tropes<span className="sr-only"> (opens in a new tab)</span>
		</a>
	)
}

/**
 * A trope explained: its name plate, our one-liner, how common it is, TV Tropes' opening where that explains it, on one
 * side; what its titles feel like and where you've seen it on the other. `aside` replaces the other side.
 */
export function Told({
	t,
	kind,
	to,
	where = "browse",
	size = "lg",
	posters = 0,
	aside,
	className = "",
}: {
	t: HubRow
	kind: Kind
	to: To
	where?: Where
	size?: "lg" | "stage"
	/** How many small posters name its titles; 0 names them in words. */
	posters?: number
	/** For a chosen title: in place of the feel words and titles, and without the count and the button. */
	aside?: ReactNode
	className?: string
}) {
	const covered = isCovered(t, where)
	const shown = useUncovered(t.id)
	const held = covered && !shown
	const href = tropeHref(to, kind, t)
	const name = (
		<NamePlate of={t.id} label={t.label} color={t.color} size={size}>
			<Covered of={t.id} on={covered} tint={t.color}>
				<TropeName of={t.id} label={t.label} />
			</Covered>
		</NamePlate>
	)
	return (
		<div
			className={`grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] ${className}`}
		>
			<CoverHost as="div" on={covered} className="flex min-w-0 flex-col">
				<h3>
					{held ? (
						name
					) : (
						<Link
							ref={covered ? focusOnceShown(t.id) : undefined}
							to={href}
							prefetch="intent"
							className={`rounded-sm ${FOCUS}`}
						>
							{name}
						</Link>
					)}
				</h3>
				<p className="mt-4 max-w-xl text-xl leading-snug text-gray-100 sm:text-2xl">
					<Covered of={t.id} on={covered} tint={t.color} press="also">
						{t.line}
					</Covered>
				</p>
				{!aside && (
					<p className="mt-4">
						<Stats t={t} kind={kind} />
					</p>
				)}
				{t.opening && (
					<p className="mt-4 max-w-xl text-[15px] leading-relaxed text-gray-400">
						<Covered of={t.id} on={covered} tint={t.color} press="also">
							{/* Its links sit above the card's own press; under the cover there are none. */}
							<LinkedText
								of={t.id}
								text={t.opening}
								links={t.openingLinks}
								kind={kindOf(t, kind)}
								live={!held}
								linkClassName="relative z-10"
							/>
						</Covered>{" "}
						<MoreOnTvTropes t={t} held={held} />
					</p>
				)}
				{!aside && !held && (
					<span className="block pt-6">
						<Link
							to={href}
							prefetch="intent"
							className={`relative z-10 inline-flex w-fit items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-bold text-gray-950 transition-colors hover:bg-amber-300 ${FOCUS}`}
						>
							See every example <span aria-hidden>›</span>
						</Link>
					</span>
				)}
			</CoverHost>
			<aside className="flex min-w-0 flex-col gap-6 lg:pt-1.5">
				{aside ?? (
					<>
						{/* What a covered ending feels like ("bleak") would give it away too. */}
						{!held && (t.feels?.length ?? 0) > 0 && (
							<div>
								<p className={CAPTION}>What these {kindNoun(kindOf(t, kind))} feel like</p>
								<p className="mt-2 text-lg leading-relaxed text-gray-300">
									<FeelLine t={t} kind={kind} />
								</p>
							</div>
						)}
						{(t.seen?.length ?? 0) > 0 && (
							<div>
								<p className={CAPTION}>You've seen it in</p>
								{posters && !coversTitles(t) ? (
									<SeenPosters t={t} n={posters} />
								) : (
									<p className="mt-2 text-lg leading-relaxed text-gray-300">
										<Seen t={t} named={!held} />
									</p>
								)}
							</div>
						)}
					</>
				)}
			</aside>
		</div>
	)
}

/**
 * A trope as a calm row: its name and our one-liner. It takes the press (to put it on a stage, where the one that is
 * there carries its color as a rule) or is the link to its page. Covered, its first press shows it.
 */
export function CalmRow({
	t,
	where = "browse",
	note,
	...does
}: {
	t: HubRow
	where?: Where
	/** A third line. */
	note?: ReactNode
} & ({ href: string } | { on: boolean; onPick: () => void; onWarm: () => void })) {
	const covered = isCovered(t, where)
	const shown = useUncovered(t.id)
	const on = "on" in does && does.on
	const inner = (
		<>
			<span
				aria-hidden
				className={`absolute top-3 bottom-3 left-0 w-[3px] rounded-full ${QUICK_T} ${on ? "opacity-100" : "opacity-0"}`}
				style={{ background: t.color }}
			/>
			<CoverHost on={covered} className="block">
				<span
					className={`font-display block text-lg leading-snug font-bold ${on ? "text-white" : "text-gray-100 group-hover/c:text-white"}`}
				>
					<Covered of={t.id} on={covered} tint={t.color} press="none">
						<TropeName of={t.id} label={t.label} />
					</Covered>
				</span>
				<span className="mt-0.5 block text-[15px] leading-snug text-gray-400">
					<Covered of={t.id} on={covered} tint={t.color} press="none">
						{t.line}
					</Covered>
				</span>
				{note && <span className="mt-1 block text-[13px] leading-snug text-gray-500">{note}</span>}
			</CoverHost>
		</>
	)
	const cls = `group/c relative flex h-full w-full cursor-pointer flex-col items-stretch justify-start rounded-xl py-2.5 pr-3 pl-4 text-left ${QUICK_T} hover:bg-white/[0.04] ${on ? "bg-white/[0.05]" : ""} ${FOCUS}`
	if (covered && !shown)
		return (
			<button
				type="button"
				aria-label={coveredLabel("trope")}
				onClick={(e) => uncover(t.id, isKeyPress(e))}
				className={cls}
			>
				{inner}
			</button>
		)
	const ref = covered ? focusOnceShown(t.id) : undefined
	return "href" in does ? (
		<Link ref={ref} to={does.href} prefetch="intent" className={cls}>
			{inner}
		</Link>
	) : (
		<button
			ref={ref}
			type="button"
			aria-pressed={on}
			onClick={does.onPick}
			onPointerEnter={does.onWarm}
			onFocus={does.onWarm}
			className={cls}
		>
			{inner}
		</button>
	)
}
