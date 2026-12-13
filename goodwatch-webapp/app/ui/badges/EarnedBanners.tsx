// The banners for badge steps just reached (badge spec, The earned moment; owner picks Q48, Q49): bars at the top,
// one under another, floating under the header outside the page's flow, in each badge's own duotone colours with its
// step effect at 1x. Every action is in the bar: Share (the badge page's link, whose preview is the badge big), See
// badge and close. No timer and no expanding card. Bars arrive one after the other; motion is transform and opacity
// only, and nothing moves under reduced motion.
import { Link } from "@remix-run/react"
import { INK } from "~/domain/badge-colours"
import { stepLabel } from "~/domain/badge-moment"
import { type CSSProperties, useState } from "react"
import { BadgeMark, hues } from "./BadgeMark"
import { type Banner, closeBanner } from "./moment-store"
import { StepEffect } from "./StepEffect"

const STYLES = `
@keyframes earned-in { from { opacity: 0; transform: translate3d(0,-18px,0) scale(.97); } to { opacity: 1; transform: none; } }
.earned-in { animation: earned-in .45s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--earned-delay, 0ms); }
@media (prefers-reduced-motion: reduce) { .earned-in { animation: none; } }
`

function Bar({ banner }: { banner: Banner }) {
	const { card, words, sharePath, seePath } = banner
	const [light, deep] = hues(card)
	const [copied, setCopied] = useState(false)
	const share = async () => {
		if (!sharePath) return
		try {
			await navigator.clipboard.writeText(new URL(sharePath, window.location.origin).href)
			setCopied(true)
		} catch {
			window.open(sharePath, "_blank", "noopener")
		}
	}
	return (
		<div
			className="relative isolate rounded-2xl p-3 pr-11 text-left font-display"
			style={{
				background: `linear-gradient(150deg, ${deep}d9 0%, ${deep}66 55%, ${INK}f2 100%), ${INK}`,
				boxShadow: `inset 0 0 0 1px ${light}73, 0 24px 60px -18px ${deep}b3, 0 12px 30px -12px rgba(0,0,0,.7)`,
			}}
		>
			<div className="flex items-center gap-3">
				<StepEffect rarity={banner.rarity} hue={[light, deep]} fresh size="banner">
					<BadgeMark item={card} size={48} />
				</StepEffect>
				<div className="relative z-[3] min-w-0 flex-1">
					<p
						className="text-[11px] font-black uppercase tracking-[0.14em]"
						style={{ color: light }}
					>
						New badge step · {banner.rarity}
					</p>
					<p className="line-clamp-2 text-base font-extrabold leading-snug text-white">
						{stepLabel(card.name, words)}
					</p>
				</div>
			</div>
			<div className="relative z-[3] mt-2.5 flex flex-wrap items-center gap-2 pl-[60px]">
				{sharePath && (
					<button
						type="button"
						onClick={share}
						className="flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-transform active:scale-95"
						style={{ background: light, color: INK }}
					>
						<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden className="size-4">
							<path d="M13 4.5a2.5 2.5 0 1 1 .702 1.737L6.97 9.604a2.518 2.518 0 0 1 0 .792l6.733 3.367a2.5 2.5 0 1 1-.671 1.341l-6.733-3.367a2.5 2.5 0 1 1 0-3.475l6.733-3.366A2.52 2.52 0 0 1 13 4.5Z" />
						</svg>
						<span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
					</button>
				)}
				<Link
					to={seePath}
					className="flex h-9 items-center rounded-full px-4 text-sm font-bold text-white ring-1 ring-white/25 hover:bg-white/10"
				>
					See badge
				</Link>
			</div>
			<button
				type="button"
				onClick={() => closeBanner(banner.key)}
				aria-label={`Close ${card.name}`}
				className="absolute right-2 top-2 z-[3] grid size-8 place-items-center rounded-full text-xl text-white/75 hover:bg-white/10 hover:text-white"
			>
				×
			</button>
		</div>
	)
}

export default function EarnedBanners({ banners }: { banners: Banner[] }) {
	return (
		<output
			aria-live="polite"
			className="pointer-events-none fixed inset-x-3 top-[72px] z-[70] mx-auto flex max-w-md flex-col gap-2"
		>
			<style>{STYLES}</style>
			{banners.map((banner, i) => (
				<div
					key={banner.key}
					className="earned-in pointer-events-auto relative"
					// Earlier bars sit above later ones, so a tall effect (the Epic beam) rises behind the bar above it.
					style={{ "--earned-delay": `${i * 120}ms`, zIndex: banners.length - i } as CSSProperties}
				>
					<Bar banner={banner} />
				</div>
			))}
		</output>
	)
}
