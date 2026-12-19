// The Talk section's body on a title page. The guest preview comes from the title route's loader data (cached and
// public, so the page stays cacheable); everything a member sees is fetched after paint.
import { useMatches } from "@remix-run/react"
import type { TalkPreview } from "~/server/talk/stream.server"
import { Composer } from "./Composer"
import { ImportPrompt } from "./ImportPrompt"
import { ReactionBar, ReplySlot, openReply } from "./Reactions"
import { TalkStream, type TalkExtras } from "./TalkStream"
import { WriteReview } from "./WriteReview"

/**
 * What members can do in a title's Talk: the import prompt and Write a review on top (an episode's comment field),
 * each card's menu.
 */
export const TITLE_EXTRAS: TalkExtras = {
	top: (ctx) => (
		<>
			<ImportPrompt ctx={ctx} />
			{"listId" in ctx.place || ctx.place.episode ? (
				<Composer ctx={ctx} />
			) : (
				<WriteReview ctx={ctx} mediaType={ctx.place.mediaType} tmdbId={ctx.place.tmdbId} />
			)}
		</>
	),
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
	return n ? `${n} ${n === 1 ? "post" : "posts"}` : null
}

export function TalkSection({
	media,
	extras,
}: {
	media: { mediaType: "movie" | "show"; details: { tmdb_id: number; title: string } }
	extras?: TalkExtras
}) {
	const preview = useTalkPreview()
	const title = media.details.title
	return (
		<TalkStream
			place={{ mediaType: media.mediaType, tmdbId: media.details.tmdb_id }}
			titleName={title}
			preview={preview}
			coverReason={`Covered until you've seen ${title}`}
			extras={extras ?? TITLE_EXTRAS}
		/>
	)
}
