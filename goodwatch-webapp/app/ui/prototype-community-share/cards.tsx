// PROTOTYPE - throwaway. The share images for the growth prototype, drawn in the DOM at their export size and scaled
// to fit, in the Open Graph profile card family (app/ui/og-image/ProfileCard.tsx): an amber band with the avatar and
// @handle, an ink body, Anton for big words, Gabarito for the rest, the wordmark. Flex-only markup with inline sizes,
// so a winner can move to satori with little change.
import { CheckIcon, ClockIcon, MapIcon, StarIcon } from "@heroicons/react/24/solid"
import { type CSSProperties, type ReactNode, useRef, useState } from "react"
import { useIsomorphicLayoutEffect } from "~/ui/share-card/ScaledCard"
import type { MatchTier } from "~/domain/profile-taste"
import { GoodWatchWordmark } from "~/ui/brand/GoodWatchWordmark"
import { matchColor } from "~/ui/profile/match"
import { ZONES } from "~/ui/profile/taste/twins/kit"
import { type Achievement, type Member, RECAP, type Reveal, type Title, plural, tmdb } from "./data"

const AMBER = "#fbbf24"
const INK = "#0a0a0a"
const MUTED = "#a1a1aa"
const ANTON = "Anton, Impact, sans-serif"
const GABARITO = `"Gabarito Brand","Gabarito","Gabarito Fallback",sans-serif`

const AVATAR: Record<string, [string, string, string]> = {
	amber: ["#fbbf24", "#b45309", "#451a03"],
	rose: ["#fb7185", "#be123c", "#4c0519"],
	violet: ["#a78bfa", "#6d28d9", "#2e1065"],
	sky: ["#38bdf8", "#0369a1", "#082f49"],
	emerald: ["#34d399", "#047857", "#022c22"],
	slate: ["#e2e8f0", "#64748b", "#0f172a"],
}

// ---------- Scaling ----------

/** A card at its native pixel size, scaled to the width it is given (and at most `maxHeight` tall). */
export function Scaled({
	w,
	h,
	maxHeight = 10000,
	className = "",
	children,
}: {
	w: number
	h: number
	maxHeight?: number
	className?: string
	children: ReactNode
}) {
	const ref = useRef<HTMLDivElement>(null)
	const [box, setBox] = useState(0)
	useIsomorphicLayoutEffect(() => {
		const el = ref.current
		if (!el) return
		const o = new ResizeObserver(([e]) => setBox(e.contentRect.width))
		o.observe(el)
		return () => o.disconnect()
	}, [])
	const scale = box ? Math.min(box / w, maxHeight / h) : 0
	return (
		<div ref={ref} className="flex w-full min-w-0 justify-center">
			<div
				className={`relative shrink-0 overflow-hidden ${className}`}
				style={{ width: w * scale, height: h * scale, visibility: scale ? "visible" : "hidden" }}
			>
				<div
					className="absolute top-0 left-0 origin-top-left"
					style={{ width: w, height: h, transform: `scale(${scale})` }}
				>
					{children}
				</div>
			</div>
		</div>
	)
}

// ---------- Pieces ----------

const flex = (s: CSSProperties = {}): CSSProperties => ({ display: "flex", ...s })
const col = (s: CSSProperties = {}): CSSProperties => ({
	display: "flex",
	flexDirection: "column",
	...s,
})

export function CardAvatar({ member, size }: { member: Member; size: number }) {
	const [from, to, ink] = AVATAR[member.avatar.color] ?? AVATAR.amber
	return (
		<div
			style={flex({
				width: size,
				height: size,
				flexShrink: 0,
				borderRadius: size,
				alignItems: "center",
				justifyContent: "center",
				backgroundImage: `linear-gradient(135deg, ${from}, ${to})`,
				border: `${Math.max(3, Math.round(size / 22))}px solid ${INK}`,
				color: ink,
				fontFamily: ANTON,
				fontSize: size * 0.5,
				lineHeight: 1,
			})}
		>
			{member.handle.charAt(0).toUpperCase()}
		</div>
	)
}

