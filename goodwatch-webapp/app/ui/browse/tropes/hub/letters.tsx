// Every trope by the first letter of its name, for someone who knows what it's called. Within a letter the best known
// come first (a letter holds up to two thousand names), the covered names last.
import { Link } from "@remix-run/react"
import { type MouseEvent, useEffect, useRef, useState } from "react"
import type { Kind } from "~/domain/browse/address"
import { hubListPath } from "~/domain/tropes/hub-address"
import { type HubList, LETTERS } from "~/domain/tropes/hub"
import { FOCUS, QUICK_T } from "~/ui/browse/motion"
import { MoreRow } from "~/ui/details/page-ui"
import { SectionHeading } from "~/ui/heading"
import { SELECTED_QUIET } from "~/ui/selection/selected"
import { isPlainPress } from "~/utils/plain-press"
import { type To, tropeHref } from "./links"
import { useList } from "./requests"
import { CalmRow, Swap } from "./trope"
import { usePickedInView } from "./use-picked-in-view"

/** The first rows of a letter. */
const FIRST_ROWS = 16

const said = (letter: string) => (letter === "#" ? "Names that start with a number" : letter)

/** The letters as links to their own pages. `onPick` takes a plain press. */
function Letters({
	kind,
	counts,
	at,
	onPick,
	className = "",
}: {
	kind: Kind
	counts: Record<string, number>
	at: string | null
	onPick?: (letter: string) => void
	className?: string
}) {
	const row = useRef<HTMLElement>(null)
	usePickedInView(row, at)
	return (
		<nav
			ref={row}
			aria-label="First letter"
			data-sideways
			className={`-mx-4 flex gap-1 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 ${className}`}
		>
			{LETTERS.map((letter) => {
				const cls =
					"font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg font-bold"
				if (!counts[letter])
					return (
						<span key={letter} aria-hidden className={`${cls} text-gray-600`}>
							{letter}
						</span>
					)
				return (
					<Link
						key={letter}
						to={hubListPath(kind, { letter })}
						prefetch="none"
						aria-label={said(letter)}
						data-on={letter === at ? "" : undefined}
						aria-current={letter === at ? (onPick ? "true" : "page") : undefined}
						onClick={(ev: MouseEvent) => {
							if (!onPick || !isPlainPress(ev)) return
							ev.preventDefault()
							onPick(letter)
						}}
						className={`${cls} ${QUICK_T} ${FOCUS} ${letter === at ? SELECTED_QUIET : "text-gray-300 hover:bg-white/[0.06] hover:text-white"}`}
					>
						{letter}
					</Link>
				)
			})}
		</nav>
	)
}

function LetterRows({
	letter,
	list,
	busy,
	more,
	short = false,
	kind,
	to,
}: {
	letter: string
	list: HubList
	busy: boolean
	more: () => void
	/** A phone shows six rows until it asks for more. */
	short?: boolean
	kind: Kind
	to: To
}) {
	const end = list.at + list.rows.length
	const left = end < list.total
	return (
		<>
			<ul
				className={`grid gap-x-2 gap-y-1 sm:grid-cols-2 lg:-mx-4 lg:grid-cols-4 ${short && left && list.rows.length <= FIRST_ROWS ? "max-sm:[&>li:nth-child(n+7)]:hidden" : ""}`}
			>
				{list.rows.map((r) => (
					<li key={r.id}>
						<CalmRow t={r} href={tropeHref(to, kind, r)} />
					</li>
				))}
			</ul>
			{left && (
				<MoreRow
					href={hubListPath(kind, { letter }, end)}
					onClick={more}
					busy={busy}
					className="mt-3"
				>
					Show more under {letter === "#" ? "numbers" : letter}
				</MoreRow>
			)}
		</>
	)
}

/** The tropes page's closing part: opens on the first letter once it comes near. */
export function LettersSection({
	kind,
	to,
	counts,
}: {
	kind: Kind
	to: To
	counts: Record<string, number>
}) {
	const { list, busy, load } = useList(kind, null)
	const [at, setAt] = useState<string | null>(null)
	const pick = (letter: string) => {
		setAt(letter)
		load({ letter }, 0, FIRST_ROWS)
	}
	const root = useRef<HTMLDivElement>(null)
	const open = useRef(pick)
	open.current = pick
	const first = LETTERS.find((l) => counts[l])
	useEffect(() => {
		const el = root.current
		if (!el || !first || at) return
		// Letters over nothing look unfinished.
		const io = new IntersectionObserver(
			(entries) => entries.some((e) => e.isIntersecting) && open.current(first),
			{ rootMargin: "300px" },
		)
		io.observe(el)
		return () => io.disconnect()
	}, [first, at])
	const mine = list && "letter" in list.of && list.of.letter === at ? list : null
	return (
		<div ref={root}>
			<SectionHeading id="letters-head">Know what it's called?</SectionHeading>
			<p className="mt-1 text-[15px] leading-snug text-gray-400">
				Every trope by the first letter of its name, the best known first.
			</p>
			<Letters kind={kind} counts={counts} at={at} onPick={pick} className="mt-4" />
			{/* Room for the first rows, so they don't push what follows. */}
			<div className="mt-4 min-h-[19rem]">
				{at && mine && (
					<Swap id={at}>
						<LetterRows
							letter={at}
							list={mine}
							busy={busy}
							more={() => load({ letter: at }, mine.rows.length)}
							short
							kind={kind}
							to={to}
						/>
					</Swap>
				)}
			</div>
		</div>
	)
}

/** A letter's own page. */
export function LetterPage({
	letter,
	list: first,
	counts,
	kind,
	to,
}: {
	letter: string
	list: HubList
	counts: Record<string, number>
	kind: Kind
	to: To
}) {
	const { list, busy, load } = useList(kind, first)
	if (!list) return null
	return (
		<>
			<Letters kind={kind} counts={counts} at={letter} />
			<div className="mt-4">
				<LetterRows
					letter={letter}
					list={list}
					busy={busy}
					more={() => load({ letter }, list.at + list.rows.length)}
					kind={kind}
					to={to}
				/>
			</div>
		</>
	)
}
