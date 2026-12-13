// Comments on a share list (Talk spec, section 10; the owner's "under the list" pick): Talk's cards, composer,
// replies, reactions and menu under the five titles. Whoever may see the list sees its comments; a spoiler-flagged
// comment stays covered for everyone until tapped. The maker's Who can comment decides who can add one.
import { useState } from "react"
import type { TalkPreview } from "~/server/talk/stream.server"
import { SectionHeading } from "~/ui/heading"
import { Segmented } from "~/ui/selection/Segmented"
import { useUser } from "~/utils/auth"
import { CardMenu } from "./CardMenu"
import { Composer } from "./Composer"
import { ReactionBar, ReplySlot, openReply } from "./Reactions"
import { type TalkExtras, TalkStream } from "./TalkStream"
import { sendTalk } from "./talk-api"

const LIST_EXTRAS: TalkExtras = {
	top: (ctx) =>
		ctx.stream?.canPost ? (
			<Composer ctx={ctx} allowReview={false} />
		) : ctx.stream?.listAudience === "following" ? (
			<p className="text-sm text-gray-400">Only people the maker follows can comment here.</p>
		) : null,
	menu: (card, ctx) => <CardMenu card={card} ctx={ctx} />,
	footer: (card) => <ReactionBar card={card} onReply={() => openReply(card.target)} />,
	under: (card, ctx) => <ReplySlot card={card} ctx={ctx} />,
}

export function ListComments({
	listId,
	title,
	isOwner,
	preview,
}: {
	listId: string
	title: string
	isOwner: boolean
	preview: TalkPreview | null
}) {
	const { user } = useUser()
	// Guests see the part only when there are comments.
	if (!user?.id && !preview?.total) return null
	return (
		<section aria-labelledby="list-comments" className="flex flex-col gap-4">
			<SectionHeading id="list-comments">Comments</SectionHeading>
			<TalkStream
				place={{ listId }}
				scope="list"
				titleName={title}
				preview={preview}
				coverReason="Covered because it gives something away"
				extras={LIST_EXTRAS}
				empty={
					user?.id
						? {
								title: "No comments yet.",
								body: isOwner ? "Comments from people who open your list show here." : null,
							}
						: null
				}
			/>
		</section>
	)
}

const COMMENT_CHOICES = [
	{ value: "everyone", label: "Everyone" },
	{ value: "following", label: "People I follow" },
	{ value: "off", label: "Off" },
] as const

/** The list maker's Who can comment, in the list editor (section 10). Off hides comments; they come back on. */
export function WhoCanComment({
	listId,
	initial,
}: {
	listId: string
	initial: "everyone" | "following" | "off"
}) {
	const [value, setValue] = useState(initial)
	const [saved, setSaved] = useState<string | null>(null)
	return (
		<div className="flex flex-col gap-2 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
			<p className="text-sm font-semibold text-white">Who can comment</p>
			<Segmented
				label="Who can comment"
				size="sm"
				className="w-fit self-start"
				value={value}
				options={COMMENT_CHOICES.map((c) => ({ key: c.value, label: c.label }))}
				onChange={async (next) => {
					const before = value
					setValue(next)
					setSaved(null)
					const answer = await sendTalk({ action: "list-comments", listId, value: next })
					if (!answer.ok) {
						setValue(before)
						setSaved("That didn't save. Try again.")
					} else setSaved("Saved.")
				}}
			/>
			<p className="text-xs text-gray-400">
				{value === "off"
					? "Comments are hidden, not deleted; they come back when you turn them on."
					: value === "following"
						? "Only people you follow can comment. Others' comments are hidden, not deleted."
						: "Anyone who can see the list can comment."}
				{saved && <span className="ml-2 text-gray-300">{saved}</span>}
			</p>
		</div>
	)
}