function CardPoster({ title, w, style }: { title: Title; w: number; style?: CSSProperties }) {
	return (
		<img
			alt=""
			src={tmdb(title.poster, w > 200 ? "w500" : "w342")}
			width={w}
			height={w * 1.5}
			style={{
				width: w,
				height: w * 1.5,
				objectFit: "cover",
				borderRadius: Math.round(w * 0.06),
				flexShrink: 0,
				boxShadow: "0 18px 40px rgba(0,0,0,.55)",
				...style,
			}}
		/>
	)
}

function Band({ members, right }: { members: Member[]; right?: ReactNode }) {
	const handle = members.map((m) => `@${m.handle}`).join(" & ")
	return (
		<div
			style={flex({
				height: 128,
				backgroundColor: AMBER,
				alignItems: "center",
				justifyContent: "space-between",
				padding: "0 44px",
				flexShrink: 0,
			})}
		>
			<div style={flex({ alignItems: "center", gap: 18 })}>
				<div style={flex({})}>
					{members.map((m, i) => (
						<div key={m.handle} style={flex({ marginLeft: i ? -26 : 0 })}>
							<CardAvatar member={m} size={86} />
						</div>
					))}
				</div>
				<div
					style={{
						fontFamily: ANTON,
						fontSize: members.length > 1 ? 54 : 64,
						color: INK,
						lineHeight: 1.1,
					}}
				>
					{handle}
				</div>
			</div>
			{right ?? <GoodWatchWordmark fontSize={50} plate />}
		</div>
	)
}

/** A thin match ring with round ends; children sit in its middle. */
function MatchRing({
	p,
	size,
	stroke,
	color,
	children,
}: {
	p: number
	size: number
	stroke: number
	color: string
	children?: ReactNode
}) {
	const r = 50 - stroke / 2 - 1
	const c = 2 * Math.PI * r
	return (
		<div
			style={flex({
				position: "relative",
				width: size,
				height: size,
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
			})}
		>
			<svg
				viewBox="0 0 100 100"
				width={size}
				height={size}
				style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}
				aria-hidden
			>
				<circle
					cx="50"
					cy="50"
					r={r}
					fill="none"
					stroke="rgba(255,255,255,.12)"
					strokeWidth={stroke}
				/>
				{p > 0 && (
					<circle
						cx="50"
						cy="50"
						r={r}
						fill="none"
						stroke={color}
						strokeWidth={stroke}
						strokeLinecap="round"
						strokeDasharray={`${((c * p) / 100).toFixed(2)} ${c.toFixed(2)}`}
					/>
				)}
			</svg>
			<div style={col({ position: "relative", alignItems: "center", justifyContent: "center" })}>
				{children}
			</div>
		</div>
	)
}

const TIERS: MatchTier[] = [
	"Different worlds",
	"Some overlap",
	"Common ground",
	"Like-minded",
	"Taste twins",
]
const tierColor = (i: number) => matchColor((ZONES[i][0] + ZONES[i][1]) / 2)

// ---------- 1. The card a member sends (link preview) ----------

export const ASK_W = 1200
export const ASK_H = 630

