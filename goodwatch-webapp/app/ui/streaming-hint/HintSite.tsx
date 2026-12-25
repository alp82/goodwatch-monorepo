import { ArrowTopRightOnSquareIcon } from "@heroicons/react/20/solid"
import { siteLabel } from "~/domain/streaming-hint"

/**
 * "hbomax.com ↗": where a streaming hint leads. The address says that it is the service's front page and not the
 * title's own. A row that is itself the link draws only the words (`within`).
 */
export function HintSite({
	site,
	within = false,
	className = "",
}: {
	site: string
	within?: boolean
	className?: string
}) {
	const look = `inline-flex min-w-0 items-center gap-1 text-[13px] font-semibold text-gray-300 underline decoration-white/25 underline-offset-4 transition-colors duration-150 group-hover:text-white hover:text-white ${className}`
	const words = (
		<>
			<span className="truncate">{siteLabel(site)}</span>
			<ArrowTopRightOnSquareIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
		</>
	)
	return within ? (
		<span className={look}>{words}</span>
	) : (
		<a href={site} target="_blank" rel="noopener noreferrer" className={look}>
			{words}
		</a>
	)
}
