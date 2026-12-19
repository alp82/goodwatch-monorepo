// The cards of the three Community pages (owner picks, 2026-12-19), drawn from the week's public data
// (server/og-image/community-content.server.ts):
// - /community: this week's ratings as score columns: posters rising out of big score chips, 10 down to 5, each with
//   its count ("101 tens"), under a "COMMUNITY / THIS WEEK" header.
// - /community/activity: the newest ratings as lines (face, score chip, title, small @handle) on ink, beside an amber
//   strip that names the page.
// - /community/find: the pitch on ink, and two members who gave the same scores this week: their faces and the count,
//   never their names (owner Q18), beside the same strip.
// A week too thin to draw (early on a Monday) gets the strip card with the page's pitch alone: an empty list in the
// content asks for it.
// Satori: flex only, every element with more than one child needs display:flex, no text inside <svg>.
import type { ReactNode } from "react"
import { COMMUNITY_CARD_COPY as COPY, type CommunityCardPage } from "~/ui/og-image/copy"
import { AMBER, Brand, Frame, HEIGHT, INK, WIDTH, col, row, runWidth } from "~/ui/og-image/parts"
import { vibe } from "~/ui/profile/format"

/** A member's picture: a data URI, or null for the initial on the member's colour. */
export interface OgCommunityFace {
	initial: string
	avatar: string | null
	colors: [from: string, to: string, ink: string]
}

/** One score's column: how many ratings got it this week, and the first posters members gave it. */
export interface OgScoreColumn {
	score: number
	count: number
	/** `key` is the member and the title: one rating each. */
	posters: { key: string; src: string | null }[]
}

/** One of the newest ratings on Activity. */
export interface OgRatingLine {
	face: OgCommunityFace
	handle: string
	score: number
	title: string
}

/** Two members' faces and on how many titles they gave the same score this week. No names (owner Q18). */
export interface OgSameScorePair {
	faces: [OgCommunityFace, OgCommunityFace]
	same: number
}

export type OgCommunityContent =
	| { kind: "community"; page: "overview"; columns: OgScoreColumn[] }
	| { kind: "community"; page: "activity"; lines: OgRatingLine[] }
	| { kind: "community"; page: "find"; pair: OgSameScorePair | null }

const SIDE = 56
const MUTED = "#a1a1aa"
/** Dark ink on the light score colours, white on the dark reds. */
const chipInk = (score: number) => (Math.round(score) <= 3 ? "#fff" : INK)

function Anton({
	children,
	size,
	color = INK,
}: {
	children: ReactNode
	size: number
	color?: string
}) {
	return (
		<div
			style={{
				display: "flex",
				fontFamily: "Anton",
				fontSize: size,
				lineHeight: 0.95,
				letterSpacing: 1,
				color,
				whiteSpace: "nowrap",
			}}
		>
			{children}
		</div>
	)
}

function Words({
	children,
	size,
	color = "#fff",
	weight = 700,
	width,
}: {
	children: ReactNode
	size: number
	color?: string
	weight?: 700 | 900
	width?: number
}) {
	return (
		<div
			style={{
				display: "flex",
				fontSize: size,
				fontWeight: weight,
				color,
				lineHeight: 1.15,
				whiteSpace: "nowrap",
				overflow: "hidden",
				...(width ? { maxWidth: width } : {}),
			}}
		>
			{children}
		</div>
	)
}

/** The largest Anton size, from `max` down, at which one line of capitals fits `width`. */
const oneLine = (text: string, width: number, max: number, min = 20) => {
	for (let size = max; size > min; size -= 2)
		if (runWidth(text.toUpperCase(), size) <= width) return size
	return min
}

const TITLE_MAX_LENGTH = 28
const clipTitle = (text: string) =>
	text.length <= TITLE_MAX_LENGTH ? text : `${text.slice(0, TITLE_MAX_LENGTH - 1).trimEnd()}…`

function Face({ face, size }: { face: OgCommunityFace; size: number }) {
	const [from, to, ink] = face.colors
	const border = `${Math.max(3, Math.round(size / 22))}px solid ${INK}`
	return face.avatar ? (
		<img
			alt=""
			src={face.avatar}
			width={size}
			height={size}
			style={{
				width: size,
				height: size,
				borderRadius: size,
				objectFit: "cover",
				objectPosition: "center top",
				border,
			}}
		/>
	) : (
		<div
			style={{
				display: "flex",
				width: size,
				height: size,
				borderRadius: size,
				alignItems: "center",
				justifyContent: "center",
				backgroundImage: `linear-gradient(135deg, ${from}, ${to})`,
				border,
				color: ink,
				fontFamily: "Anton",
				fontSize: Math.round(size * 0.5),
			}}
		>
			{face.initial}
		</div>
	)
}