/** "How close is your taste to mine?": the link preview of a member's open compare link. */
export function AskCard({
	sender,
	loves,
	look,
}: {
	sender: Member
	loves: Title[]
	look: "question" | "ring"
}) {
	return (
		<div
			style={col({
				width: ASK_W,
				height: ASK_H,
				backgroundColor: INK,
				color: "#fff",
				fontFamily: GABARITO,
				overflow: "hidden",
			})}
		>
			<Band members={[sender]} />
			{look === "question" ? (
				<div
					style={flex({
						flex: 1,
						padding: "0 56px",
						alignItems: "center",
						justifyContent: "space-between",
					})}
				>
					<div style={col({ width: 600, gap: 26 })}>
						<div
							style={{
								fontFamily: ANTON,
								fontSize: 84,
								lineHeight: 0.98,
								textTransform: "uppercase",
							}}
						>
							How close is your taste to mine?
						</div>
						<div style={{ fontSize: 32, lineHeight: 1.25, color: MUTED }}>
							Score 5 of my favorites and see our match.
						</div>
					</div>
					<div style={flex({ position: "relative", width: 420, height: 380 })}>
						{loves.slice(0, 3).map((t, i) => (
							<div
								key={t.key}
								style={flex({ position: "absolute", left: i * 118, top: [40, 0, 40][i] })}
							>
								<CardPoster title={t} w={200} style={{ border: `5px solid ${INK}` }} />
							</div>
						))}
					</div>
				</div>
			) : (
				<div style={col({ flex: 1, alignItems: "center", justifyContent: "center", gap: 30 })}>
					<div style={flex({ alignItems: "center", gap: 28 })}>
						<CardAvatar member={sender} size={150} />
						<MatchRing p={0} size={190} stroke={9} color={AMBER}>
							<div style={{ fontFamily: ANTON, fontSize: 92, lineHeight: 1, color: AMBER }}>?</div>
						</MatchRing>
						<div
							style={flex({
								width: 150,
								height: 150,
								borderRadius: 150,
								border: "5px dashed rgba(255,255,255,.45)",
								alignItems: "center",
								justifyContent: "center",
								fontFamily: ANTON,
								fontSize: 44,
								color: "rgba(255,255,255,.8)",
							})}
						>
							YOU
						</div>
					</div>
					<div style={flex({ gap: 22, fontSize: 30, fontWeight: 800 })}>
						{TIERS.map((t, i) => (
							<div key={t} style={flex({ color: tierColor(i) })}>
								{t}
								{i < TIERS.length - 1 && (
									<span style={{ color: "#3f3f46", marginLeft: 22 }}>·</span>
								)}
							</div>
						))}
					</div>
				</div>
			)}
		</div>
	)
}

// ---------- 2. The result card both can share ----------

/** "@rosa & @jules: Taste twins, 92%", with the titles both love. Kind at every tier. */
export function PairCard({ a, b, reveal }: { a: Member; b: Member; reveal: Reveal }) {
	const color = matchColor(reveal.percent)
	return (
		<div
			style={col({
				width: ASK_W,
				height: ASK_H,
				backgroundColor: INK,
				color: "#fff",
				fontFamily: GABARITO,
				overflow: "hidden",
			})}
		>
			<Band members={[a, b]} />
			<div style={flex({ flex: 1, padding: "0 56px", alignItems: "center", gap: 48 })}>
				<MatchRing p={reveal.percent} size={250} stroke={8} color={color}>
					<div
						style={flex({
							fontFamily: ANTON,
							fontSize: 104,
							lineHeight: 1,
							color,
							alignItems: "flex-start",
						})}
					>
						{reveal.percent}
						<span style={{ fontSize: 46, marginTop: 8 }}>%</span>
					</div>
				</MatchRing>
				<div style={col({ flex: 1, gap: 14 })}>
					<div
						style={{
							fontFamily: ANTON,
							fontSize: 96,
							lineHeight: 1,
							color,
							textTransform: "uppercase",
						}}
					>
						{reveal.tier}
					</div>
					<div style={{ fontSize: 34, lineHeight: 1.2, color: "#e4e4e7" }}>{reveal.line}</div>
					<div style={flex({ gap: 14, marginTop: 14, alignItems: "center" })}>
						<div
							style={{
								fontSize: 22,
								fontWeight: 800,
								letterSpacing: 3,
								color: MUTED,
								width: 110,
								lineHeight: 1.1,
							}}
						>
							BOTH LOVE
						</div>
						{reveal.both.slice(0, 4).map((t) => (
							<CardPoster key={t.key} title={t} w={84} />
						))}
					</div>
				</div>
			</div>
		</div>
	)
}

// ---------- 3. Yearly recap ----------

