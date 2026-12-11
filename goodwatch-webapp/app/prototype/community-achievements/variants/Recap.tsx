// PROTOTYPE - throwaway. Variant "Year recap, story cards" (round 2: "more like Spotify Wrapped"). Full-screen story
// cards on a phone, a tall story stage on a computer. Each card plays on its own: a progress bar fills, then the next
// card comes; tap the right side for next, the left side for back, hold to pause. Bold type on the share cards' own
// color themes, real posters, numbers that count, everything moving with transform and opacity only.
import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon } from "@heroicons/react/20/solid"
import {
	type CSSProperties,
	type PointerEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react"
import { useSearchParams } from "@remix-run/react"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { PosterImg } from "~/ui/profile/parts"
import { THEMES, type ThemeKey } from "~/ui/share-card/model"
import { CardFonts } from "~/ui/share-card/ScaledCard"
import { BADGES, type People, RECAP, YOU, cardTitle, followed, t } from "../data"
import { BadgeMark, Card, Face } from "../kit"

const STYLES = `
.wr-in { opacity: 0; animation: wr-in .75s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms); }
@keyframes wr-in { from { opacity: 0; transform: translate3d(0, 28px, 0) scale(.96); } to { opacity: 1; transform: none; } }
.wr-pop { opacity: 0; animation: wr-pop .9s cubic-bezier(.34,1.56,.64,1) both; animation-delay: var(--d, 0ms); }
@keyframes wr-pop { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: none; } }
.wr-slide { opacity: 0; animation: wr-slide .9s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms); }
@keyframes wr-slide { from { opacity: 0; transform: translate3d(60px, 0, 0) rotate(var(--r, 0deg)); } to { opacity: 1; transform: rotate(var(--r, 0deg)); } }
.wr-bar { transform: scaleY(0); transform-origin: bottom; animation: wr-bar .9s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms); }
@keyframes wr-bar { to { transform: scaleY(1); } }
.wr-card { animation: wr-card .45s ease-out both; }
@keyframes wr-card { from { opacity: 0; transform: scale(1.04); } to { opacity: 1; transform: none; } }
.wr-fill { transform: scaleX(0); transform-origin: left; animation: wr-fill var(--dur) linear forwards; }
@keyframes wr-fill { to { transform: scaleX(1); } }
.wr-drift { animation: wr-drift 14s ease-in-out infinite alternate; }
@keyframes wr-drift { from { transform: translate3d(-6%, -4%, 0) scale(1); } to { transform: translate3d(6%, 4%, 0) scale(1.15); } }
@media (prefers-reduced-motion: reduce) {
	.wr-in, .wr-pop, .wr-slide, .wr-card { animation: none; opacity: 1; }
	.wr-bar { animation: none; transform: none; }
	.wr-drift { animation: none; }
}
`

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const DURATION = 6500
const BIG = "font-display font-black leading-[0.9] tracking-[-0.04em]"

/** A delay for a reveal, as a style. */
const at = (ms: number, extra: CSSProperties = {}): CSSProperties =>
	({ "--d": `${ms}ms`, ...extra }) as CSSProperties

/** Counts from `from` to `to` once the card shows. Plain text changes, eased; the final number under reduced motion. */
function Count({
	from = 0,
	to,
	ms = 1400,
	delay = 200,
	year = false,
}: {
	from?: number
	to: number
	ms?: number
	delay?: number
	year?: boolean
}) {
	const [n, setN] = useState(from)
	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			setN(to)
			return
		}
		let raf = 0
		const start = performance.now() + delay
		const tick = (now: number) => {
			const p = Math.min(1, Math.max(0, (now - start) / ms))
			const eased = 1 - (1 - p) ** 3
			setN(Math.round(from + (to - from) * eased))
			if (p < 1) raf = requestAnimationFrame(tick)
		}
		raf = requestAnimationFrame(tick)
		return () => cancelAnimationFrame(raf)
	}, [from, to, ms, delay])
	return <span className="tabular-nums">{year ? String(n) : n.toLocaleString("en-US")}</span>
}

