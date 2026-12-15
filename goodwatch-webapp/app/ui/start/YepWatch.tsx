import { ArrowRightIcon, UserGroupIcon } from "@heroicons/react/20/solid"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { assetUrl } from "~/utils/asset-url"

const link = {
	href: "https://yepwatch.com/",
	target: "_blank",
	rel: "noopener noreferrer",
	"aria-label": "Try YepWatch (opens in a new tab)",
	onClick: () =>
		captureProductEvent("yepwatch link clicked", { action: "browser", place: "start" }),
}

export function YepWatchPill() {
	return (
		<a
			{...link}
			data-start-obstacle=""
			className="pointer-events-auto mx-auto mb-1 flex min-h-10 w-fit shrink-0 items-center gap-2 rounded-full bg-gray-950/85 px-3 py-2 text-sm leading-5 font-bold ring-1 ring-white/20 hover:ring-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-4"
		>
			<UserGroupIcon className="size-5 text-amber-400" />
			Watching together? <span className="text-amber-300">Try YepWatch →</span>
		</a>
	)
}

export function YepWatchCard() {
	return (
		<a
			{...link}
			className="group flex min-w-0 flex-col gap-3 rounded-2xl bg-linear-to-br from-indigo-400/15 via-purple-400/10 to-amber-300/5 p-5 text-white ring-1 ring-white/10 hover:ring-amber-300/60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 lg:p-6"
		>
			<div className="flex items-center gap-3">
				<img
					src={assetUrl("/images/yepwatch/icon.webp")}
					alt=""
					width={40}
					height={40}
					loading="lazy"
					className="size-10 rounded-xl"
				/>
				<strong className="text-xl">Watching together?</strong>
			</div>
			<p className="text-sm leading-5 text-gray-300">
				Invite your friends, vote privately and see which movies and shows you all like.
			</p>
			<span
				className={primaryButtonClass(
					"outline",
					"mt-1 flex w-fit items-center gap-2 px-4 py-2 text-sm group-hover:bg-amber-300/10",
				)}
			>
				Try YepWatch <ArrowRightIcon className="size-4" />
			</span>
		</a>
	)
}
