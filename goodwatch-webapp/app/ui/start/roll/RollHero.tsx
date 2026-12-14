// The stage's top: a member's tabs, then the title card: a small eyebrow, the roll's tags as the headline (a reel of
// fixed height, so nothing under it moves when the roll changes), the dice, and for a guest the intro's button on the
// sofa. Stacked (a phone), a strip of room follows that shows the sofa; on a wide screen the card stands over the
// window and the sofa shows in the band under it.
import { UserGroupIcon } from "@heroicons/react/24/solid"
import { Link } from "@remix-run/react"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { type ReactNode, type RefObject, useMemo } from "react"
import type { Roll } from "~/domain/start-roll/roll"
import { Kicker } from "~/ui/eyebrow"
import { Dice } from "./Dice"
import { IntroButton } from "./IntroButton"
import { type ListHeadline, RollTags, type TagsRow } from "./RollTags"
import { TagReel } from "./TagReel"

const NO_TAGS: Roll["tags"] = []

export function RollHero({
	tabs,
	kicker,
	roll,
	list,
	id,
	label,
	others,
	turn,
	keptKey,
	openSlot,
	tagsBox,
	onTag,
	onTagsNear,
	dice,
	intro,
}: {
	/** A member's tabs, on the strip over the card. */
	tabs?: ReactNode
	/** The small words over the headline: "How about", "From your taste", "Yours". */
	kicker: string
	roll: Roll | null
	/** A member's list on show instead of the roll: its name is the headline. */
	list: ListHeadline | null
	/** What the headline shows: a change rolls the reel. */
	id: string
	/** The headline for a screen reader. */
	label: string | undefined
	/** The other rolls of the deal: two of their tags flick past while the reel turns. */
	others: readonly Roll[]
	turn: number
	keptKey: string | null
	openSlot: number | "add" | null
	tagsBox: RefObject<HTMLDivElement>
	onTag: (slot: number | "add", anchor: HTMLElement) => void
	/** A pointer or the keyboard's focus has come to the tags: their menu's code may be wanted soon. */
	onTagsNear: () => void
	dice: {
		face: number
		busy: boolean
		note: string | null
		label: string
		disabled?: boolean
		onRoll: () => void
	}
	/** A guest's page: "How it works" on the sofa. */
	intro: boolean
}) {
	// The tags that flick past while the reel turns: two others of the deal, other ones with every turn.
	const onList = list !== null
	const past = useMemo<TagsRow[]>(() => {
		if (onList || others.length < 2) return []
		const from = turn % others.length
		return [others[from], others[(from + 5) % others.length]].map((other) => ({
			tags: other.tags,
			list: null,
			kept: null,
			open: null,
		}))
	}, [turn, onList, others])
	// The row's value is stable between rolls.
	const tags = list ? NO_TAGS : (roll?.tags ?? NO_TAGS)
	const row: TagsRow = useMemo(
		() => ({ tags, list, kept: keptKey, open: openSlot }),
		[tags, list, keptKey, openSlot],
	)
	return (
		<div className="roll-top">
			<div className="roll-wrap roll-strip">
				<div className="roll-strip-mid" data-start-obstacle="">
					{tabs}
				</div>
			</div>
			<div className="roll-card">
				<div className="roll-eyebrow" data-start-obstacle="">
					<Kicker className="roll-kicker">{kicker}</Kicker>
				</div>
				<div className="roll-ctrl" data-start-obstacle="">
					<div
						ref={tagsBox}
						className="roll-tags-box"
						// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a labelled group of buttons that is the page's headline; a fieldset is a form's block
						role="group"
						aria-label={label}
						data-start-tags=""
					>
						<TagReel
							className="roll-tags"
							id={id}
							value={row}
							past={past}
							row={(value, live) => (
								<RollTags value={value} live={live} onTag={onTag} onNear={onTagsNear} />
							)}
						/>
					</div>
					<div className="roll-go">
						<div className="roll-go-in" {...(dice.note ? { "data-start-tight": "" } : {})}>
							<Dice
								face={dice.face}
								turn={turn}
								busy={dice.busy}
								note={dice.note}
								label={dice.label}
								disabled={dice.disabled}
								onRoll={dice.onRoll}
							/>
						</div>
					</div>
					{intro ? <IntroButton /> : null}
				</div>
				<div aria-hidden className="roll-gap" />
			</div>
			<div aria-hidden className="roll-band" />
			<Link
				to="/yepwatch"
				data-start-obstacle=""
				onClick={() => captureProductEvent("yepwatch guide clicked")}
				className="pointer-events-auto mx-auto mb-1 flex min-h-10 w-fit shrink-0 items-center gap-2 rounded-full bg-gray-950/85 px-3 py-2 text-sm leading-5 sm:px-4 font-bold ring-1 ring-white/20 hover:ring-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
			>
				<UserGroupIcon className="size-5 text-amber-400" />
				Watching together? <span className="text-amber-300">Try YepWatch →</span>
			</Link>
		</div>
	)
}
