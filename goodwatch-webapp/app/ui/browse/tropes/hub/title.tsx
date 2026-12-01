// "Start from something you know". First the choice: a field to type any title, and a few well-known ones as posters.
// Then the title's poster beside one of its tropes, explained, with how the title plays it and the way to the write-up
// on the title's own tropes page. Under it, one telling trope from each group, to press. What tells the plot is covered,
// and the module never opens on it.
import { CheckIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type KeyboardEvent, useRef, useState } from "react"
import { type Kind, kindNoun, kindOne } from "~/domain/browse/address"
import { isCovered } from "~/domain/tropes/covered"
import {
	type HubRow,
	type HubTitle,
	type HubTitleTropes,
	countWords,
	hubGroup,
} from "~/domain/tropes/hub"
import { many } from "~/domain/tropes/pages"
import { poster } from "~/ui/browse/base"
import { FOCUS, QUICK_T } from "~/ui/browse/motion"
import { SearchField } from "~/ui/details/page-ui"
import { CAPTION } from "~/ui/eyebrow"
import { SectionHeading } from "~/ui/heading"
import { RowArrows, useStepRow } from "~/ui/row-arrows"
import { useUncovered } from "~/ui/tropes/covered"
import { type To, titleTropesHref } from "./links"
import { type TitleState, useFoundTitles, useWhole, warm } from "./requests"
import { CalmRow, Seen, Swap, Told, playWords } from "./trope"
import { usePickedInView } from "./use-picked-in-view"

const typeA = (kind: Kind) => (kind === "all" ? "Type a movie or show" : `Type a ${kindOne(kind)}`)