export const STORY_W = 1080
export const STORY_H = 1920

function StoryFrame({ me, children, step }: { me: Member; children: ReactNode; step?: string }) {
	return (
		<div
			style={col({
				position: "relative",
				width: STORY_W,
				height: STORY_H,
				backgroundColor: INK,
				color: "#fff",
				fontFamily: GABARITO,
				overflow: "hidden",
			})}
		>
			<div
				style={flex({
					height: 180,
					backgroundColor: AMBER,
					alignItems: "center",
					justifyContent: "space-between",
					padding: "0 64px",
					flexShrink: 0,
				})}
			>
				<div style={flex({ alignItems: "center", gap: 22 })}>
					<CardAvatar member={me} size={110} />
					<div style={col({})}>
						<div style={{ fontFamily: ANTON, fontSize: 76, color: INK, lineHeight: 1.05 }}>
							@{me.handle}
						</div>
						<div
							style={{ fontSize: 30, fontWeight: 800, color: INK, opacity: 0.7, letterSpacing: 4 }}
						>
							MY {RECAP.year}
							{step ? ` · ${step}` : ""}
						</div>
					</div>
				</div>
				<GoodWatchWordmark fontSize={54} plate />
			</div>
			<div style={col({ flex: 1, padding: "72px 72px 80px" })}>{children}</div>
		</div>
	)
}

const Kick = ({ children, color = AMBER }: { children: ReactNode; color?: string }) => (
	<div
		style={{ fontSize: 34, fontWeight: 800, letterSpacing: 6, color, textTransform: "uppercase" }}
	>
		{children}
	</div>
)
const Big = ({
	children,
	size = 150,
	color = "#fff",
}: {
	children: ReactNode
	size?: number
	color?: string
}) => (
	<div
		style={{
			fontFamily: ANTON,
			fontSize: size,
			lineHeight: 0.98,
			color,
			textTransform: "uppercase",
		}}
	>
		{children}
	</div>
)
const Body = ({ children }: { children: ReactNode }) => (
	<div style={{ fontSize: 42, lineHeight: 1.3, color: "#d4d4d8" }}>{children}</div>
)

export interface Twin {
	member: Member
	percent: number
}

/** The whole year on one story card. */
export function RecapStory({ me, twin }: { me: Member; twin: Twin | null }) {
	const r = RECAP
	return (
		<StoryFrame me={me}>
			<Kick>A year in movies and shows</Kick>
			<div style={flex({ alignItems: "flex-end", gap: 28, marginTop: 20 })}>
				<Big size={260} color={AMBER}>
					{r.rated}
				</Big>
				<div style={col({ marginBottom: 30 })}>
					<div style={{ fontFamily: ANTON, fontSize: 72, lineHeight: 1 }}>TITLES</div>
					<div style={{ fontFamily: ANTON, fontSize: 72, lineHeight: 1 }}>SCORED</div>
				</div>
			</div>
			<Body>
				{r.movies} movies, {r.shows} shows, {r.finished} shows finished
			</Body>
			<div
				style={{
					height: 4,
					width: 160,
					backgroundColor: AMBER,
					borderRadius: 4,
					margin: "64px 0 52px",
				}}
			/>
			<Kick color={MUTED}>My top 5</Kick>
			<div style={flex({ gap: 20, marginTop: 28 })}>
				{r.topFive.map((t, i) => (
					<div key={t.key} style={col({ gap: 12, width: 172 })}>
						<CardPoster title={t} w={172} />
						<div style={{ fontFamily: ANTON, fontSize: 44, color: i === 0 ? AMBER : "#fff" }}>
							{i + 1}
						</div>
					</div>
				))}
			</div>
			<div style={col({ marginTop: 52, gap: 10 })}>
				<Kick color={MUTED}>My taste</Kick>
				<div style={{ fontFamily: ANTON, fontSize: 88, lineHeight: 1.02 }}>
					{r.identity.toUpperCase()}
				</div>
			</div>
			<div style={flex({ flex: 1 })} />
			{twin ? (
				<div
					style={flex({
						alignItems: "center",
						gap: 28,
						padding: 32,
						borderRadius: 28,
						backgroundColor: "rgba(255,255,255,.06)",
					})}
				>
					<CardAvatar member={twin.member} size={120} />
					<div style={col({ flex: 1 })}>
						<div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 4, color: MUTED }}>
							MY TASTE TWIN THIS YEAR
						</div>
						<div style={{ fontFamily: ANTON, fontSize: 70, lineHeight: 1.1 }}>
							@{twin.member.handle}
						</div>
					</div>
					<div style={{ fontFamily: ANTON, fontSize: 90, color: matchColor(twin.percent) }}>
						{twin.percent}%
					</div>
				</div>
			) : (
				<div
					style={col({
						padding: 32,
						borderRadius: 28,
						backgroundColor: "rgba(255,255,255,.06)",
						gap: 6,
					})}
				>
					<div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 4, color: MUTED }}>
						ARE YOU MY TASTE TWIN?
					</div>
					<div style={{ fontFamily: ANTON, fontSize: 60, lineHeight: 1.1 }}>
						goodwatch.app/u/{me.handle}/match
					</div>
				</div>
			)}
		</StoryFrame>
	)
}

