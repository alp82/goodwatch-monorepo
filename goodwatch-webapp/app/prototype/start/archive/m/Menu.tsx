// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant m: what a word of the sentence can become.
// The kit's tag choices for one tag of the spark on show (only blends with real titles), as the words they would
// bring into the sentence: "funny", "with a last-second rescue", "from the 90s". The tag's own kind comes first,
// then the other kinds, each under its small name. On a wide screen the menu hangs under the word; on a phone it is
// a sheet from the bottom edge. It also holds the lock (keep this word while rolling) and, for a spark of three,
// the way to take the tag out.
import { XMarkIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useMemo, useRef } from "react"
import {
	type Spark,
	type SparkPart,
	type SparkPartKind,
	type TagChoice,
	type TagChoicesResponse,
	useTagChoices,
} from "~/prototype/start/kit"
import { KIND_NAME } from "./model"
import { choiceWords } from "./phrase"

export type MenuAt = {
	/** The tag: its index in `spark.parts`, or "add" for a third tag. */
	slot: number | "add"
	/** Where the word stands in the page (px from the page's left and top): the menu hangs under its middle. */
	x: number
	y: number
	/** How tall the menu may be there (px): what the screen leaves under the word. */
	room: number
}

/** A small padlock, drawn for 12 px: open while a tag can be kept, closed once it is. */
export function Lock({ closed }: { closed: boolean }) {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="m-lock">
			<path
				d={closed ? "M3.9 5.4V3.9a2.1 2.1 0 0 1 4.2 0v1.5" : "M3.9 5.4V3.4a2.1 2.1 0 0 1 4.1-.6"}
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
			/>
			<rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.4" fill="currentColor" />
		</svg>
	)
}

const KIND_ORDER: readonly SparkPartKind[] = ["mood", "genre", "trope", "theme", "style", "era", "place"]

/** What a group of another kind is called. */
const OTHER: Record<SparkPartKind, string> = {
	mood: "A mood instead",
	genre: "A genre instead",
	trope: "A trope instead",
	theme: "A theme instead",
	style: "A style instead",
	era: "A decade instead",
	place: "A country instead",
}
const ADD: Record<SparkPartKind, string> = {
	mood: "A mood",
	genre: "A genre",
	trope: "A trope",
	theme: "A theme",
	style: "A style",
	era: "A decade",
	place: "A country",
}

const MEDIA_NOTE: Record<Spark["media"], string> = { movie: "movies", show: "shows", all: "movies and shows" }

