import { type StreamingHint, hintDay } from "~/domain/streaming-hint"

/** "On HBO Max from December 25" (`hintWords`), the service's name a step stronger than the rest. In
 * a narrow place the day goes to a second line whole. */
export function HintWords({ hint, className = "" }: { hint: StreamingHint; className?: string }) {
	const day = hintDay(hint)
	return (
		<span className={className}>
			On <span className="font-semibold text-white">{hint.service.name}</span>
			{day && (
				<>
					{" "}
					<span className="whitespace-nowrap">from {day}</span>
				</>
			)}
		</span>
	)
}
