// A shared badge's link preview, "the badge, big" (badge spec, Sharing a badge; owner Q50): the badge's mark at full
// colour on a glow of its deep tone, "New badge", its name, the step in the member's words, "@handle on GoodWatch" and
// the wordmark. Satori layout: every box is display flex, positions are explicit, colours are blended here (satori has
// no color-mix), and the icon is plain paths (ui/badges/icons.ts), as on the page.
import { badgeIcon } from "~/ui/badges/icons"
import { Brand, Frame } from "./parts"

const INK = "#0b0f19"
const FILL = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const

/** `pct`% of colour `a` over colour `b`. */
const mix = (a: string, pct: number, b: string) => {
	const rgb = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16))
	const [x, y] = [rgb(a), rgb(b)]
	const p = pct / 100
	return `rgb(${x.map((v, i) => Math.round(v * p + y[i] * (1 - p))).join(", ")})`
}

export type BadgeCardContent = {
	index: number
	name: string
	words: string | null
	handle: string
	hue: [string, string]
}

export function BadgeCard({ badge }: { badge: BadgeCardContent }) {
	const [light, deep] = badge.hue
	const size = 320
	const icon = Math.round(size * 0.46)
	const length = badge.name.length
	return (
		<Frame bg={INK}>
			<div
				style={{
					display: "flex",
					...FILL,
					backgroundImage: `radial-gradient(circle at 25% 50%, ${mix(deep, 70, INK)} 0%, ${mix(deep, 28, INK)} 40%, ${INK} 80%)`,
				}}
			/>
			<div
				style={{
					display: "flex",
					...FILL,
					alignItems: "center",
					paddingLeft: 90,
					paddingRight: 80,
					gap: 70,
				}}
			>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						flexShrink: 0,
						width: size,
						height: size,
						borderRadius: size,
						backgroundImage: `linear-gradient(160deg, ${light}, ${deep})`,
						border: `11px solid ${mix(light, 70, deep)}`,
						color: INK,
					}}
				>
					<svg width={icon} height={icon} viewBox="0 0 24 24" fill="currentColor">
						{badgeIcon(badge.index).map((p) =>
							p.evenodd ? (
								<path key={p.d.slice(0, 24)} fillRule="evenodd" clipRule="evenodd" d={p.d} />
							) : (
								<path key={p.d.slice(0, 24)} d={p.d} />
							),
						)}
					</svg>
				</div>
				<div style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1 }}>
					<div
						style={{
							display: "flex",
							fontSize: 26,
							fontWeight: 900,
							letterSpacing: 5,
							color: light,
							textTransform: "uppercase",
						}}
					>
						New badge
					</div>
					<div
						style={{
							display: "flex",
							fontFamily: "Anton",
							fontSize: length > 30 ? 68 : length > 14 ? 84 : 112,
							lineHeight: 1.02,
							letterSpacing: 1,
							color: "#fff",
							textTransform: "uppercase",
						}}
					>
						{badge.name}
					</div>
					{badge.words && (
						<div
							style={{
								display: "flex",
								fontSize: 42,
								fontWeight: 700,
								color: mix(light, 75, "#ffffff"),
							}}
						>
							{badge.words}
						</div>
					)}
					<div
						style={{
							display: "flex",
							marginTop: 24,
							fontSize: 30,
							fontWeight: 700,
							color: "#ffffffcc",
						}}
					>
						@{badge.handle} on GoodWatch
					</div>
				</div>
			</div>
			<div style={{ display: "flex", position: "absolute", right: 56, bottom: 44 }}>
				<Brand size={42} />
			</div>
		</Frame>
	)
}
