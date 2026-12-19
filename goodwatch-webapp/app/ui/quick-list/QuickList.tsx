// Quick list (/taste/quiz?mode=quick): the rating flow's second mode, a table of the titles the person hasn't
// answered, to score what they've seen and mark the rest. Above the table: the mode switch, the taste strip with the
// flow's milestones (and a guest's sign-up line, then the locked panel at the limit), the search of the whole catalog
// and the filters. Under it, the undo bar. State: model.ts; binding: use-quick-list.ts; rows: QuickTable.tsx.
import { useCallback, useEffect, useRef, useState } from "react"
import { activeFilterCount } from "~/domain/my-scores"
import {
	FilterChips,
	FiltersButton,
	FiltersSheet,
	RowSearch,
} from "~/ui/my-library/scores/ScoreFilters"
import { WRAP } from "~/ui/my-pages/bits"
import { pastCounting, showsSignUpLine } from "~/ui/rating-flow/flow"
import { LockedPanel, SignUpLine, ghostButton } from "~/ui/rating-flow/parts"
import { WORDS } from "~/ui/rating-flow/words"
import type { Score } from "~/server/scores.server"
import type { ScoringMedia } from "~/ui/scoring/types"
import { AskWhySwitch, pressedKey, useSayWhy } from "~/ui/talk/SayWhy"
import { FILTER_GROUPS, type QuickAnswer } from "./model"
import { ModeSwitch, QUICK_PATH, TasteStrip, UndoBar, inField, useSelectsRows } from "./parts"
import { QuickTable } from "./QuickTable"
import { useQuickList } from "./use-quick-list"
import { QUICK_WORDS } from "./words"

const NO_STANDING = () => ({ score: 0, changed: false })

/** A dialog or sheet is open somewhere on the page (the filter sheet, a menu's sheet, a prompt): one that is drawn. */
const dialogOpen = () =>
	[
		...document.querySelectorAll(
			'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]',
		),
	].some((el) => el.getClientRects().length > 0)