/** A plain poster (never tinted), rounded with a shadow, for the story cards. */
function Art({
	k,
	w,
	style,
	className = "wr-in",
}: {
	k: string
	w: number
	style?: CSSProperties
	className?: string
}) {
	return (
		<span
			className={`block shrink-0 overflow-hidden rounded-xl shadow-2xl shadow-black/50 ring-1 ring-black/20 ${className}`}
			style={{ width: w, ...style }}
		>
			<PosterImg title={t(k)} width={w} priority="high" />
		</span>
	)
}

type Slide = { key: string; theme: ThemeKey; solid?: boolean; body: ReactNode }

function slides(people: People): Slide[] {
	const following = followed(people)
	const badges = BADGES.filter((b) => RECAP.badgesThisYear.includes(b.key))
	const top = [...RECAP.top5].reverse()
	const max = Math.max(...RECAP.months)
	const twin = following[0]
	return [
		{
			key: "hello",
			theme: "royal",
			body: (
				<>
					<p className="wr-in text-lg font-bold" style={at(100)}>
						@{YOU.handle}
					</p>
					<p className={`wr-pop mt-2 text-[clamp(5rem,30vw,9.5rem)] ${BIG}`} style={at(250)}>
						2026
					</p>
					<p className={`wr-in mt-4 text-[clamp(1.75rem,8vw,2.75rem)] ${BIG}`} style={at(700)}>
						Your year on GoodWatch
					</p>
					<p className="wr-in mt-auto text-sm opacity-70" style={at(1400)}>
						Tap to go on. Hold to pause.
					</p>
				</>
			),
		},
		{
			key: "count",
			theme: "acid",
			solid: true,
			body: (
				<>
					<p className={`wr-in text-[clamp(1.75rem,8vw,2.75rem)] ${BIG}`} style={at(100)}>
						You saw
					</p>
					<p className={`wr-pop text-[clamp(6rem,38vw,12rem)] ${BIG}`} style={at(250)}>
						<Count to={RECAP.scored} />
					</p>
					<p className={`wr-in text-[clamp(1.75rem,8vw,2.75rem)] ${BIG}`} style={at(500)}>
						titles.
					</p>
					<p className="wr-in mt-8 max-w-xs text-xl font-bold" style={at(1700)}>
						That's {RECAP.hours} hours, or about 17 full days.
					</p>
				</>
			),
		},
		{
			key: "months",
			theme: "ember",
			body: (
				<>
					<p className={`wr-in text-[clamp(1.75rem,8vw,2.75rem)] ${BIG}`} style={at(100)}>
						July was your peak
					</p>
					<p className="wr-in mt-2 text-xl font-bold opacity-80" style={at(300)}>
						25 titles in one month
					</p>
					<ol className="mt-auto mb-6 grid h-[38%] grid-cols-12 items-end gap-1.5">
						{RECAP.months
							.map((n, i) => ({ n, i, month: MONTHS[i] }))
							.map(({ n, i, month }) => (
								<li key={month} className="flex h-full flex-col justify-end gap-1">
									<span
										className="wr-bar block w-full rounded-t-md"
										style={at(400 + i * 70, {
											height: `${(n / max) * 100}%`,
											background:
												n === max
													? "var(--accent2)"
													: "color-mix(in srgb, var(--fg) 30%, transparent)",
										})}
									/>
									<span className="text-center text-[11px] font-bold opacity-70">
										{"JFMAMJJASOND"[i]}
									</span>
								</li>
							))}
					</ol>
				</>
			),
		},
		{
			key: "genre",
			theme: "neon",
			solid: true,
			body: (
				<>
					<p className="wr-in text-xl font-bold" style={at(100)}>
						Your genre this year
					</p>
					<p className={`wr-pop mt-3 text-[clamp(4.5rem,26vw,8.5rem)] ${BIG}`} style={at(300)}>
						Drama
					</p>
					<p className="wr-in mt-3 text-xl font-bold" style={at(900)}>
						{RECAP.grew[0].to} titles, up from {RECAP.grew[0].from} last year.
					</p>
					<div className="relative mt-auto mb-4 h-[34%]">
						{["haine", "separation", "oppenheimer"].map((k, i) => (
							<Art
								key={k}
								k={k}
								w={120}
								className="wr-slide absolute bottom-0"
								style={at(1200 + i * 180, {
									left: `${8 + i * 26}%`,
									"--r": `${(i - 1) * 7}deg`,
								} as CSSProperties)}
							/>
						))}
					</div>
				</>
			),
		},
		{
			key: "back",
			theme: "ice",
			body: (
				<>
					<p className="wr-in text-xl font-bold" style={at(100)}>
						You went all the way back to
					</p>
					<p className={`wr-in mt-2 text-[clamp(5.5rem,34vw,11rem)] ${BIG}`} style={at(200)}>
						<Count from={2026} to={1943} ms={1800} delay={300} year />
					</p>
					<div className="mt-6 flex items-end gap-4">
						<Art
							k="casablanca"
							w={130}
							className="wr-slide"
							style={at(1700, { "--r": "-4deg" } as CSSProperties)}
						/>
						<p className="wr-in max-w-[12rem] pb-2 text-lg font-bold" style={at(2100)}>
							Casablanca, your oldest. And your first titles from {RECAP.newCountries.join(", ")}.
						</p>
					</div>
				</>
			),
		},
		{
			key: "surprise",
			theme: "rose",
			solid: true,
			body: (
				<>
					<p className="wr-in text-xl font-bold" style={at(100)}>
						Your happy surprise
					</p>
					<div className="mt-6 flex justify-center">
						<Art
							k={RECAP.surprise.key}
							w={190}
							className="wr-pop"
							style={at(300, { transform: "rotate(-3deg)" })}
						/>
					</div>
					<p className={`wr-in mt-8 text-[clamp(1.6rem,7.5vw,2.5rem)] ${BIG}`} style={at(1100)}>
						GoodWatch said {RECAP.surprise.match}% match.
					</p>
					<p className={`wr-pop mt-2 text-[clamp(2.25rem,11vw,3.5rem)] ${BIG}`} style={at(1900)}>
						You gave it a {RECAP.surprise.score}.
					</p>
				</>
			),
		},
		{
			key: "top",
			theme: "emerald",
			body: (
				<>
					<p className={`wr-in text-[clamp(2.25rem,11vw,3.5rem)] ${BIG}`} style={at(100)}>
						Your top 5
					</p>
					<ol className="mt-6 flex flex-col gap-3">
						{top.map(({ key }, i) => {
							const rank = 5 - i
							const first = rank === 1
							return (
								<li key={key} className="wr-in flex items-center gap-4" style={at(500 + i * 450)}>
									<span
										className={`w-10 text-right text-[2.5rem] ${BIG}`}
										style={first ? { color: "var(--accent)" } : undefined}
									>
										{rank}
									</span>
									<Art k={key} w={first ? 76 : 48} className="" />
									<span className={first ? "text-2xl font-black" : "text-lg font-bold"}>
										{t(key).title}
									</span>
								</li>
							)
						})}
					</ol>
				</>
			),
		},
		{
			key: "people",
			theme: "ember",
			solid: true,
			body:
				following.length === 0 ? (
					<>
						<p className="wr-in text-xl font-bold" style={at(100)}>
							You watched solo this year
						</p>
						<p className={`wr-pop mt-3 text-[clamp(3rem,15vw,5rem)] ${BIG}`} style={at(300)}>
							Next year, bring your people.
						</p>
						<p className="wr-in mt-6 max-w-xs text-lg font-bold" style={at(1100)}>
							Follow members whose taste is close to yours, and your recap shows what you watched
							together.
						</p>
					</>
				) : (
					<>
						<p className="wr-in text-xl font-bold" style={at(100)}>
							{following.length === 1 ? "You and your one" : "Your taste twin this year"}
						</p>
						<div className="wr-pop mt-5 [&>*]:size-24! [&>*]:text-5xl!" style={at(300)}>
							<Face handle={twin.handle} color={twin.color} size="md" />
						</div>
						<p
							className={`wr-in mt-4 text-[clamp(2.25rem,11vw,3.5rem)] break-all ${BIG}`}
							style={at(700)}
						>
							@{twin.handle}
						</p>
						<p className="wr-in mt-4 max-w-xs text-lg font-bold" style={at(1300)}>
							{following.length === 1
								? "You both scored 38 titles and agreed most on Dune: Part Two."
								: `Taste twins over 41 titles. And Dune: Part Two was the one most of you saw: you and ${following.length >= 30 ? 17 : following.length} people you follow.`}
						</p>
					</>
				),
		},
		{
			key: "badges",
			theme: "royal",
			body: (
				<>
					<p className="wr-in text-xl font-bold" style={at(100)}>
						You earned
					</p>
					<p className={`wr-pop text-[clamp(4rem,22vw,7rem)] ${BIG}`} style={at(250)}>
						{badges.length} badge steps
					</p>
					<ul className="mt-8 grid grid-cols-3 gap-x-2 gap-y-5">
						{badges.map((b, i) => (
							<li
								key={b.key}
								className="wr-pop flex flex-col items-center gap-2 text-center"
								style={at(900 + i * 140)}
							>
								<BadgeMark badge={b} size={64} tone="earned" />
								<span className="text-xs font-bold">{b.name}</span>
							</li>
						))}
					</ul>
				</>
			),
		},
		{
			key: "share",
			theme: "royal",
			body: (
				<div className="flex flex-1 flex-col items-center justify-center gap-5">
					<p
						className={`wr-in text-center text-[clamp(1.75rem,8vw,2.5rem)] ${BIG}`}
						style={at(100)}
					>
						That was your 2026
					</p>
					<div className="wr-pop w-full max-w-[15rem]" style={at(300)}>
						<Card
							design="podium"
							theme="royal"
							title={`My top 5 of ${RECAP.year}`}
							items={RECAP.top5.map(({ key, score }) => cardTitle(key, score))}
							maxHeight={360}
						/>
					</div>
					<div className="wr-in" style={at(700)}>
						<PrimaryButton className="relative z-20 h-11 px-6 text-sm">
							Share your year
						</PrimaryButton>
					</div>
				</div>
			),
		},
	]
}