/** A member's score as the Overview's chip: the number on its score colour. */
function Chip({
	score,
	width,
	height,
	size,
}: {
	score: number
	width: number
	height: number
	size: number
}) {
	return (
		<div
			style={{
				display: "flex",
				width,
				height,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: Math.round(height * 0.22),
				backgroundColor: vibe(score),
				border: "3px solid rgba(255,255,255,0.85)",
				fontFamily: "Anton",
				fontSize: size,
				lineHeight: 1,
				color: chipInk(score),
			}}
		>
			{String(score)}
		</div>
	)
}

function Poster({ src, width, height }: { src: string | null; width: number; height: number }) {
	return src ? (
		<img
			alt=""
			src={src}
			width={width}
			height={height}
			style={{ width, height, borderRadius: 10, objectFit: "cover", objectPosition: "center top" }}
		/>
	) : (
		<div style={{ display: "flex", width, height, borderRadius: 10, backgroundColor: "#27272a" }} />
	)
}

// ---------- /community: score columns ----------

const HEADER_H = 120
const COLUMN_GAP = 24
// The floor under the posters: the chip, the count under it, the card's bottom margin.
const FLOOR_BOTTOM = 32
const COUNT_H = 34
const CHIP_H = 74
const FLOOR_TOP = HEIGHT - FLOOR_BOTTOM - COUNT_H - 10 - CHIP_H - 18
/** Posters a column stacks; the top one runs under the header like the Overview's moving columns. */
const STACK = 3

function Header() {
	return (
		<div
			style={row({
				position: "absolute",
				left: 0,
				top: 0,
				width: WIDTH,
				height: HEADER_H,
				backgroundColor: AMBER,
				alignItems: "center",
				justifyContent: "space-between",
				padding: `0 ${SIDE}px`,
			})}
		>
			<div style={row({ alignItems: "center", gap: 16 })}>
				<Anton size={60}>{COPY.community.toUpperCase()}</Anton>
				<div
					style={{ display: "flex", fontFamily: "Anton", fontSize: 56, color: INK, opacity: 0.35 }}
				>
					/
				</div>
				<Anton size={60}>{COPY.header.toUpperCase()}</Anton>
			</div>
			<Brand dark />
		</div>
	)
}

function ScoreColumn({ column, width }: { column: OgScoreColumn; width: number }) {
	const posters = column.posters.slice(0, STACK)
	const stacked = posters.length > 1
	// A single poster keeps a gap under the header; a stack fills the room and runs under it.
	const areaH = stacked ? FLOOR_TOP - HEADER_H : FLOOR_TOP - HEADER_H - 30
	const posterW = stacked ? width : Math.min(width, Math.floor(areaH / 1.5))
	const posterH = Math.round(posterW * 1.5)
	return (
		<div style={col({ width, alignItems: "center" })}>
			<div
				style={col({
					width,
					height: areaH,
					overflow: "hidden",
					justifyContent: "flex-end",
					alignItems: "center",
					gap: 12,
				})}
			>
				{/* The first poster sits on the chip. */}
				{posters
					.map((p) => <Poster key={p.key} src={p.src} width={posterW} height={posterH} />)
					.reverse()}
			</div>
			<div style={col({ alignItems: "center", gap: 10, marginTop: 18 })}>
				<Chip score={column.score} width={Math.min(width, 112)} height={CHIP_H} size={54} />
				<div style={row({ height: COUNT_H, alignItems: "center" })}>
					<Words size={26} weight={900}>
						{COPY.countOf(column.score, column.count)}
					</Words>
				</div>
			</div>
		</div>
	)
}

function ScoreColumnsCard({ columns }: { columns: OgScoreColumn[] }) {
	const room = WIDTH - 2 * SIDE
	const width = Math.floor((room - COLUMN_GAP * (columns.length - 1)) / columns.length)
	return (
		<Frame bg={INK}>
			<div
				style={row({
					position: "absolute",
					left: SIDE,
					right: SIDE,
					top: HEADER_H,
					bottom: FLOOR_BOTTOM,
					gap: COLUMN_GAP,
					alignItems: "flex-end",
				})}
			>
				{columns.map((c) => (
					<ScoreColumn key={c.score} column={c} width={width} />
				))}
			</div>
			<Header />
		</Frame>
	)
}

// ---------- /community/activity and /community/find: the strip cards ----------

// Wide enough for the 56 px logo.
const STRIP = 390
const STRIP_PAD = 40
const STRIP_INNER = STRIP - 2 * STRIP_PAD
const LINE_W = WIDTH - STRIP - SIDE - 30

