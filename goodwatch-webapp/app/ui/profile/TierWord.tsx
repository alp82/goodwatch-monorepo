import { matchTier } from "~/domain/profile-taste"
import { matchColor } from "./match"

export function TierWord({ percent, className }: { percent: number; className?: string }) {
	return (
		<span className={className} style={{ color: matchColor(percent) }}>
			{matchTier(percent)}
		</span>
	)
}
