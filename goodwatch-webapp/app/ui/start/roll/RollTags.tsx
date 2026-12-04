// The roll's tags as its headline: large words in their own colors, side by side, each over its kind ("MOOD"), with
// the Add control as a third when there are two. Every tag is the button that opens what it can become (TagMenu).
// A member's list tab shows the list's name there instead, as the link to its page.
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import type { CSSProperties } from "react"
import type { RollTag } from "~/domain/start-roll/roll"
import { KIND_NAME, tagKey, tagsSize } from "./roll-model"

/** A member's list as the headline: its name, and the way to its page. */
export type ListHeadline = { label: string; href: string; more: string }

/** The headline's row as the reel shows it. */
export type TagsRow = {
	tags: readonly RollTag[]
	list: ListHeadline | null
	/** The kept tag (`tagKey`), if any. */
	kept: string | null
	/** The tag whose menu is open. */
	open: number | "add" | null
}

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="roll-tag-lock">
			<path
				d="M3.9 5.4V3.9a2.1 2.1 0 0 1 4.2 0v1.5"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
			/>
			<rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.4" fill="currentColor" />
		</svg>
	)
}

export function RollTags({
	value,
	live,
	onTag,
	onNear,
}: {
	value: TagsRow
	/** The row on show (the rows that roll past are drawn without their controls). */
	live: boolean
	onTag: (slot: number | "add", anchor: HTMLElement) => void
	/** A pointer or the keyboard's focus has come to a tag: its menu's code may be wanted soon. */
	onNear: () => void
}) {
	const tab = live ? undefined : -1
	if (value.list)
		return (
			<Link to={value.list.href} discover="none" className="roll-tag roll-tag-list" tabIndex={tab}>
				<span className="roll-tag-name font-display">{value.list.label}</span>
				<span className="roll-tag-foot">
					{value.list.more}
					<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
				</span>
			</Link>
		)
	const withAdd = value.tags.length === 2
	const size = tagsSize(
		value.tags.map((tag) => tag.name),
		withAdd,
	)
	return (
		<div className="roll-tag-row" data-size={size.phone} data-wide={size.wide}>
			{value.tags.map((tag, slot) => {
				const kept = value.kept === tagKey(tag)
				return (
					<button
						key={tagKey(tag)}
						type="button"
						className="roll-tag"
						style={{ "--roll-tag-hue": tag.hue ?? undefined } as CSSProperties}
						aria-haspopup="dialog"
						aria-expanded={live && value.open === slot}
						aria-label={`${tag.name}, ${KIND_NAME[tag.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
						title={tag.description ?? undefined}
						tabIndex={tab}
						data-start-tag={live ? tagKey(tag) : undefined}
						{...(kept ? { "data-kept": "" } : {})}
						onPointerEnter={onNear}
						onFocus={onNear}
						onClick={(event) => onTag(slot, event.currentTarget)}
					>
						<span className="roll-tag-name font-display">{tag.name}</span>
						<span className="roll-tag-foot">
							{kept && <Lock />}
							{KIND_NAME[tag.kind]}
							<ChevronDownIcon aria-hidden className="roll-tag-chev" />
						</span>
					</button>
				)
			})}
			{withAdd && (
				<button
					type="button"
					className="roll-tag roll-tag-add"
					aria-haspopup="dialog"
					aria-expanded={live && value.open === "add"}
					aria-label="Add a third tag"
					tabIndex={tab}
					onPointerEnter={onNear}
					onFocus={onNear}
					onClick={(event) => onTag("add", event.currentTarget)}
				>
					<span className="roll-tag-name">
						<span className="roll-tag-plus">
							<PlusIcon aria-hidden />
						</span>
					</span>
					<span className="roll-tag-foot">Add</span>
				</button>
			)}
		</div>
	)
}