export const RECAP_SLIDES = ["The number", "My 10", "My top 5", "My taste", "My people"] as const

/** One slide of the five-slide recap; every slide is its own story image. */
export function RecapSlide({ me, twin, i }: { me: Member; twin: Twin | null; i: number }) {
	const r = RECAP
	const step = `${i + 1} / ${RECAP_SLIDES.length}`
	if (i === 0)
		return (
			<StoryFrame me={me} step={step}>
				<div style={flex({ flex: 1 })} />
				<Kick>This year I scored</Kick>
				<Big size={420} color={AMBER}>
					{r.rated}
				</Big>
				<Big size={130}>movies and shows</Big>
				<div style={{ height: 40 }} />
				<Body>
					{r.movies} movies and {r.shows} shows. {r.finished} shows watched to the last episode. My
					busiest month was {r.month}, with {r.monthCount} scores.
				</Body>
				<div style={flex({ flex: 1.4 })} />
			</StoryFrame>
		)
	if (i === 1)
		return (
			<StoryFrame me={me} step={step}>
				<Kick>My 10 of the year</Kick>
				<div style={flex({ justifyContent: "center", marginTop: 56 })}>
					<CardPoster title={r.best} w={620} />
				</div>
				<div style={{ height: 56 }} />
				<Big size={120}>{r.best.title}</Big>
				<Body>
					{r.best.year} · I gave it 10. Everyone gives it {(r.best.gw / 10).toFixed(1)}.
				</Body>
			</StoryFrame>
		)
	if (i === 2)
		return (
			<StoryFrame me={me} step={step}>
				<Kick>My top 5 of {r.year}</Kick>
				<div style={col({ gap: 30, marginTop: 52 })}>
					{r.topFive.map((t, n) => (
						<div key={t.key} style={flex({ alignItems: "center", gap: 36 })}>
							<div
								style={{
									fontFamily: ANTON,
									fontSize: 130,
									width: 90,
									color: n === 0 ? AMBER : "#fff",
									lineHeight: 1,
								}}
							>
								{n + 1}
							</div>
							<CardPoster title={t} w={180} />
							<div style={col({ flex: 1, gap: 6 })}>
								<div style={{ fontSize: 50, fontWeight: 800, lineHeight: 1.1 }}>{t.title}</div>
								<div style={{ fontSize: 34, color: MUTED }}>
									{t.year} · {t.mediaType === "movie" ? "Movie" : "Show"}
								</div>
							</div>
						</div>
					))}
				</div>
			</StoryFrame>
		)
	if (i === 3)
		return (
			<StoryFrame me={me} step={step}>
				<div style={flex({ flex: 1 })} />
				<Kick>My taste in four words</Kick>
				<div style={{ height: 24 }} />
				<Big size={170}>{r.identity}</Big>
				<div style={{ height: 80 }} />
				<Kick color={MUTED}>Where I disagree with everyone</Kick>
				<div style={flex({ alignItems: "center", gap: 36, marginTop: 28 })}>
					<CardPoster title={r.against.title} w={200} />
					<Body>
						I gave {r.against.title.title} a {r.against.yours}. Everyone gives it{" "}
						{(r.against.everyone / 10).toFixed(1)}.
					</Body>
				</div>
				<div style={{ height: 60 }} />
				<Body>New this year: I started scoring {r.newGenre.toLowerCase()}.</Body>
				<div style={flex({ flex: 1 })} />
			</StoryFrame>
		)
	return (
		<StoryFrame me={me} step={step}>
			<div style={flex({ flex: 1 })} />
			{twin ? (
				<div style={col({ gap: 24 })}>
					<Kick>My Taste twin this year</Kick>
					<div style={flex({ alignItems: "center", gap: 40, marginTop: 20 })}>
						<CardAvatar member={me} size={220} />
						<MatchRing p={twin.percent} size={260} stroke={8} color={matchColor(twin.percent)}>
							<div style={{ fontFamily: ANTON, fontSize: 100, color: matchColor(twin.percent) }}>
								{twin.percent}%
							</div>
						</MatchRing>
						<CardAvatar member={twin.member} size={220} />
					</div>
					<Big size={150}>@{twin.member.handle}</Big>
					<Body>We both gave 10s to Wildwood and Slow Horses.</Body>
				</div>
			) : (
				<div style={col({ gap: 24 })}>
					<Kick>Who shares my taste?</Kick>
					<Big size={170}>Are you my Taste twin?</Big>
					<Body>Score 5 of my favorites and see how close we are.</Body>
				</div>
			)}
			<div style={flex({ flex: 1 })} />
			<div
				style={flex({
					padding: "28px 36px",
					borderRadius: 24,
					backgroundColor: AMBER,
					color: INK,
					fontFamily: ANTON,
					fontSize: 56,
					justifyContent: "center",
				})}
			>
				goodwatch.app/u/{me.handle}/match
			</div>
		</StoryFrame>
	)
}

