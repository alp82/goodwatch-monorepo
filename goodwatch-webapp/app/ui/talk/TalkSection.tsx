// The Talk section's body on a title page. The guest preview comes from the title route's loader data (cached and
// public, so the page stays cacheable); everything a member sees is fetched after paint.
import { useMatches } from "@remix-run/react"
import type { TalkPreview } from "~/server/talk/stream.server"
import { useUser } from "~/utils/auth"
import { CardMenu } from "./CardMenu"
import { Composer, OPEN_COMMENT_EVENT, OPEN_REVIEW_EVENT } from "./Composer"
import { ImportPrompt } from "./ImportPrompt"
import { ReactionBar, ReplySlot, openReply } from "./Reactions"
import { ReviewNudge } from "./ReviewNudge"
import { TalkStream, type TalkExtras } from "./TalkStream"

/** What members can do in a title's Talk: the import prompt and the composer on top, each card's menu. */
export const TITLE_EXTRAS: TalkExtras = {
	top: (ctx) => (
		<>
			<ImportPrompt ctx={ctx} />
			<Composer ctx={ctx} allowReview={ctx.scope === "title"} />
		</>
	),
	menu: (card, ctx) => <CardMenu card={card} ctx={ctx} />,
	footer: (card) => <ReactionBar card={card} onReply={() => openReply(card.target)} />,
	under: (card, ctx) => <ReplySlot card={card} ctx={ctx} />,
}

export function useTalkPreview(): TalkPreview | null {
	const matches = useMatches()
	for (const match of matches) {
		const data = match.data as { talkPreview?: TalkPreview | null } | undefined
		if (data && "talkPreview" in data) return data.talkPreview ?? null
	}
	return null
}

export function talkPeek(preview: TalkPreview | null) {
	const n = preview?.total ?? 0
	return n ? `${n} ${n === 1 ? "review or comment" : "reviews and comments"}` : null
}

const EMPTY_BUTTON =
	"h-9 cursor-pointer rounded-full bg-white/[0.06] px-4 font-semibold text-gray-100 ring-1 ring-white/10 hover:bg-white/10"

export function TalkSection({
	media,
	extras,
}: {
	media: { mediaType: "movie" | "show"; details: { tmdb_id: number; title: string } }
	extras?: TalkExtras
}) {
	const preview = useTalkPreview()
	const { user } = useUser()
	const title = media.details.title
	return (
		<>
			{user?.id && <ReviewNudge mediaType={media.mediaType} tmdbId={media.details.tmdb_id} />}
			<TalkStream
				place={{ mediaType: media.mediaType, tmdbId: media.details.tmdb_id }}
				titleName={title}
				preview={preview}
				coverReason={`Covered until you've seen ${title}`}
				extras={extras ?? TITLE_EXTRAS}
				empty={{
					title: `Nobody has talked about ${title} yet.`,
					body: user?.id ? (
						<>
							<button
								type="button"
								onClick={() => window.dispatchEvent(new Event(OPEN_COMMENT_EVENT))}
								className={EMPTY_BUTTON}
							>
								Leave the first comment
							</button>
							<button
								type="button"
								onClick={() => window.dispatchEvent(new Event(OPEN_REVIEW_EVENT))}
								className={EMPTY_BUTTON}
							>
								Score it and say why
							</button>
						</>
					) : null,
				}}
			/>
		</>
	)
}
