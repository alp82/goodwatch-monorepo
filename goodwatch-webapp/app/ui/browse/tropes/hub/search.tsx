// The tropes page's search: one field across the page, and one row per trope found, rich enough to get its meaning
// without opening it.
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import type { Kind } from "~/domain/browse/address"
import { type HubRow, type HubSearch, hubGroup } from "~/domain/tropes/hub"
import { twistWords } from "~/domain/tropes/pages"
import { norm } from "~/domain/tropes/search-words"
import { FOCUS, QUICK_T } from "~/ui/browse/motion"
import { NamePlate } from "~/ui/browse/tropes/parts"
import { MoreRow } from "~/ui/details/page-ui"
import { CAPTION } from "~/ui/eyebrow"
import { SHELL } from "~/ui/filter-bar/motion"
import { LinkedText } from "~/ui/tropes/LinkedText"
import { type To, tropeHref } from "./links"
import type { SearchState } from "./requests"
import { FeelLine, Seen, counted } from "./trope"

/** The page's own search field, large: Discover's search input inside the filter controls' shell. */
export function HubSearchField({
	search,
	className = "",
}: {
	search: SearchState
	className?: string
}) {
	const { text, type, busy } = search
	return (
		<div
			className={`relative flex h-14 scroll-mt-[calc(var(--browse-head-top,10rem)+0.75rem)] items-center gap-3 pr-2 pl-4 transition-shadow focus-within:ring-2 focus-within:ring-amber-400/70 ${SHELL} ${className}`}
			// On a phone the field goes to the top, so the results fit above the keyboard.
			onFocus={(event) => {
				if (!window.matchMedia("(max-width: 639px)").matches) return
				const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
				event.currentTarget.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" })
			}}
		>
			<MagnifyingGlassIcon aria-hidden className="h-5 w-5 shrink-0 text-gray-500" />
			<input
				type="search"
				value={text}
				maxLength={120}
				autoComplete="off"
				autoCorrect="off"
				spellCheck={false}
				enterKeyHint="search"
				aria-label="Find a trope"
				placeholder="Name it, or say what happens"
				onChange={(event) => type(event.target.value)}
				onKeyDown={(event) => {
					if (event.key !== "Escape" || !text) return
					event.preventDefault()
					type("")
				}}
				className="font-display w-full min-w-0 border-0 bg-transparent p-0 text-[19px] leading-tight font-bold text-white outline-none placeholder:font-semibold placeholder:text-gray-500 focus:ring-0 sm:text-[21px] [&::-webkit-search-cancel-button]:hidden"
			/>
			{busy ? (
				<span
					aria-hidden
					className="mr-2.5 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/15 border-t-amber-300"
				/>
			) : text ? (
				<button
					type="button"
					onClick={() => type("")}
					aria-label="Clear"
					className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-gray-400 hover:bg-white/10 hover:text-white ${FOCUS}`}
				>
					<XMarkIcon className="h-5 w-5" />
				</button>
			) : null}
		</div>
	)
}

/** A one-liner with the words that matched the search in white. */
function Marked({ text, answer }: { text: string; answer: HubSearch }) {
	const tokens = norm(answer.q)
		.split(" ")
		.filter((t) => t.length >= 2)
	const fixed = new Set(answer.terms)
	const found = (part: string) => {
		const word = norm(part)
		if (word.length < 2) return false
		return (
			fixed.has(word) || tokens.some((t) => word === t || (t.length >= 3 && word.startsWith(t)))
		)
	}
	return (
		<>
			{text.split(/(\s+)/).map((part, i) =>
				found(part) ? (
					// oxlint-disable-next-line react/no-array-index-key -- the words of one fixed sentence
					<mark key={i} className="bg-transparent font-semibold text-white">
						{part}
					</mark>
				) : (
					part
				),
			)}
		</>
	)
}

function Between({ phone = true }: { phone?: boolean }) {
	return (
		<span aria-hidden className={`text-gray-600 ${phone ? "" : "max-sm:hidden"}`}>
			·
		</span>
	)
}

function ResultRow({ t, kind, to, answer }: { t: HubRow; kind: Kind; to: To; answer: HubSearch }) {
	const twisted = t.twist === "often" || t.twist === "half"
	return (
		<div
			className={`group relative grid gap-x-10 gap-y-2 rounded-2xl px-3 py-4 sm:px-4 lg:grid-cols-[minmax(0,1fr)_15rem] ${QUICK_T} hover:bg-white/[0.04]`}
		>
			<div className="min-w-0">
				<span
					className="mb-1.5 block text-[11px] font-bold tracking-[0.16em] uppercase"
					style={{ color: t.color }}
				>
					{hubGroup(t.group).name}
				</span>
				<Link
					to={tropeHref(to, kind, t)}
					prefetch="intent"
					className={`block w-fit rounded-sm after:absolute after:inset-0 after:rounded-2xl ${FOCUS}`}
				>
					<NamePlate of={t.id} label={t.label} color={t.color} size="md" />
				</Link>
				<p className="mt-2 pl-4 text-[17px] leading-snug text-gray-100">
					<Marked text={t.line} answer={answer} />
				</p>
				{t.opening && (
					<p className="mt-1.5 line-clamp-2 max-w-3xl pl-4 text-sm leading-relaxed text-gray-400 focus-within:line-clamp-none">
						{/* The row is one big link to the trope; a link in its opening sits above it. A link the clamp
						    hides opens the whole opening when the keyboard reaches it. */}
						<LinkedText
							of={t.id}
							text={t.opening}
							links={t.openingLinks}
							kind={t.only ?? kind}
							linkClassName="relative z-10"
						/>
					</p>
				)}
				<p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-4 text-[13px] text-gray-400">
					<span className="font-semibold text-gray-200">{counted(t, kind)}</span>
					{twisted && (
						<>
							<Between />
							<span className="font-semibold text-amber-200">{twistWords[t.twist]}</span>
						</>
					)}
					{(t.seen?.length ?? 0) > 0 && (
						<>
							<Between phone={false} />
							<Seen t={t} lead="In " className="max-sm:w-full" />
						</>
					)}
				</p>
			</div>
			<div className="min-w-0 pl-4 lg:pt-6 lg:pl-0">
				{(t.feels?.length ?? 0) > 0 && (
					<p className="text-[15px] leading-relaxed text-gray-400">
						<span className="lg:hidden">Feels </span>
						<span className={`${CAPTION} mb-1 max-lg:hidden lg:block`}>Feels</span>
						<FeelLine t={t} kind={kind} />
					</p>
				)}
			</div>
		</div>
	)
}

const ROWS = "divide-y divide-white/[0.06]"
const NOTE = "mb-2 px-3 text-sm text-gray-400 sm:px-4"

/** What was understood, when it isn't what was typed. */
function ReadAs({ answer }: { answer: HubSearch }) {
	if (!answer.total) return null
	if (answer.meant)
		return (
			<p className={NOTE}>
				Showing results for <span className="font-semibold text-white">{answer.meant}</span>
			</p>
		)
	if (answer.loose)
		return <p className={NOTE}>Nothing has all of those words. These come closest.</p>
	return null
}

function NothingFound({ q }: { q: string }) {
	return (
		<div className="rounded-2xl bg-white/[0.04] px-5 py-8 text-center ring-1 ring-white/10 sm:py-10">
			<p className="font-display text-xl font-bold text-white">No trope matches “{q}”</p>
			<p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-gray-400">
				Try fewer words, or say what happens in the scene: “the bad guy wins”, “it was all a dream”.
			</p>
		</div>
	)
}

export function Results({ search, kind, to }: { search: SearchState; kind: Kind; to: To }) {
	const answer = search.answer
	if (!answer) return <div className="mt-6 min-h-[60vh]" />
	const rows = (list: HubRow[]) => (
		<ul className={ROWS}>
			{list.map((t) => (
				<li key={t.id}>
					<ResultRow t={t} kind={kind} to={to} answer={answer} />
				</li>
			))}
		</ul>
	)
	return (
		<section aria-label="Tropes found" className="mt-6 min-h-[60vh]">
			<output className="sr-only">
				{answer.total ? `Tropes found for ${answer.q}` : `No trope matches ${answer.q}`}
			</output>
			<ReadAs answer={answer} />
			{answer.rows.length
				? rows(answer.rows)
				: !answer.elsewhere.length && <NothingFound q={answer.q} />}
			{answer.rows.length < answer.total && (
				<MoreRow onClick={search.loadMore} busy={search.more} className="mt-4">
					Show more
				</MoreRow>
			)}
			{answer.elsewhere.length > 0 && (
				<section className="mt-8">
					<p className={`${CAPTION} px-3 sm:px-4`}>
						{kind === "movie" ? "Only in shows" : "Only in movies"}
					</p>
					<div className="mt-1">{rows(answer.elsewhere)}</div>
				</section>
			)}
		</section>
	)
}
