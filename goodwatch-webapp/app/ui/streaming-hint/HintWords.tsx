import { type StreamingHint, hintDay } from "~/domain/streaming-hint"

/** "On HBO Max from December 25" (`hintWords`), the service's name a step stronger than the rest. */
export function HintWords({ hint, className = "" }: { hint: StreamingHint; className?: string }) {
	const day = hintDay(hint)
	return (
		<span className={className}>
			On <span className="font-semibold text-white">{hint.service.name}</span>
			{day && ` from ${day}`}
		</span>
	)
}
