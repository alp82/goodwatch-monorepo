// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r1, "Taste row": the count to three loved, as
// three short strokes (a quiet progress line; round 8: no hearts outside the loved posters themselves).
import { LOVED_ENOUGH } from "./loved"

export function Pips({ count }: { count: number }) {
	return (
		<span className="r1-pips" aria-hidden data-r1-pips={Math.min(count, LOVED_ENOUGH)}>
			{Array.from({ length: LOVED_ENOUGH }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a stroke is its position
				<i key={i} {...(i < count ? { "data-on": "" } : {})} />
			))}
		</span>
	)
}
