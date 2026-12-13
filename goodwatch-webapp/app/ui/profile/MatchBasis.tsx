import { motion, useReducedMotion } from "framer-motion"
import { MATCH_BASIS_STEPS, basisLabel, basisStep } from "~/domain/profile-taste"
import { matchColor } from "./match"

export function MatchBasis({
	shared,
	percent,
	compact = false,
	barsOnly = false,
}: {
	shared: number
	percent: number
	compact?: boolean
	barsOnly?: boolean
}) {
	const still = useReducedMotion()
	const step = basisStep(shared)
	return (
		<span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium tabular-nums text-gray-300">
			<span className="sr-only">{basisLabel(shared)}</span>
			<span
				aria-hidden
				className="inline-flex h-3 items-end gap-[2px]"
				style={{ color: matchColor(percent) }}
			>
				{MATCH_BASIS_STEPS.map((n, i) => (
					<span
						key={n}
						className="w-[3px] overflow-hidden rounded-sm bg-white/20"
						style={{ height: 6 + i * 2 }}
					>
						<motion.span
							className="block h-full origin-bottom bg-current"
							initial={still ? false : { scaleY: 0 }}
							animate={{ scaleY: i < step ? 1 : 0 }}
							transition={{ duration: still ? 0 : 0.22, delay: still ? 0 : i * 0.04 }}
						/>
					</span>
				))}
			</span>
			{!barsOnly && (
				<span aria-hidden>
					{shared} {compact ? "" : shared === 1 ? "title " : "titles "}in common
				</span>
			)}
		</span>
	)
}
