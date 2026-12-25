// A streaming hint on the TV (docs/streaming-hints.md): the tag at the size of the TV's words, and the line of where a
// title streams.
import { type StreamingHint, siteLabel } from "~/domain/streaming-hint"
import { PremiereTag } from "~/ui/streaming-hint/PremiereTag"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { Img } from "./kit"
import { type TvOffer, hintFrom } from "./title-extras"

/** `phone`: in a row of the phone's TV, which is half as wide. */
export const TvPremiereTag = ({ phone = false }: { phone?: boolean }) => (
	<PremiereTag className={phone ? "h-6! px-1.5! text-[13px]!" : "h-7! px-2! text-[15px]!"} />
)

/** "HBO Max from December 25", with its logo and the tag. */
export function HintLine({ hint, size }: { hint: StreamingHint; size: number }) {
	const { logo, name } = hint.service
	const from = hintFrom(hint)
	return (
		<span className="flex min-w-0 items-center gap-2.5">
			{logo && (
				<Img
					src={tmdbImageUrl(logo, "w92")}
					className="shrink-0 rounded-md"
					width={size}
					height={size}
				/>
			)}
			<span className="truncate font-semibold">{from ? `${name} ${from}` : name}</span>
			<TvPremiereTag />
		</span>
	)
}

/** The end of an offer's row: how the service has it, or for a hint the address it opens or the premiere's day. */
export function OfferEnd({ offer, kind }: { offer: TvOffer; kind: string }) {
	const { hint, url } = offer
	if (!hint) return <>{kind}</>
	return <>{url ? `${siteLabel(url)} \u2197` : (hintFrom(hint) ?? kind)}</>
}
