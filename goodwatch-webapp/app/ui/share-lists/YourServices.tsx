import { hintDay } from "~/domain/streaming-hint"
import type { RowService } from "~/server/row-services.server"
import { RowLogos } from "~/ui/list-row/RowScores"
import { HintLogo } from "~/ui/streaming-hint/HintMark"
import { PremiereTag } from "~/ui/streaming-hint/PremiereTag"

// Logos shown per title before the rest collapse into "+N".
const LOGOS_SHOWN = 3

/** Under a title of a share list: the viewer's own services that stream it, or the streaming hint for one of them. */
export function YourServices({ services }: { services: readonly RowService[] }) {
	const hint = services[0]?.hint
	const day = hint && hintDay(hint)
	return (
		<span className="flex min-w-0 items-center gap-1.5 text-xs text-gray-400">
			{hint ? (
				<>
					<HintLogo hint={hint} />
					{/* On a phone the day goes to a second line. */}
					<span className="min-w-0">
						On {hint.service.name} <PremiereTag size="S" className="align-middle" />{" "}
						{day && <span className="whitespace-nowrap">from {day}</span>}
					</span>
				</>
			) : (
				<>
					<RowLogos services={services} max={LOGOS_SHOWN} />
					<span className="truncate">
						{services.length === 1
							? services[0].name
							: services.length
								? null
								: "Not on your services"}
					</span>
				</>
			)}
		</span>
	)
}
