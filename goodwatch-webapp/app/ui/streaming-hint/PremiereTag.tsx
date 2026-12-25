/** Marks a streaming hint among the offers (docs/streaming-hints.md). `S` fits a 100 px poster. */
export function PremiereTag({
	size = "M",
	className = "",
}: {
	size?: "S" | "M"
	className?: string
}) {
	return (
		<span
			className={`inline-flex shrink-0 items-center rounded-md border border-dashed border-white/45 bg-gray-950/85 font-bold whitespace-nowrap text-gray-200 ${
				size === "S" ? "h-[18px] px-1 text-[10px]" : "h-5 px-1.5 text-[11px]"
			} ${className}`}
		>
			Premiere
		</span>
	)
}
