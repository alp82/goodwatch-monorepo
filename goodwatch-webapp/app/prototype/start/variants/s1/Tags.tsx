// PROTOTYPE (start page, round 9) - throwaway, never merge. Variants s1 to s5: the roll's tags as its headline
// (ROUND9 point 2: the roll's big name and its line are gone, "they are just repeating the tags that are already on
// the screen"). One row of the tags' reel, in one of two settings (model.ts `Options.hero`):
// - `tags`: the tags at headline size, side by side, each over its kind ("MOOD"), the Add control as a third;
// - `sentence`: the tags as one centered phrase in the same hued words ("Otherworldly + Drama + Money"), each with
//   a small chevron; the kinds are said to screen readers and in the tooltip only.
// Either way every tag is the button that opens what it can become (the kit's picker hangs from it).
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import type { CSSProperties } from "react"
import type { SparkPart } from "~/prototype/start/kit"
import { type Door, tileText } from "~/ui/start/member/doors"
import { KIND_NAME, type Options, phraseSize, tagsSize } from "./model"

/** The tags' row as the reel shows it. */
export type Row = {
	parts: SparkPart[]
	/** A member's list instead of tags: its name, and the way to its page. */
	link: Door | null
	/** The kept tag ("mood:cozy"), if any. */
	kept: string | null
	/** The tag whose choices are open. */
	open: number | "add" | null
}

export const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="s-tag-lock">
			<path d="M3.9 5.4V3.9a2.1 2.1 0 0 1 4.2 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
			<rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.4" fill="currentColor" />
		</svg>
	)
}

export function TagsRow({
	value,
	live,
	hero,
	onTag,
}: {
	value: Row
	/** The row on show (the rows that roll past are drawn without their controls). */
	live: boolean
	hero: Options["hero"]
	onTag: (slot: number | "add", anchor: HTMLElement) => void
}) {
	const tab = live ? undefined : -1
	// A member's own list: its name is the headline, and the way to its page stands under it.
	if (value.link) {
		const tile = tileText(value.link, value.link.titles.length)
		return (
			<Link to={value.link.href} discover="none" className="s-tag s-tag-door" tabIndex={tab}>
				<span className="s-tag-name font-display">{value.link.label}</span>
				<span className="s-tag-foot">
					{tile.top} {tile.sub}
					<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
				</span>
			</Link>
		)
	}
	const names = value.parts.map((part) => part.name)
	const ghost = value.parts.length === 2
	const about = (part: SparkPart, slot: number, kept: boolean) => ({
		type: "button" as const,
		style: { "--s-tag-hue": part.hue ?? undefined } as CSSProperties,
		"aria-haspopup": "dialog" as const,
		"aria-expanded": live && value.open === slot,
		"aria-label": `${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`,
		tabIndex: tab,
		"data-s-slot": live ? slot : undefined,
		"data-s-tag": live ? keyOf(part) : undefined,
		...(kept ? { "data-kept": "" } : {}),
	})
	const add = {
		type: "button" as const,
		"aria-haspopup": "dialog" as const,
		"aria-expanded": live && value.open === "add",
		"aria-label": "Add a third tag",
		tabIndex: tab,
		"data-s-slot": live ? "add" : undefined,
	}

	if (hero === "sentence") {
		const size = phraseSize(names, ghost)
		return (
			<div className="s-phrase" data-size={size.phone} data-wide={size.wide}>
				{value.parts.map((part, slot) => {
					const kept = value.kept === keyOf(part)
					const last = slot === value.parts.length - 1
					return (
						// A word and what follows it (the "+", or the Add control) never part at a line's end.
						<span key={keyOf(part)} className="s-phrase-unit">
							<button
								{...about(part, slot, kept)}
								className="s-phrase-word"
								title={part.description ? `${KIND_NAME[part.kind]}: ${part.description}` : KIND_NAME[part.kind]}
								onClick={(event) => onTag(slot, event.currentTarget)}
							>
								{kept && <Lock />}
								<span className="s-phrase-name font-display">{part.name}</span>
								<ChevronDownIcon aria-hidden className="s-phrase-chev" />
							</button>
							{!last ? (
								<span aria-hidden className="s-phrase-plus">
									+
								</span>
							) : ghost ? (
								<button {...add} className="s-phrase-word s-phrase-add" onClick={(event) => onTag("add", event.currentTarget)}>
									<span className="s-tag-plus">
										<PlusIcon aria-hidden />
									</span>
								</button>
							) : null}
						</span>
					)
				})}
			</div>
		)
	}

	const size = tagsSize(names, ghost)
	return (
		<div className="s-tag-row" data-size={size.phone} data-wide={size.wide}>
			{value.parts.map((part, slot) => {
				const kept = value.kept === keyOf(part)
				return (
					<button
						key={keyOf(part)}
						{...about(part, slot, kept)}
						className="s-tag"
						title={part.description ?? undefined}
						onClick={(event) => onTag(slot, event.currentTarget)}
					>
						<span className="s-tag-name font-display">{part.name}</span>
						<span className="s-tag-foot">
							{kept && <Lock />}
							{KIND_NAME[part.kind]}
							<ChevronDownIcon aria-hidden className="s-tag-chev" />
						</span>
					</button>
				)
			})}
			{ghost && (
				<button {...add} className="s-tag s-tag-add" onClick={(event) => onTag("add", event.currentTarget)}>
					<span className="s-tag-name">
						<span className="s-tag-plus">
							<PlusIcon aria-hidden />
						</span>
					</span>
					<span className="s-tag-foot">Add</span>
				</button>
			)}
		</div>
	)
}