export function QuickList({ titles, member }: { titles: ScoringMedia[]; member: boolean }) {
	const q = useQuickList({ titles, member })
	const selects = useSelectsRows()
	const [sheet, setSheet] = useState(false)

	// After a score on one row, Say why floats over the key pressed; any other answer takes it away.
	const why = useSayWhy({ member })
	const { scored, clear } = why
	const rows = useRef(q.rows)
	rows.current = q.rows
	const answerRows = q.answer
	const settled = q.settled
	/**
	 * A change from the score picker of Say why, as a row's answer (with its Undo): after the title's write on its way
	 * settles, so it is never dropped as busy. Rejects when it isn't saved.
	 */
	const change = useCallback(
		async (key: string, a: QuickAnswer | null) => {
			for (;;) {
				await settled(key)
				const done = answerRows([key], a)
				if (done.busy.length) continue
				if (!(await done.saved)) throw new Error("The change was not saved")
				return
			}
		},
		[answerRows, settled],
	)
	const answer = useCallback(
		(keys: readonly string[], a: QuickAnswer | null) => {
			const done = answerRows(keys, a)
			const t = keys.length === 1 ? rows.current.find((r) => r.key === keys[0]) : null
			if (t && a?.type === "score" && done.written.includes(t.key)) {
				const score = a.score as Score
				scored(
					{ mediaType: t.mediaType, tmdbId: t.tmdbId, title: t.title },
					score,
					() => pressedKey(`[data-quick-table] [data-row="${t.key}"]`, score),
					{
						rate: (n) => change(t.key, { type: "score", score: n }),
						clear: () => change(t.key, null),
					},
				)
			} else if (done.written.length) clear()
			return done
		},
		[answerRows, change, scored, clear],
	)

	// U takes the latest change back: not while typing, not while the filter sheet or any other dialog is open, and not
	// for a key something else already took.
	const undoStep = q.undo
	const undo = useCallback(() => {
		clear()
		undoStep()
	}, [clear, undoStep])
	const sheetOpen = useRef(sheet)
	sheetOpen.current = sheet
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
			if (e.key !== "u" && e.key !== "U") return
			if (inField(e) || inField({ target: document.activeElement })) return
			if (sheetOpen.current || dialogOpen()) return
			e.preventDefault()
			undo()
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [undo])

	const filtered = activeFilterCount(q.filters) > 0
	const note = q.searchError ?? (q.searchPending ? QUICK_WORDS.searching : null)
	const waiting = !q.ready || (q.rows.length === 0 && (q.loadingMore || q.searchPending))
	return (
		<div className="overflow-x-clip pt-4 pb-40 text-white md:pt-8" data-quick-list>
			<div className={`${WRAP} flex flex-col gap-3`}>
				<div className="flex flex-wrap items-center gap-3">
					<ModeSwitch mode="quick" />
					{q.tally && (
						<div className="min-w-0 flex-1 basis-72 sm:max-w-md md:ml-auto">
							<TasteStrip
								tally={q.tally}
								step={q.next}
								lit={q.lit}
								toScores={pastCounting(q.tally, member)}
							/>
						</div>
					)}
				</div>
				{q.tally && showsSignUpLine(q.tally, member) && <SignUpLine rated={q.tally.rated} />}
				{q.locked && q.tally && <LockedPanel rated={q.tally.rated} returnTo={QUICK_PATH} />}
				<div className="mt-2 flex flex-wrap items-end justify-between gap-x-6">
					<div>
						<h1 className="text-xs font-bold uppercase tracking-wider text-amber-400/90">
							{QUICK_WORDS.head}
						</h1>
						<p className="mt-1 text-sm text-gray-400">{QUICK_WORDS.line}</p>
					</div>
					{why.member && <AskWhySwitch on={why.auto} onChange={why.setAuto} />}
				</div>
				<div className="flex flex-wrap items-center gap-2.5" data-controls>
					<RowSearch
						q={q.filters.q}
						onChange={(text) => q.setFilters((f) => ({ ...f, q: text }))}
						placeholder={QUICK_WORDS.search}
					/>
					<div className="flex min-w-0 items-center gap-2.5 sm:ml-auto">
						<FiltersButton
							count={activeFilterCount(q.filters)}
							expanded={sheet}
							onClick={() => setSheet(true)}
						/>
					</div>
				</div>
				<FilterChips f={q.filters} set={q.setFilters} />
				<p
					className={`min-h-4 text-xs ${q.searchError || q.error ? "text-red-300" : "text-gray-500"}`}
					aria-live="polite"
					data-note
				>
					{q.error ?? note}
				</p>
				{waiting ? (
					<p className="py-6 text-sm text-gray-400">{WORDS.loading}</p>
				) : q.rows.length === 0 ? (
					<div className="py-6">
						<p className="text-sm text-gray-400">
							{q.inSearch ? QUICK_WORDS.noResults : filtered ? QUICK_WORDS.noMatch : WORDS.empty}
						</p>
						{!q.inSearch && (q.moreStopped || q.moreFailed) && (
							<button type="button" className={`${ghostButton} mt-4`} onClick={q.lookFurther}>
								{q.moreFailed ? WORDS.tryAgain : QUICK_WORDS.lookFurther}
							</button>
						)}
					</div>
				) : (
					<QuickTable
						rows={q.rows}
						answers={q.answers}
						latest={q.latest}
						leaving={q.leaving}
						back={q.back}
						order={q.order}
						onOrder={q.setOrder}
						selects={selects}
						locked={q.locked}
						busy={q.busy}
						onAnswer={answer}
					/>
				)}
				{!waiting && q.rows.length > 0 && (
					<div className="flex min-h-12 flex-col items-center justify-center py-4" data-list-end>
						{q.full && <EndWatch onReach={q.showMore} rows={q.rows.length} />}
						{q.loadingMore ? (
							<p className="text-sm text-gray-400">{QUICK_WORDS.loadingMore}</p>
						) : (
							!q.inSearch &&
							(q.moreStopped || q.moreFailed) && (
								<button type="button" className={ghostButton} onClick={q.lookFurther}>
									{q.moreFailed ? WORDS.tryAgain : QUICK_WORDS.lookFurther}
								</button>
							)
						)}
					</div>
				)}
			</div>
			<FiltersSheet
				open={sheet}
				onClose={() => setSheet(false)}
				titles={q.sheetTitles}
				f={q.filters}
				set={q.setFilters}
				standingOf={NO_STANDING}
				shown={null}
				only={FILTER_GROUPS}
			/>
			{why.ui}
			{q.last && (
				<div className="pointer-events-none fixed inset-x-2 bottom-[calc(var(--nav-dock-height,0px)+0.5rem)] z-40 flex justify-center lg:bottom-6">
					<UndoBar label={q.last.label} answer={q.last.answer} busy={q.last.busy} onUndo={undo} />
				</div>
			)}
		</div>
	)
}

/**
 * Infinite scrolling: calls `onReach` when the end of the rows comes within a screen of the view. Watching again
 * whenever the rows change, so rows that still end within reach ask for more at once.
 */
function EndWatch({ onReach, rows }: { onReach: () => void; rows: number }) {
	const end = useRef<HTMLDivElement>(null)
	useEffect(() => {
		const el = end.current
		if (!el) return
		const observer = new IntersectionObserver(
			(entries) => entries.some((e) => e.isIntersecting) && onReach(),
			{
				rootMargin: "0px 0px 100% 0px",
			},
		)
		observer.observe(el)
		return () => observer.disconnect()
	}, [onReach, rows])
	return <div ref={end} aria-hidden className="h-px w-full" />
}
