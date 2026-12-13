// The Talk section's body on a title page. The guest preview comes from the title route's loader data (cached and
// public, so the page stays cacheable); everything a member sees is fetched after paint.
import { useMatches } from "@remix-run/react"
import type { TalkPreview } from "~/server/talk/stream.server"
import { TalkStream, type TalkExtras } from "./TalkStream"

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
			extras={extras}
		/>
	)
}
