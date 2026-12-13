import { markText } from "~/domain/inbox"

/** The Inbox number: the New episodes mark's shape in its own rose, so the two numbers never read as one. */
export function InboxMark({ n, className = "" }: { n: number; className?: string }) {
	if (n <= 0) return null
	return (
		<span
			data-inbox-mark
			className={`flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-400 px-1.5 text-[11.5px] leading-none font-black text-black tabular-nums ring-2 ring-gray-950 ${className}`}
		>
			<span aria-hidden>{markText(n)}</span>
			<span className="sr-only">{n} new in your Inbox</span>
		</span>
	)
}