export default function Recap({ people }: { people: People }) {
	const all = slides(people)
	const [params] = useSearchParams()
	// ?card=N opens a card directly (1-based), for links to one card.
	const [i, setI] = useState(() =>
		Math.min(all.length - 1, Math.max(0, Number(params.get("card") ?? 1) - 1)),
	)
	const [held, setHeld] = useState(false)
	const [paused, setPaused] = useState(false)
	const downAt = useRef(0)
	const last = i === all.length - 1
	const go = (step: number) => setI((n) => Math.min(all.length - 1, Math.max(0, n + step)))
	const s = all[i]
	const theme = THEMES[s.theme]
	const vars = {
		"--accent": theme.accent,
		"--accent2": theme.accent2,
		"--fg": s.solid ? theme.ink : "#ffffff",
		background: s.solid ? theme.accent : theme.ink,
		color: s.solid ? theme.ink : "#ffffff",
	} as CSSProperties
	const stopped = held || paused || last

	// Tap: right two thirds next, left third back. A press longer than 250 ms was a hold (pause), not a tap.
	const onDown = () => {
		downAt.current = performance.now()
		setHeld(true)
	}
	const onUp = (e: PointerEvent<HTMLDivElement>) => {
		setHeld(false)
		if (performance.now() - downAt.current > 250) return
		if ((e.target as HTMLElement).closest("button, a")) return
		const box = e.currentTarget.getBoundingClientRect()
		go(e.clientX - box.left < box.width / 3 ? -1 : 1)
	}

	return (
		<div className="flex items-center justify-center gap-6 sm:pt-6">
			{/* Plain text is safe here: the CSS has no characters React escapes. */}
			<style>{STYLES}</style>
			<CardFonts design="podium" />
			<button
				type="button"
				onClick={() => go(-1)}
				disabled={i === 0}
				aria-label="Previous card"
				className="hidden size-12 items-center justify-center rounded-full bg-white/[0.08] text-white ring-1 ring-white/15 transition-opacity hover:bg-white/15 disabled:opacity-20 sm:flex"
			>
				<ChevronLeftIcon className="size-6" />
			</button>
			<div
				className="fixed inset-x-0 top-[4.25rem] bottom-0 z-[58] overflow-hidden select-none sm:relative sm:inset-auto sm:top-auto sm:z-auto sm:aspect-[9/16] sm:h-[min(860px,calc(100svh-9rem))] sm:rounded-[2rem] sm:shadow-2xl sm:ring-1 sm:ring-white/10"
				style={{ ...vars, touchAction: "manipulation" }}
				onPointerDown={onDown}
				onPointerUp={onUp}
				onPointerLeave={() => setHeld(false)}
			>
				{/* A slow glow behind the type, in the card's second color. */}
				<span
					aria-hidden
					className="wr-drift pointer-events-none absolute -top-1/4 -right-1/3 size-[90%] rounded-full blur-3xl"
					style={{ background: theme.accent2, opacity: s.solid ? 0.35 : 0.22 }}
				/>
				<ol
					className="absolute inset-x-0 top-0 z-10 flex gap-1 px-4 pt-4 sm:pt-[max(1rem,env(safe-area-inset-top))]"
					aria-label={`Card ${i + 1} of ${all.length}`}
				>
					{all.map((x, n) => (
						<li
							key={x.key}
							className="h-1 flex-1 overflow-hidden rounded-full"
							style={{ background: "color-mix(in srgb, var(--fg) 25%, transparent)" }}
						>
							{n < i && <span className="block h-full" style={{ background: "var(--fg)" }} />}
							{n === i && (
								<span
									key={`fill-${i}`}
									className="wr-fill block h-full"
									style={
										{
											background: "var(--fg)",
											"--dur": `${DURATION}ms`,
											animationPlayState: stopped ? "paused" : "running",
										} as CSSProperties
									}
									onAnimationEnd={() => !last && go(1)}
								/>
							)}
						</li>
					))}
				</ol>
				<div className="absolute top-0 right-0 z-20 flex gap-1 px-3 pt-7">
					<button
						type="button"
						aria-label={paused ? "Play" : "Pause"}
						onClick={() => setPaused(!paused)}
						className="flex size-9 items-center justify-center rounded-full"
						style={{ background: "color-mix(in srgb, var(--fg) 14%, transparent)" }}
					>
						{paused ? <PlayIcon className="size-5" /> : <PauseIcon className="size-5" />}
					</button>
				</div>
				<div
					key={s.key}
					className="wr-card relative flex h-full flex-col px-6 pt-20 pb-56 sm:px-8 sm:pb-10"
				>
					{s.body}
				</div>
				{last && (
					<button
						type="button"
						onClick={() => setI(0)}
						className="absolute bottom-52 left-1/2 z-20 -translate-x-1/2 text-sm font-bold underline-offset-4 opacity-80 hover:underline sm:bottom-4"
					>
						Watch it again
					</button>
				)}
			</div>
			<button
				type="button"
				onClick={() => go(1)}
				disabled={last}
				aria-label="Next card"
				className="hidden size-12 items-center justify-center rounded-full bg-white/[0.08] text-white ring-1 ring-white/15 transition-opacity hover:bg-white/15 disabled:opacity-20 sm:flex"
			>
				<ChevronRightIcon className="size-6" />
			</button>
		</div>
	)
}