// ---------- 4. Achievements ----------

const ICONS = {
	compass: MapIcon,
	hundred: StarIcon,
	check: CheckIcon,
	decades: ClockIcon,
}

/** A badge's mark, as the achievements prototype draws an earned badge: the amber disc inside the amber ring. */
export function Medal({ a, size }: { a: Achievement; size: number }) {
	const Icon = ICONS[a.icon]
	const stroke = size / 14
	const disc = size - stroke * 4
	return (
		<MatchRing p={100} size={size} stroke={(stroke / size) * 100} color={AMBER}>
			<div
				style={flex({
					width: disc,
					height: disc,
					borderRadius: disc,
					alignItems: "center",
					justifyContent: "center",
					backgroundImage: "linear-gradient(180deg, #fbbf24, #d97706)",
					color: "#030712",
					boxShadow: "0 10px 24px rgba(120,53,15,.35)",
				})}
			>
				<Icon style={{ width: disc * 0.5, height: disc * 0.5 }} />
			</div>
		</MatchRing>
	)
}

export const SQUARE = 1080

function rarityLine(holders: number) {
	if (holders === 0) return "First member to earn it"
	if (holders === 1) return "One other member has it"
	return `${plural(holders, "other member")} have it`
}

/** Square: for Instagram and phone shares. */
export function AchievementSquare({
	me,
	a,
	holders,
}: {
	me: Member
	a: Achievement
	holders: number
}) {
	return (
		<div
			style={col({
				width: SQUARE,
				height: SQUARE,
				backgroundColor: INK,
				color: "#fff",
				fontFamily: GABARITO,
				overflow: "hidden",
			})}
		>
			<Band members={[me]} />
			<div style={col({ flex: 1, padding: "56px 64px 56px", alignItems: "center" })}>
				<Medal a={a} size={250} />
				<div
					style={{
						fontFamily: ANTON,
						fontSize: 104,
						lineHeight: 1,
						marginTop: 36,
						textTransform: "uppercase",
						textAlign: "center",
					}}
				>
					{a.name}
				</div>
				<div style={{ fontSize: 38, color: "#d4d4d8", marginTop: 18, textAlign: "center" }}>
					{a.line}
				</div>
				<div style={flex({ gap: 16, marginTop: 44 })}>
					{a.titles.map((t) => (
						<CardPoster key={t.key} title={t} w={128} />
					))}
				</div>
				<div style={flex({ flex: 1 })} />
				<div style={flex({ fontSize: 28, fontWeight: 700, color: MUTED, gap: 18 })}>
					<span>{a.earned}</span>
					<span style={{ color: "#3f3f46" }}>·</span>
					<span>{rarityLine(holders)}</span>
				</div>
			</div>
		</div>
	)
}

