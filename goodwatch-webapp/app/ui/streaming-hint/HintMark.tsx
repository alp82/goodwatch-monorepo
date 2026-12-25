import { type StreamingHint, hintDay } from "~/domain/streaming-hint"
import { TmdbImage } from "~/ui/TmdbImage"
import { PremiereTag } from "./PremiereTag"

export function HintLogo({
	hint,
	className = "size-5 rounded",
}: {
	hint: StreamingHint
	className?: string
}) {
	const { logo, name } = hint.service
	return (
		<TmdbImage
			kind="logo"
			path={logo}
			width={24}
			ratio={1}
			alt={name}
			title={name}
			className={`shrink-0 shadow ring-1 shadow-black/50 ring-black/40 ${className}`}
		/>
	)
}

/**
 * A streaming hint in the place of the services' logos, on a poster and in a row: the logo and the tag. Until the
 * premiere the day stands beside the logo, and a poster under 11rem has no room for the tag then.
 */
export function HintMark({
	hint,
	onCard = false,
	className = "",
}: {
	hint: StreamingHint
	/** Follows the poster card's width, as `ServiceLogos` does. */
	onCard?: boolean
	className?: string
}) {
	const day = hintDay(hint)
	return (
		<span
			data-hint={hint.service.id}
			className={`items-center gap-1.5 ${onCard ? "hidden min-w-0 @min-[6rem]/card:flex" : "flex"} ${className}`}
		>
			<HintLogo hint={hint} />
			{day && (
				<span className="rounded bg-gray-950/90 px-1 text-[10px] leading-4 font-bold whitespace-nowrap text-gray-200">
					from {day.replace(/^(...)\S*/, "$1")}
				</span>
			)}
			<PremiereTag
				size="S"
				className={day && onCard ? "hidden! @min-[11rem]/card:inline-flex!" : ""}
			/>
		</span>
	)
}
