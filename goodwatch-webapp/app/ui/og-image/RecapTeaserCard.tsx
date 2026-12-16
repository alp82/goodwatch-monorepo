// The /recap teaser Open Graph card (/og/u/<handle>/recap/<year>/teaser.jpg), in the StatsCard family (owner Q232):
// up to three real figures from the member's saved year stacked on ink in giant amber Anton type beside white words,
// followed by a locked "??? Your #1 title" teaser row, and a 330 px amber strip on the right with the GoodWatch
// wordmark, year, "RECAP", and @handle. Satori layout: flex only, axis-aligned, no text inside <svg>.
import { AMBER, Brand, Frame, HEIGHT, INK, WIDTH, col, row, runWidth } from "~/ui/og-image/parts"
import { ONE_LINE, clip } from "~/ui/og-image/ProfileCard"
import type { OgRecapTeaserContent, OgRecapTeaserLine } from "~/ui/og-image/recap-teaser-model"

export type { OgRecapTeaserContent, OgRecapTeaserLine }

const SIDE = 56
const STRIP = 330
const GAP = 24
const NUMBER_SIZE = 114
const LINE_WIDTH = WIDTH - STRIP - SIDE - 30
const WORDS = { max: 56, min: 34 }
const BASELINE_LIFT = 8
const STRIP_INNER = STRIP - 2 * 36

const anton = (text: string, size: number, color: string) => (
	<div
		style={{
			display: "flex",
			fontFamily: "Anton",
			fontSize: size,
			lineHeight: 0.95,
			letterSpacing: 1,
			color,
		}}
	>
		{text.toUpperCase()}
	</div>
)

function fitWords(line: OgRecapTeaserLine): { text: string; size: number } {
	const room = LINE_WIDTH - runWidth(line.n.toUpperCase(), NUMBER_SIZE) - GAP
	const fit = (text: string) => {
		for (let size = WORDS.max; size >= WORDS.min; size -= 2)
			if (runWidth(text.toUpperCase(), size) <= room) return size
		return null
	}
	const size = fit(line.words)
	if (size !== null || !line.short) return { text: line.words, size: size ?? WORDS.min }
	return { text: line.short, size: fit(line.short) ?? WORDS.min }
}

/** Padlock icon (Heroicons solid lock-closed). */
const Padlock = ({ size, color }: { size: number; color: string }) => (
	// biome-ignore lint/a11y/noSvgWithoutTitle: drawn into a card image; alt text comes from Discord/page meta
	<svg width={size} height={size} viewBox="0 0 24 24">
		<path
			fill={color}
			fillRule="evenodd"
			clipRule="evenodd"
			d="M12 1.5a5.25 5.25 0 0 0-5.25 5.25v3a3 3 0 0 0-3 3v6.75a3 3 0 0 0 3 3h10.5a3 3 0 0 0 3-3v-6.75a3 3 0 0 0-3-3v-3c0-2.9-2.35-5.25-5.25-5.25Zm3.75 8.25v-3a3.75 3.75 0 1 0-7.5 0v3h7.5Z"
		/>
	</svg>
)

export function RecapTeaserCard({ content }: { content: OgRecapTeaserContent }) {
	const yearText = String(content.year)
	const yearSize = Math.floor((STRIP_INNER / runWidth(yearText, 100)) * 100 * 1.03)
	const handleText = clip(`@${content.handle}`, 18)
	const storyLine =
		content.cardCount > 0
			? `Revealed in your ${content.cardCount}-card story`
			: "Revealed in your story"
	return (
		<Frame bg={INK}>
			<div
				style={col({
					position: "absolute",
					left: SIDE,
					top: 0,
					height: HEIGHT,
					width: LINE_WIDTH,
					justifyContent: "center",
					gap: 18,
				})}
			>
				{content.lines.slice(0, 3).map((line) => {
					const words = fitWords(line)
					return (
						<div
							key={line.words}
							style={row({
								alignItems: "flex-end",
								gap: GAP,
								overflow: "hidden",
							})}
						>
							{anton(line.n, NUMBER_SIZE, AMBER)}
							<div style={{ display: "flex", paddingBottom: BASELINE_LIFT }}>
								{anton(words.text, words.size, "#fff")}
							</div>
						</div>
					)
				})}

				<div
					style={row({
						alignItems: "center",
						gap: GAP,
						marginTop: 6,
					})}
				>
					<div
						style={row({
							alignItems: "center",
							gap: 14,
							backgroundColor: "#1c1608",
							border: `4px solid ${AMBER}`,
							borderRadius: 16,
							padding: "10px 22px",
						})}
					>
						<Padlock size={44} color={AMBER} />
						{anton("???", 74, AMBER)}
					</div>
					<div style={col({ gap: 4 })}>
						{anton("YOUR #1 TITLE", 54, "#fff")}
						<div
							style={{
								display: "flex",
								fontSize: 26,
								fontWeight: 700,
								color: AMBER,
							}}
						>
							{storyLine}
						</div>
					</div>
				</div>
			</div>

			<div
				style={col({
					position: "absolute",
					top: 0,
					right: 0,
					width: STRIP,
					height: HEIGHT,
					backgroundColor: AMBER,
					padding: "44px 36px",
					justifyContent: "space-between",
				})}
			>
				<Brand dark size={44} />
				<div style={col({ gap: 10 })}>
					{anton(yearText, yearSize, INK)}
					{anton("RECAP", 78, INK)}
					<div
						style={{
							...ONE_LINE,
							marginTop: 6,
							fontSize: 28,
							fontWeight: 900,
							color: INK,
						}}
					>
						{handleText}
					</div>
				</div>
			</div>
		</Frame>
	)
}