function FoundTitle({ t, onPick }: { t: HubTitle; onPick: () => void }) {
	return (
		<button
			type="button"
			onClick={onPick}
			className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 text-left ${QUICK_T} hover:bg-white/[0.06] ${FOCUS}`}
		>
			<img
				src={poster(t.poster, "w92")}
				alt=""
				loading="lazy"
				decoding="async"
				className="h-[3.25rem] w-9 shrink-0 rounded-md bg-gray-800 object-cover ring-1 ring-white/10"
			/>
			<span className="min-w-0 flex-1">
				<span className="block truncate font-semibold text-gray-100">{t.title}</span>
				{t.year && <span className="block text-[13px] text-gray-400">{t.year}</span>}
			</span>
		</button>
	)
}

/** A field to type any title, with what it finds under it. Enter takes the first one; the arrows walk the list. */
function TitleField({
	kind,
	onPick,
	busy,
}: {
	kind: Kind
	onPick: (key: number) => void
	busy: boolean
}) {
	const { text, setText, titles, busy: finding } = useFoundTitles(kind)
	const [open, setOpen] = useState(false)
	const root = useRef<HTMLDivElement>(null)
	const shown = open && text.trim().length > 0
	const take = (key: number) => {
		setText("")
		setOpen(false)
		onPick(key)
	}
	const onKey = (e: KeyboardEvent) => {
		const inField = e.target instanceof HTMLInputElement
		if (e.key === "Enter" && inField && shown && titles[0]) take(titles[0].key)
		if (e.key === "Escape") setOpen(false)
		const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
		if (!d || !shown) return
		e.preventDefault()
		const stops = [...(root.current?.querySelectorAll<HTMLElement>("input, li button") ?? [])]
		const at = stops.indexOf(document.activeElement as HTMLElement)
		stops[Math.min(stops.length - 1, Math.max(0, at + d))]?.focus()
	}
	return (
		// oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the keys of the field inside it
		<div
			ref={root}
			className="relative"
			onKeyDown={onKey}
			onFocus={() => setOpen(true)}
			onBlur={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
			}}
		>
			<SearchField
				value={text}
				onChange={(value) => {
					setText(value)
					setOpen(true)
				}}
				placeholder={typeA(kind)}
				label={`Find a ${kindOne(kind)}`}
				busy={finding || busy}
				className="[&_input]:h-12 [&_input]:rounded-xl [&_input]:text-base"
			/>
			{shown && (
				<div
					// Safari gives a pressed button no focus: the list takes it, so the press doesn't close it first.
					tabIndex={-1}
					className="absolute top-full right-0 left-0 z-40 mt-2 max-h-[22rem] min-w-[17rem] overflow-y-auto rounded-2xl bg-gray-900 p-1.5 shadow-[0_30px_80px_-20px_rgba(0,0,0,.9)] ring-1 ring-white/10"
				>
					{titles.length ? (
						<ul>
							{titles.map((t) => (
								<li key={t.key}>
									<FoundTitle t={t} onPick={() => take(t.key)} />
								</li>
							))}
						</ul>
					) : (
						!finding && (
							<p className="px-3 py-4 text-sm text-gray-400">
								No well-known {kindOne(kind)} is called “{text.trim()}”.
							</p>
						)
					)}
				</div>
			)}
		</div>
	)
}

/** A few titles that clearly are choices: small posters with their names, one of them picked. */
function TitleChoices({
	kind,
	titles,
	current,
	onPick,
}: {
	kind: Kind
	titles: HubTitle[]
	current?: number
	onPick: (key: number) => void
}) {
	const box = useRef<HTMLDivElement>(null)
	usePickedInView(box, current)
	const picked = Math.max(
		0,
		titles.findIndex((t) => t.key === current),
	)
	const onKey = (e: KeyboardEvent, i: number) => {
		const d =
			e.key === "ArrowRight" || e.key === "ArrowDown"
				? 1
				: e.key === "ArrowLeft" || e.key === "ArrowUp"
					? -1
					: 0
		if (!d) return
		e.preventDefault()
		const at = (i + d + titles.length) % titles.length
		onPick(titles[at].key)
		box.current?.querySelectorAll<HTMLElement>("[role=radio]")[at]?.focus()
	}
	return (
		<div
			ref={box}
			role="radiogroup"
			aria-label={`Well-known ${kindNoun(kind)} to start from`}
			data-sideways
			className="-mx-4 flex gap-3 overflow-x-auto px-4 pt-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0.5"
		>
			{titles.map((t, i) => {
				const on = t.key === current
				return (
					<button
						key={t.key}
						type="button"
						// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a poster that is one of a set of choices
						role="radio"
						aria-checked={on}
						data-on={on ? "" : undefined}
						tabIndex={i === picked ? 0 : -1}
						onClick={() => onPick(t.key)}
						onKeyDown={(e) => onKey(e, i)}
						className={`group/t w-[4.75rem] shrink-0 cursor-pointer rounded-lg text-left ${FOCUS}`}
					>
						<span
							className={`relative block overflow-hidden rounded-lg bg-gray-800 ${QUICK_T} group-hover/t:-translate-y-0.5 ${on ? "shadow-[0_0_0_2px_#fbbf24]" : "shadow-[0_0_0_1px_rgba(255,255,255,0.1)] group-hover/t:shadow-[0_0_0_1px_rgba(255,255,255,0.35)]"}`}
						>
							{t.poster && (
								<img
									src={poster(t.poster, "w154")}
									alt=""
									loading="lazy"
									decoding="async"
									className="block aspect-[2/3] w-full object-cover"
								/>
							)}
							{on && (
								<span className="absolute top-1 right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-amber-400 text-gray-950">
									<CheckIcon aria-hidden className="h-3.5 w-3.5" />
								</span>
							)}
						</span>
						<span
							className={`mt-1.5 block truncate text-xs font-semibold ${on ? "text-white" : "text-gray-400 group-hover/t:text-gray-200"}`}
						>
							{t.title}
						</span>
					</button>
				)
			})}
		</div>
	)
}

/** How the title plays the trope, and the way to its write-up. Waits for a covered trope's press. */
function PlayNote({ t, title, named }: { t: HubRow; title: HubTitle; named: boolean }) {
	const words = `${playWords(t.play) ?? "Played straight"} in ${title.title}`
	if (!named) return <p className="text-lg leading-snug font-semibold text-white">{words}</p>
	return (
		<Link
			to={titleTropesHref(title, t.id)}
			prefetch="intent"
			className={`group/n relative z-10 block w-fit max-w-full rounded-sm ${FOCUS}`}
		>
			<span className="block text-lg leading-snug font-semibold text-white">{words}</span>
			<span className="mt-0.5 block text-sm font-bold text-amber-300 group-hover/n:text-amber-200">
				Read how it does it{" "}
				<span aria-hidden className={`inline-block ${QUICK_T} group-hover/n:translate-x-0.5`}>
					›
				</span>
			</span>
		</Link>
	)
}

function OneTrope({ t, of, kind, to }: { t: HubRow; of: HubTitleTropes; kind: Kind; to: To }) {
	const { title, total } = of
	const named = useUncovered(t.id) || !isCovered(t, "title")
	const others = (t.seen ?? []).filter((s) => s.key !== title.key)
	return (
		<Swap
			id={String(title.key)}
			className="mt-7 grid gap-x-8 gap-y-5 border-t border-white/[0.07] pt-7 sm:grid-cols-[9.5rem_minmax(0,1fr)] lg:gap-x-10"
		>
			<div className="flex gap-4 sm:block">
				<img
					src={poster(title.poster, "w342")}
					alt=""
					loading="lazy"
					decoding="async"
					className="aspect-[2/3] w-24 shrink-0 self-start rounded-xl bg-gray-800 object-cover shadow-2xl ring-1 shadow-black/60 ring-white/15 sm:w-full"
				/>
				<div className="min-w-0 sm:mt-3">
					<p className="font-display text-xl leading-tight font-bold text-white">{title.title}</p>
					{title.year && <p className="mt-0.5 text-sm text-gray-400">{title.year}</p>}
					<p className="mt-2 text-sm leading-snug text-gray-400 first-letter:uppercase sm:hidden">
						{countWords(total, many)} of the things it does have a name.
					</p>
				</div>
			</div>
			<Swap id={t.id} className="min-w-0">
				<p className="text-xs font-bold tracking-[0.16em] uppercase" style={{ color: t.color }}>
					{hubGroup(t.group).name} in {title.title}
				</p>
				<Told
					t={t}
					kind={kind}
					to={to}
					size="stage"
					where="title"
					className="mt-3"
					aside={
						<>
							<PlayNote t={t} title={title} named={named} />
							{others.length > 0 && (
								<div>
									<p className={CAPTION}>Also in</p>
									<p className="mt-2 text-lg leading-relaxed text-gray-300">
										<Seen t={t} titles={others} named={named} />
									</p>
								</div>
							)}
						</>
					}
				/>
			</Swap>
		</Swap>
	)
}

export function TitleModule({
	kind,
	to,
	titles,
	state,
}: {
	kind: Kind
	to: To
	titles: HubTitle[]
	state: TitleState
}) {
	const of = state.title
	const [picked, setPicked] = useState<{ title: number; row: HubRow } | null>(null)
	const row = (of && picked?.title === of.title.key ? picked.row : null) ?? of?.lead ?? null
	const whole = useWhole(kind, row)
	const strip = useStepRow<HTMLUListElement>([of?.title.key, of?.rows.length])
	// The chosen title is always among the posters, first when it wasn't one of them.
	const choices = of && !titles.some((t) => t.key === of.title.key) ? [of.title, ...titles] : titles
	return (
		<section aria-labelledby="title-head">
			<div className="grid items-start gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
				<div>
					<SectionHeading id="title-head">Start from something you know</SectionHeading>
					<p className="mt-1 text-[15px] leading-snug text-gray-400">
						Pick a {kindOne(kind)} and see which tropes it uses.
					</p>
					<div className="mt-4">
						<TitleField kind={kind} onPick={state.pick} busy={state.busy} />
					</div>
				</div>
				<div className="min-w-0">
					<p className={`${CAPTION} mb-2 lg:mt-1.5`}>Or one of these</p>
					<TitleChoices
						kind={kind}
						titles={choices.slice(0, 11)}
						current={of?.title.key}
						onPick={state.pick}
					/>
				</div>
			</div>
			{of && whole && <OneTrope t={whole} of={of} kind={kind} to={to} />}
			{of && of.rows.length > 1 && (
				<div className="mt-7 border-t border-white/[0.07] pt-4">
					<div className="flex items-center justify-between gap-4">
						<p className={CAPTION}>Tropes {of.title.title} uses</p>
						<div className="flex items-center gap-4">
							<Link
								to={titleTropesHref(of.title)}
								prefetch="intent"
								className={`group/d rounded-sm text-sm font-bold whitespace-nowrap text-amber-300 hover:text-amber-200 ${FOCUS}`}
							>
								All {many(of.total)} on its page{" "}
								<span
									aria-hidden
									className={`inline-block ${QUICK_T} group-hover/d:translate-x-0.5`}
								>
									›
								</span>
							</Link>
							<RowArrows row={strip} label="tropes" />
						</div>
					</div>
					<ul
						ref={strip.ref}
						onScroll={strip.measure}
						data-sideways
						className="-mx-4 mt-2 flex snap-x scroll-px-4 gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:scroll-px-0 sm:px-0 lg:-mx-4"
					>
						{of.rows.map((r) => (
							<li key={r.id} className="w-[14.5rem] shrink-0 snap-start">
								<CalmRow
									t={r}
									where="title"
									on={row?.id === r.id}
									onPick={() => setPicked({ title: of.title.key, row: r })}
									onWarm={() => warm(kind, r.slug)}
									note={
										<>
											{hubGroup(r.group).name}
											{playWords(r.play) && (
												<span className="text-amber-200"> · {playWords(r.play)}</span>
											)}
										</>
									}
								/>
							</li>
						))}
					</ul>
				</div>
			)}
		</section>
	)
}