/** The amber strip on the right: the logo, then the page's word big, with "Community" over it on the sub-pages. */
function Strip({ page }: { page: CommunityCardPage }) {
	const word = COPY.strip[page]
	return (
		<div
			style={col({
				position: "absolute",
				top: 0,
				right: 0,
				width: STRIP,
				height: HEIGHT,
				backgroundColor: AMBER,
				padding: `44px ${STRIP_PAD}px`,
				justifyContent: "space-between",
			})}
		>
			<Brand dark />
			<div style={col({ gap: 14 })}>
				{page !== "overview" && (
					<Words size={30} color={INK} weight={900}>
						{COPY.community}
					</Words>
				)}
				<Anton size={Math.min(130, Math.floor(oneLine(word, STRIP_INNER, 130) * 1.02))}>
					{word.toUpperCase()}
				</Anton>
				<Words size={30} color={INK}>
					{COPY.stripLine[page]}
				</Words>
			</div>
		</div>
	)
}

function StripCard({ page, children }: { page: CommunityCardPage; children: ReactNode }) {
	return (
		<Frame bg={INK}>
			<div
				style={col({
					position: "absolute",
					left: SIDE,
					top: 0,
					height: HEIGHT,
					width: LINE_W,
					justifyContent: "center",
					gap: 44,
				})}
			>
				{children}
			</div>
			<Strip page={page} />
		</Frame>
	)
}

const PITCH = { max: 118, min: 48, height: 300 }

/** The page's pitch in white Anton, one line per line as written, at the largest size at which the widest fits. */
function Pitch({ lines }: { lines: readonly string[] }) {
	let size = PITCH.max
	while (
		size > PITCH.min &&
		(lines.some((l) => runWidth(l.toUpperCase(), size) > LINE_W) ||
			lines.length * size * 0.95 > PITCH.height)
	)
		size -= 2
	return (
		<div style={col({ maxWidth: LINE_W })}>
			{lines.map((line) => (
				<Anton key={line} size={size} color="#fff">
					{line.toUpperCase()}
				</Anton>
			))}
		</div>
	)
}

const FACE = 72
const LINE_GAP = 20
const TITLE_W = LINE_W - 2 * FACE - 2 * LINE_GAP

function RatingLine({ line }: { line: OgRatingLine }) {
	const title = clipTitle(line.title)
	return (
		<div style={row({ alignItems: "center", gap: LINE_GAP })}>
			<Face face={line.face} size={FACE} />
			<Chip score={line.score} width={FACE} height={FACE} size={50} />
			<div style={col({ gap: 4, width: TITLE_W })}>
				<Anton size={Math.min(46, oneLine(title, TITLE_W, 46))} color="#fff">
					{title.toUpperCase()}
				</Anton>
				<Words size={24} color={MUTED} width={TITLE_W}>
					{`@${line.handle}`}
				</Words>
			</div>
		</div>
	)
}

const PAIR_FACE = 84
const PAIR_GAP = 22
const PAIR_LINE_W = LINE_W - 2 * PAIR_FACE - 10 - PAIR_GAP
// Gabarito Black runs about this wide per character, in em (measured on the rendered card).
const PAIR_EM = 0.46

function SamePair({ pair }: { pair: OgSameScorePair }) {
	const text = COPY.sameScore(pair.same)
	const size = Math.min(34, Math.floor(PAIR_LINE_W / (text.length * PAIR_EM)))
	return (
		<div style={row({ alignItems: "center", gap: PAIR_GAP })}>
			<div style={row({ gap: 10 })}>
				<Face face={pair.faces[0]} size={PAIR_FACE} />
				<Face face={pair.faces[1]} size={PAIR_FACE} />
			</div>
			{/* One line, smaller for a long count; past the estimate it wraps rather than leaving the card. */}
			<div
				style={{
					display: "flex",
					width: PAIR_LINE_W,
					fontSize: size,
					fontWeight: 900,
					lineHeight: 1.15,
					color: AMBER,
				}}
			>
				{text}
			</div>
		</div>
	)
}

export function CommunityCard({ content }: { content: OgCommunityContent }) {
	if (content.page === "overview" && content.columns.length)
		return <ScoreColumnsCard columns={content.columns} />
	if (content.page === "activity" && content.lines.length)
		return (
			<StripCard page="activity">
				<div style={col({ gap: 22 })}>
					{content.lines.map((line) => (
						<RatingLine key={line.handle} line={line} />
					))}
				</div>
			</StripCard>
		)
	const pair = content.page === "find" ? content.pair : null
	return (
		<StripCard page={content.page}>
			<Pitch lines={COPY.pitch[content.page]} />
			{pair && <SamePair pair={pair} />}
		</StripCard>
	)
}
