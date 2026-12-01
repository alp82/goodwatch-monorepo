// The tropes page (`/movies/tropes`): the search across the page, a trope in the spotlight, the groups one at a time,
// "Start from something you know", and every trope by its first letter. A group's list and a letter's list are pages of
// their own with the same head. Server data: server/browse/tropes-hub/. docs/trope-index-data.md
import { useLocation } from "@remix-run/react"
import type { ReactNode } from "react"
import { type Kind, kindNoun } from "~/domain/browse/address"
import { type HubStart, type HubTrope, hubGroup, tagline } from "~/domain/tropes/hub"
import { WRAP } from "~/ui/browse/base"
import { TvTropesCredit } from "~/ui/browse/tropes/parts"
import { Surprise } from "~/ui/browse/tropes/TropesIndex"
import { CAPTION } from "~/ui/eyebrow"
import { PageTitle } from "~/ui/heading"
import { GroupPage, GroupsSection, glow } from "./groups"
import { LetterPage, LettersSection } from "./letters"
import type { To } from "./links"
import { useGroup, useSearch, useSpotlight, useTitle } from "./requests"
import { HubSearchField, Results } from "./search"
import { TitleModule } from "./title"
import { Hold, Told } from "./trope"

/** One trope explained the way its own page's header does it, and Surprise me for another one. */
function Spotlight({
	t,
	kind,
	to,
	onSurprise,
}: {
	t: HubTrope
	kind: Kind
	to: To
	onSurprise: () => void
}) {
	return (
		<section
			aria-label="In the spotlight"
			className="mt-7 rounded-3xl p-5 ring-1 ring-white/10 sm:p-8"
			style={{ background: `${glow(t.color, 24)}, #121826` }}
		>
			<div className="flex items-center justify-between gap-4">
				<h2 className={CAPTION}>In the spotlight</h2>
				<Surprise onPick={onSurprise} />
			</div>
			<Hold
				id={t.id}
				className="mt-4 min-h-[41rem] sm:min-h-[37rem] lg:min-h-[21.5rem] xl:min-h-[20rem]"
			>
				<Told t={t} kind={kind} to={to} posters={4} />
			</Hold>
		</section>
	)
}

/** A part of the page in its width, with a hairline above. */
function Band({ labelledBy, children }: { labelledBy?: string; children: ReactNode }) {
	return (
		<section aria-labelledby={labelledBy} className="scroll-mt-32 border-t border-white/[0.06]">
			<div className={`${WRAP} py-10 sm:py-14`}>{children}</div>
		</section>
	)
}

function headOf(start: HubStart) {
	const { view, kind } = start
	const line = tagline(kindNoun(kind))
	if (!view) return { title: "Tropes", line }
	if ("letter" in view)
		return { title: `Tropes: ${view.letter === "#" ? "0–9" : view.letter}`, line }
	const { name, line: about } = hubGroup(view.group)
	return { title: `Tropes: ${name}`, line: about }
}

/** What stands under the search field. Its states are the page's: a search in between doesn't lose them. */
function Body({ start, to, state }: { start: HubStart; to: To; state: PageState }) {
	const { kind, view, list } = start
	const { spot, group, title } = state
	if (view && list && "group" in view) {
		const section = start.sections[0]
		return section ? (
			<GroupPage
				group={section.group}
				groups={start.groups}
				section={section}
				list={list}
				kind={kind}
				to={to}
			/>
		) : null
	}
	if (view && list && "letter" in view)
		return (
			<div className={`${WRAP} mt-8`}>
				<LetterPage letter={view.letter} list={list} counts={start.letters} kind={kind} to={to} />
			</div>
		)
	return (
		<>
			{spot.trope && (
				<div className={WRAP}>
					<Spotlight t={spot.trope} kind={kind} to={to} onSurprise={spot.next} />
				</div>
			)}
			<GroupsSection sections={start.sections} {...group} kind={kind} to={to} />
			<Band>
				<TitleModule kind={kind} to={to} titles={start.titles} state={title} />
			</Band>
			<Band labelledBy="letters-head">
				<LettersSection kind={kind} to={to} counts={start.letters} />
			</Band>
		</>
	)
}

function usePageState(start: HubStart) {
	return {
		spot: useSpotlight(start.kind, start.spot),
		group: useGroup(start.open),
		title: useTitle(start.kind, start.title),
	}
}
type PageState = ReturnType<typeof usePageState>

function Page({ start, to }: { start: HubStart; to: To }) {
	const { kind } = start
	const state = usePageState(start)
	const search = useSearch(kind, start.search)
	const head = headOf(start)
	return (
		<div className="pb-24">
			<div className={`${WRAP} pt-6 sm:pt-10`}>
				<header>
					<PageTitle className="text-4xl text-white sm:text-5xl">{head.title}</PageTitle>
					<p className="mt-2 text-[15px] leading-snug text-gray-400">{head.line}</p>
					<HubSearchField search={search} className="mt-5" />
				</header>
				{search.on && <Results search={search} kind={kind} to={to} />}
			</div>
			{!search.on && <Body start={start} to={to} state={state} />}
			<div className={WRAP}>
				<TvTropesCredit className="mt-16 border-t border-white/[0.07] pt-6" />
			</div>
		</div>
	)
}

export function TropesHub({ start, to }: { start: HubStart; to: To }) {
	// A navigation starts the page again from what the server sent. Typing, stepping and picking replace only the address.
	const { pathname, search } = useLocation()
	return <Page key={`${pathname}${search}`} start={start} to={to} />
}