export function Menu({
	spark,
	at,
	kept,
	canKeep,
	onKeep,
	onPick,
	onRemove,
	onClose,
}: {
	spark: Spark
	at: MenuAt
	/** This tag is kept for the next rolls. */
	kept: boolean
	canKeep: boolean
	onKeep: () => void
	onPick: (choice: TagChoice) => void
	onRemove: (remove: NonNullable<TagChoicesResponse["remove"]>) => void
	onClose: () => void
}) {
	const part: SparkPart | null = at.slot === "add" ? null : (spark.parts[at.slot] ?? null)
	const { choices, remove, loading, failed } = useTagChoices(spark.id, at.slot, { limit: 30 })
	const box = useRef<HTMLDivElement>(null)

	// The tag's own kind first, then the others in one fixed order.
	const groups = useMemo(() => {
		const byKind = new Map<SparkPartKind, TagChoice[]>()
		for (const choice of choices) {
			const list = byKind.get(choice.part.kind)
			if (list) list.push(choice)
			else byKind.set(choice.part.kind, [choice])
		}
		const order = part ? [part.kind, ...KIND_ORDER.filter((kind) => kind !== part.kind)] : KIND_ORDER
		return order.flatMap((kind) => {
			const list = byKind.get(kind)
			return list ? [{ kind, list }] : []
		})
	}, [choices, part])

	// Escape and a press outside close it; the menu takes the focus when it opens.
	useEffect(() => {
		box.current?.focus({ preventScroll: true })
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.stopPropagation()
				onClose()
			}
		}
		const onDown = (event: PointerEvent) => {
			const target = event.target as Element | null
			if (!target || box.current?.contains(target) || target.closest("[data-m-word]")) return
			onClose()
		}
		const onResize = () => onClose()
		document.addEventListener("keydown", onKey)
		document.addEventListener("pointerdown", onDown)
		window.addEventListener("resize", onResize)
		return () => {
			document.removeEventListener("keydown", onKey)
			document.removeEventListener("pointerdown", onDown)
			window.removeEventListener("resize", onResize)
		}
	}, [onClose])

	const said = part ? choiceWords(part, spark.media) : null
	return (
		<>
			<div aria-hidden className="m-menu-shade" />
			<div
				ref={box}
				className="m-menu"
				role="dialog"
				aria-label={part ? `Change ${part.name}` : "Add a third tag"}
				tabIndex={-1}
				data-m-menu={at.slot}
				style={{ "--m-x": `${at.x}px`, "--m-y": `${at.y}px`, "--m-room": `${at.room}px` } as CSSProperties}
			>
				<div className="m-menu-head">
					<p className="m-menu-title">
						{part && said ? (
							<>
								Instead of <b style={{ color: part.hue ?? undefined }}>{said.word}</b>
							</>
						) : (
							"One more tag"
						)}
					</p>
					<button type="button" className="m-menu-x" aria-label="Close" onClick={onClose}>
						<XMarkIcon aria-hidden />
					</button>
				</div>

				<div className="m-menu-body">
					{loading ? (
						<div className="m-menu-wait" aria-busy>
							{Array.from({ length: 9 }, (_, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: placeholders
								<i key={i} />
							))}
						</div>
					) : failed ? (
						<p className="m-menu-note">Couldn't read what fits here. Close this and try again.</p>
					) : groups.length === 0 ? (
						<p className="m-menu-note">
							{part ? "Nothing else fits with the other words right now." : "Nothing more fits with these two."}
						</p>
					) : (
						groups.map(({ kind, list }, g) => (
							<section key={kind} className="m-menu-group">
								<h3 className="m-menu-kind">
									{part ? (g === 0 && kind === part.kind ? KIND_NAME[kind] : OTHER[kind]) : ADD[kind]}
								</h3>
								<ul className="m-opts" {...(kind === "trope" ? { "data-wide": "" } : {})}>
									{list.map((choice) => {
										const words = choiceWords(choice.part, choice.media)
										const other = choice.media !== spark.media
										return (
											<li key={choice.sparkId}>
												<button
													type="button"
													className="m-opt"
													style={{ "--m-tag-hue": choice.part.hue ?? undefined } as CSSProperties}
													title={`${choice.part.name}: ${choice.label}`}
													data-m-choice={choice.sparkId}
													onClick={() => onPick(choice)}
												>
													<i aria-hidden />
													<span className="m-opt-words">
														{words.lead ? <span className="m-opt-lead">{words.lead} </span> : null}
														<b>{words.word}</b>
														{other ? <span className="m-opt-note"> · {MEDIA_NOTE[choice.media]}</span> : null}
													</span>
												</button>
											</li>
										)
									})}
								</ul>
							</section>
						))
					)}
				</div>

				{part && (canKeep || remove) ? (
					<div className="m-menu-foot">
						{canKeep ? (
							<button
								type="button"
								className="m-menu-act"
								aria-pressed={kept}
								data-m-keep-menu
								onClick={onKeep}
							>
								<Lock closed={kept} />
								{kept ? `Rolls keep ${said?.word ?? part.name}` : `Keep ${said?.word ?? part.name} when rolling`}
							</button>
						) : null}
						{remove ? (
							<button type="button" className="m-menu-act" data-m-remove onClick={() => onRemove(remove)}>
								<XMarkIcon aria-hidden className="m-lock" />
								Take it out
							</button>
						) : null}
					</div>
				) : null}
			</div>
		</>
	)
}
