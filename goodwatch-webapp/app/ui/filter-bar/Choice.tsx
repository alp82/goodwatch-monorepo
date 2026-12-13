import type { ReactNode } from "react"
import { Link } from "@remix-run/react"
import { FOCUS, QUICK_T } from "~/ui/browse/motion"

/** Two or three plain options side by side; the picked one is lit. */
export function Choice({
	options,
}: {
	options: ({ label: string; icon?: ReactNode; count?: number; on: boolean } & (
		| { to: string }
		| { select: () => void }
	))[]
}) {
	const counted = options.length === 3 && options.some((o) => o.count != null)
	return (
		<div
			className={`grid grid-flow-col gap-1 rounded-xl bg-black/25 p-1 ring-1 ring-white/[0.07] ${counted ? "@container/counts auto-cols-auto" : "auto-cols-fr"}`}
		>
			{options.map((o) => {
				const label = o.icon ? (
					<span className="inline-flex items-center gap-1">
						{o.icon}
						{o.label}
					</span>
				) : (
					o.label
				)
				const className = `group/choice flex min-h-9 items-center justify-center gap-1 rounded-lg px-1 py-1 text-[13px] @max-[18rem]/counts:px-0 @max-[18rem]/counts:text-xs font-bold whitespace-nowrap ${QUICK_T} ${FOCUS} ${
					o.on
						? "bg-white text-gray-950 shadow"
						: "text-gray-400 hover:bg-white/[0.06] hover:text-white"
				}`
				return "select" in o ? (
					<button
						key={o.label}
						type="button"
						aria-pressed={o.on}
						onClick={o.on ? undefined : o.select}
						className={`cursor-pointer ${className}`}
					>
						{label}
						{o.count != null && (
							<span className="text-[11px] leading-4 tabular-nums opacity-75">
								{o.count.toLocaleString("en")}
							</span>
						)}
					</button>
				) : (
					<Link
						key={o.label}
						to={o.to}
						replace
						preventScrollReset
						prefetch="intent"
						aria-current={o.on ? "true" : undefined}
						className={className}
					>
						{label}
					</Link>
				)
			})}
		</div>
	)
}