/** Wide: the link preview of the achievement's page (WhatsApp, Discord, X). */
export function AchievementWide({
	me,
	a,
	holders,
}: {
	me: Member
	a: Achievement
	holders: number
}) {
	return (
		<div
			style={col({
				width: ASK_W,
				height: ASK_H,
				backgroundColor: INK,
				color: "#fff",
				fontFamily: GABARITO,
				overflow: "hidden",
			})}
		>
			<Band members={[me]} />
			<div style={flex({ flex: 1, padding: "0 56px", alignItems: "center", gap: 48 })}>
				<Medal a={a} size={260} />
				<div style={col({ flex: 1, gap: 14 })}>
					<div
						style={{ fontFamily: ANTON, fontSize: 88, lineHeight: 1, textTransform: "uppercase" }}
					>
						{a.name}
					</div>
					<div style={{ fontSize: 34, color: "#d4d4d8", lineHeight: 1.2 }}>{a.line}</div>
					<div style={flex({ gap: 12, marginTop: 14 })}>
						{a.titles.slice(0, 5).map((t) => (
							<CardPoster key={t.key} title={t} w={78} />
						))}
					</div>
					<div style={{ fontSize: 24, fontWeight: 700, color: MUTED, marginTop: 6 }}>
						{rarityLine(holders)}
					</div>
				</div>
			</div>
		</div>
	)
}

// ---------- 5. Invite ----------

/** A plain invite's link preview: who invites you, and what GoodWatch does, with their top 3. */
export function InviteCard({ me, loves }: { me: Member; loves: Title[] }) {
	return (
		<div
			style={col({
				width: ASK_W,
				height: ASK_H,
				backgroundColor: INK,
				color: "#fff",
				fontFamily: GABARITO,
				overflow: "hidden",
			})}
		>
			<Band members={[me]} />
			<div
				style={flex({
					flex: 1,
					padding: "0 56px",
					alignItems: "center",
					justifyContent: "space-between",
				})}
			>
				<div style={col({ width: 620, gap: 24 })}>
					<div
						style={{ fontFamily: ANTON, fontSize: 80, lineHeight: 1, textTransform: "uppercase" }}
					>
						Come find what to watch with me
					</div>
					<div style={{ fontSize: 32, lineHeight: 1.25, color: MUTED }}>
						Score what you've seen. GoodWatch learns your taste and finds the next one on your
						services.
					</div>
				</div>
				<div style={col({ alignItems: "center", gap: 14 })}>
					<div style={flex({ gap: 14 })}>
						{loves.slice(0, 3).map((t) => (
							<CardPoster key={t.key} title={t} w={128} />
						))}
					</div>
					<div style={{ fontSize: 24, fontWeight: 800, letterSpacing: 3, color: MUTED }}>
						MY 10S THIS YEAR
					</div>
				</div>
			</div>
		</div>
	)
}
