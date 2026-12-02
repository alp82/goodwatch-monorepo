// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant i: the spotlight card, one title standing in the room.
// The look of today's spotlight card (ui/start/spotlight/spotlight.css: the near-black panel, its ring and shadow, the
// light behind it) with the For you panel's parts (the plain poster, the title, the GoodWatch score ring with its
// word). "Not this one" hands over to the next title: the poster and the words each swap in place (i.css `i-swap`),
// in a box of fixed size, so nothing around the card moves.
import { ArrowPathIcon, ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import ScoreRing from "~/ui/details/hero/ScoreRing"
import { Kicker } from "~/ui/eyebrow"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { type Lead, type LeadFacts, fetchLeadFacts, runtimeText } from "./model"

/** How the title on the card changed: the next one of the same spark, or a roll brought another spark's. */
type How = "next" | "roll"

/** The poster files a lead's picture chooses from, and how wide it is drawn (i.css `.i-lead-poster`). */
const POSTER_SIZES = "(min-width: 1200px) and (orientation: landscape) 260px, 130px"
const posterSet = (path: string) => `${tmdbImageUrl(path, "w342")} 342w, ${tmdbImageUrl(path, "w500")} 500w`

/** Fetches a lead's poster ahead of the swap that shows it. */
export function warmLead(lead: Lead | null | undefined): void {
	if (typeof window === "undefined" || !lead?.poster_path) return
	const image = new Image()
	image.decoding = "async"
	image.sizes = POSTER_SIZES
	image.srcset = posterSet(lead.poster_path)
	image.src = tmdbImageUrl(lead.poster_path, "w342")
}

/**
 * What the cards say about the titles asked for so far (runtime, tagline, genres, the member's services), read in
 * one call per new batch. A title missing here just shows less.
 */
export function useLeadFacts(ids: readonly string[]): Record<string, LeadFacts> {
	const [facts, setFacts] = useState<Record<string, LeadFacts>>({})
	const asked = useRef(new Set<string>())
	const key = ids.join(",")
	useEffect(() => {
		const missing = key
			.split(",")
			.filter((id) => id && !asked.current.has(id))
			.slice(0, 12)
		if (!missing.length) return
		for (const id of missing) asked.current.add(id)
		fetchLeadFacts(missing)
			.then((got) => setFacts((was) => ({ ...was, ...got })))
			.catch(() => {})
	}, [key])
	return facts
}

/**
 * One part of the card that changes with the title. When `id` changes, the part on show leaves and the new one
 * comes in over it (transform and opacity only). The one that leaves is out of reach and unread. Pass a stable
 * `value` per id.
 */
function Swap<T>({
	id,
	value,
	how,
	className,
	children,
}: {
	id: string
	value: T
	how: How
	className: string
	children: (value: T, live: boolean) => ReactNode
}) {
	const [state, setState] = useState<{ id: string; value: T; turn: number; leaving: T | null; how: How }>({
		id,
		value,
		turn: 0,
		leaving: null,
		how,
	})
	const now = state.id === id ? state : { id, value, turn: state.turn + 1, leaving: state.value, how }
	if (state.id !== id) setState(now)
	const turn = now.turn
	useEffect(() => {
		if (!turn) return
		const timer = window.setTimeout(() => setState((s) => (s.turn === turn ? { ...s, leaving: null } : s)), 620)
		return () => window.clearTimeout(timer)
	}, [turn])
	return (
		<div className={`i-swap ${className}`}>
			{now.leaving !== null && (
				<div key={`out-${turn}`} className="i-swap-face" data-out={now.how} {...{ inert: "", "aria-hidden": true }}>
					{children(now.leaving, false)}
				</div>
			)}
			<div key={turn} className="i-swap-face" {...(turn > 0 ? { "data-in": now.how } : {})}>
				{children(value, true)}
			</div>
		</div>
	)
}

function metaOf(lead: Lead, facts: LeadFacts | undefined): string {
	const kind = lead.media_type === "show" ? "Show" : facts?.runtime ? runtimeText(facts.runtime) : "Movie"
	return [lead.year ? String(lead.year) : null, kind, facts?.genres.join(", ") || null].filter(Boolean).join(" · ")
}

export function LeadCard({
	lead,
	facts,
	at,
	count,
	turn,
	kicker,
	hue,
	pending = false,
	onNext,
}: {
	/** The title on the card; null while a member's list is on its way, or when it has none. */
	lead: Lead | null
	facts: Record<string, LeadFacts>
	/** Which of the `count` titles "Not this one" goes through is on show. */
	at: number
	count: number
	/** The page's rolls so far: a new title that comes with a new turn came from the dice. */
	turn: number
	/** The card's own line over the title: "Tonight's pick", or what a member's list calls its first title. */
	kicker: string
	/** The spark's own color, for the light behind the card. */
	hue: string | null
	pending?: boolean
	onNext: () => void
}) {
	const turned = useRef(turn)
	const how: How = turned.current === turn ? "next" : "roll"
	useEffect(() => {
		turned.current = turn
	}, [turn])
	if (!lead && !pending) return null
	return (
		<article
			className="i-lead"
			aria-labelledby="i-lead-kicker"
			data-start-obstacle=""
			data-i-lead={lead?.id ?? ""}
			style={{ "--i-hue": hue ?? undefined } as CSSProperties}
		>
			<div aria-hidden className="i-lead-halo" />
			<div className="i-lead-card">
				<div className="i-lead-head">
					<Kicker id="i-lead-kicker">{kicker}</Kicker>
					{count > 1 && (
						<span className="i-lead-dots" aria-hidden>
							{Array.from({ length: count }, (_, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: the dots are places, not titles
								<i key={i} {...(i === at ? { "data-on": "" } : {})} />
							))}
						</span>
					)}
				</div>
				{lead ? (
					<>
						<Swap id={lead.id} value={lead} how={how} className="i-lead-poster">
							{(title, live) => (
								<Link
									to={title.href}
									discover="none"
									className="i-lead-art"
									aria-hidden
									tabIndex={-1}
									{...(live ? { "data-i-lead-art": "" } : {})}
								>
									{title.poster_path ? (
										<img
											src={tmdbImageUrl(title.poster_path, "w342")}
											srcSet={posterSet(title.poster_path)}
											sizes={POSTER_SIZES}
											width={342}
											height={513}
											alt=""
											decoding="async"
											draggable={false}
										/>
									) : (
										<span>{title.title}</span>
									)}
								</Link>
							)}
						</Swap>
						<Swap id={lead.id} value={lead} how={how} className="i-lead-facts">
							{(title, live) => {
								const more = facts[title.id]
								return (
									<>
										<h2 className="i-lead-title">
											<Link to={title.href} discover="none" tabIndex={live ? undefined : -1}>
												{title.title}
											</Link>
										</h2>
										<p className="i-lead-meta">{metaOf(title, more)}</p>
										<div className="i-lead-score">
											<ScoreRing
												media={{ details: { goodwatch_overall_score_normalized_percent: title.score } }}
												size={40}
											/>
										</div>
										{title.note ? (
											<p className="i-lead-note" {...(title.note.rank !== undefined ? { "data-why": "" } : {})}>
												{title.note.rank !== undefined ? <b>{title.note.rank}</b> : null}
												{title.note.text}
											</p>
										) : more?.tagline ? (
											<p className="i-lead-line">{more.tagline}</p>
										) : null}
										{more?.services.length ? (
											<p className="i-lead-on">
												On <b>{more.services.join(", ")}</b>
											</p>
										) : null}
									</>
								)
							}}
						</Swap>
						<div className="i-lead-foot">
							<Link
								to={lead.href}
								discover="none"
								className={primaryButtonClass("outline", "i-lead-open")}
								data-i-lead-open
							>
								Details
								<ArrowRightIcon aria-hidden />
							</Link>
							{count > 1 && (
								<button type="button" className="i-lead-next" data-i-lead-next onClick={onNext}>
									<ArrowPathIcon aria-hidden />
									Not this one
								</button>
							)}
						</div>
					</>
				) : (
					<>
						<div aria-hidden className="i-swap i-lead-poster">
							<div className="i-swap-face">
								<span className="i-lead-art i-lead-blank" />
							</div>
						</div>
						<div aria-hidden className="i-swap i-lead-facts" />
						<div aria-hidden className="i-lead-foot" />
					</>
				)}
			</div>
		</article>
	)
}
