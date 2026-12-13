// The year recap as story cards (docs/implementation/community-badges/README.md, Recap): full screen on a phone, a tall
// stage on a computer. Each card plays on its own; tap the right side for next, the left for back, hold to pause. Bold
// type on the share cards' colour themes, real posters, numbers that count; motion is transform and opacity only and
// stops under reduced motion.
import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, type PointerEvent, type ReactNode, useRef, useState } from "react"
import { useSearchParams } from "@remix-run/react"
import { type RecapPageCard, peopleWords } from "~/server/recap/model"
import type { Card as BadgeCard } from "~/server/badges/view"
import { BadgeMark } from "~/ui/badges/BadgeMark"
import { MONTH_NAMES } from "~/domain/calendar"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import ShareButton from "~/ui/button/ShareButton"
import { posterUrl } from "~/ui/profile/parts"
import { designByKey } from "~/ui/share-card/designs"
import { type CardTitle, THEMES } from "~/ui/share-card/model"
import { CardFonts, ScaledCard } from "~/ui/share-card/ScaledCard"
import { factSlide, isFactCard } from "./FactSlides"
import { Art, BIG, Count, HEAD, type RecapTitle, type Slide, at } from "./story-parts"

const STYLES = `
.rc-in { opacity: 0; animation: rc-in .75s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms); }
@keyframes rc-in { from { opacity: 0; transform: translate3d(0, 28px, 0) scale(.96); } to { opacity: 1; transform: none; } }
.rc-pop { opacity: 0; animation: rc-pop .9s cubic-bezier(.34,1.56,.64,1) both; animation-delay: var(--d, 0ms); }
@keyframes rc-pop { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: none; } }
.rc-slide { opacity: 0; animation: rc-slide .9s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms); }
@keyframes rc-slide { from { opacity: 0; transform: translate3d(60px, 0, 0) rotate(var(--r, 0deg)); } to { opacity: 1; transform: rotate(var(--r, 0deg)); } }
.rc-bar { transform: scaleY(0); transform-origin: bottom; animation: rc-bar .9s cubic-bezier(.16,1,.3,1) both; animation-delay: var(--d, 0ms); }
@keyframes rc-bar { to { transform: scaleY(1); } }
.rc-card { animation: rc-card .45s ease-out both; }
@keyframes rc-card { from { opacity: 0; transform: scale(1.04); } to { opacity: 1; transform: none; } }
.rc-fill { transform: scaleX(0); transform-origin: left; animation: rc-fill var(--dur) linear forwards; }
@keyframes rc-fill { to { transform: scaleX(1); } }
.rc-drift { animation: rc-drift 14s ease-in-out infinite alternate; }
@keyframes rc-drift { from { transform: translate3d(-6%, -4%, 0) scale(1); } to { transform: translate3d(6%, 4%, 0) scale(1.15); } }
@media (prefers-reduced-motion: reduce) {
	.rc-in, .rc-pop, .rc-slide, .rc-card { animation: none; opacity: 1; }
	.rc-bar { animation: none; transform: none; }
	.rc-drift { animation: none; }
}
`
const DURATION = 6500

export type { RecapTitle }
export type RecapMark = BadgeCard & { stepText: string }
export interface RecapStoryProps {
	handle: string
	year: number
	owner: boolean
	canShare: boolean
	cards: RecapPageCard[]
	titles: Record<string, RecapTitle>
	twin: { handle: string } | null
	marks: RecapMark[]
}

/** How often, playfully: "More than one a day.", "That's one every 1.6 days." */
function pace(count: number, days: number) {
	if (count >= days * 2) return `About ${Math.round(count / days)} a day.`
	if (count >= days) return "More than one a day."
	const every = days / count
	return `That's one every ${(every < 10 ? Math.round(every * 10) / 10 : Math.round(every)).toLocaleString("en-US")} days.`
}

/** A genre's part of the year, playfully: "98 titles, nearly half of everything you saw." */
function genreShare(count: number, scored: number, you: string) {
	const part = count / scored
	const seen = you === "You" ? "you" : "they"
	if (part >= 0.5) return `${count} titles. More than half of everything ${seen} saw.`
	if (part >= 0.4) return `${count} titles. Nearly half of everything ${seen} saw.`
	return `${count} titles. 1 in every ${Math.round(scored / count)} titles ${seen} saw.`
}

function slides(p: RecapStoryProps, share: ReactNode): Slide[] {
	const t = (key: string) => p.titles[key]
	const you = p.owner ? "You" : `@${p.handle}`
	const your = p.owner ? "your" : "their"
	const Your = p.owner ? "Your" : "Their"
	const scored = p.cards.find((c) => c.kind === "titles")?.scored ?? 0
	return p.cards.map((c): Slide => {
		if (isFactCard(c)) return factSlide(c, { handle: p.handle, owner: p.owner, titles: p.titles })
		switch (c.kind) {
			case "titles":
				return {
					key: c.kind,
					theme: "acid",
					solid: true,
					body: (
						<>
							<p className="rc-in text-lg font-bold" style={at(100)}>
								@{p.handle}'s {p.year}
							</p>
							<p className={`rc-in mt-auto ${HEAD}`} style={at(250)}>
								{you} saw
							</p>
							<p className={`rc-pop text-[clamp(6rem,38vw,12rem)] ${BIG}`} style={at(400)}>
								<Count to={c.scored} />
							</p>
							<p className={`rc-in ${HEAD}`} style={at(650)}>
								{c.scored === 1 ? "title." : "titles."}
							</p>
							<p className="rc-in mt-4 max-w-xs text-xl font-bold" style={at(1100)}>
								{pace(c.scored, 365)}
							</p>
							<p className="rc-in mt-auto text-sm opacity-70" style={at(1400)}>
								Tap to go on. Hold to pause.
							</p>
						</>
					),
				}
			case "months": {
				const max = Math.max(...c.months)
				const peak = c.months.indexOf(max)
				const name = MONTH_NAMES[peak]
				return {
					key: c.kind,
					theme: "ember",
					body: (
						<>
							<p className="rc-in text-xl font-bold" style={at(100)}>
								{Your} busiest month
							</p>
							<p
								className={`rc-pop mt-2 ${name.length > 6 ? "text-[clamp(3.5rem,17vw,6rem)]" : "text-[clamp(5rem,26vw,8.5rem)]"} ${BIG}`}
								style={at(300)}
							>
								{name}
							</p>
							<p className="rc-in mt-3 max-w-xs text-xl font-bold" style={at(700)}>
								{max} {max === 1 ? "title" : "titles"}.{" "}
								{pace(max, new Date(Date.UTC(p.year, peak + 1, 0)).getUTCDate())}
							</p>
							<ol className="mt-auto mb-6 grid h-[38%] grid-cols-12 items-end gap-1.5" aria-hidden>
								{c.months.map((n, i) => (
									<li key={MONTH_NAMES[i]} className="flex h-full flex-col justify-end gap-1">
										<span
											className="rc-bar block w-full rounded-t-md"
											style={at(400 + i * 70, {
												height: `${max ? Math.max(2, (n / max) * 100) : 2}%`,
												background:
													i === peak
														? "var(--accent2)"
														: "color-mix(in srgb, var(--fg) 30%, transparent)",
											})}
										/>
										<span className="text-center text-[11px] font-bold opacity-70">
											{MONTH_NAMES[i][0]}
										</span>
									</li>
								))}
							</ol>
						</>
					),
				}
			}
			case "genre":
				return {
					key: c.kind,
					theme: "neon",
					solid: true,
					body: (
						<>
							<p className="rc-in text-xl font-bold" style={at(100)}>
								{Your} genre this year
							</p>
							<p
								className={`rc-pop mt-3 ${c.genre.name.length > 5 ? "text-[clamp(2.75rem,13vw,5rem)]" : "text-[clamp(4rem,22vw,7.5rem)]"} ${BIG}`}
								style={at(300)}
							>
								{c.genre.name}
							</p>
							{scored > 0 && (
								<p className="rc-in mt-3 max-w-xs text-xl font-bold" style={at(700)}>
									{genreShare(c.genre.count, scored, you)}
								</p>
							)}
							<div className="relative mt-auto mb-4 h-[34%]">
								{c.genre.keys.map((k, i) => (
									<Art
										key={k}
										title={t(k)}
										w={120}
										className="rc-slide absolute bottom-0"
										style={at(900 + i * 180, {
											left: `${8 + i * 26}%`,
											"--r": `${(i - 1) * 7}deg`,
										} as CSSProperties)}
									/>
								))}
							</div>
						</>
					),
				}
			case "back": {
				const oldest = t(c.back.oldest.key)
				return {
					key: c.kind,
					theme: "ice",
					body: (
						<>
							<p className="rc-in text-xl font-bold" style={at(100)}>
								{you} went all the way back to
							</p>
							<p className={`rc-in mt-2 text-[clamp(5.5rem,34vw,11rem)] ${BIG}`} style={at(200)}>
								<Count from={p.year} to={c.back.oldest.year} ms={1800} delay={300} year />
							</p>
							<div className="mt-auto flex items-end gap-4">
								<Art
									title={oldest}
									w={140}
									className="rc-slide"
									style={at(1500, { "--r": "-4deg" } as CSSProperties)}
								/>
								<p className="rc-in max-w-[13rem] pb-2 text-xl font-bold" style={at(1900)}>
									{oldest ? `${oldest.title}. ${Your} oldest.` : `${Your} oldest title.`}
								</p>
							</div>
						</>
					),
				}
			}
			case "surprise":
				return {
					key: c.kind,
					theme: "rose",
					solid: true,
					body: (
						<>
							<p className="rc-in text-xl font-bold" style={at(100)}>
								{Your} happy surprise
							</p>
							<div className="mt-6 flex justify-center">
								<Art
									title={t(c.surprise.key)}
									w={190}
									className="rc-pop"
									style={at(300, { transform: "rotate(-3deg)" })}
								/>
							</div>
							<p
								className={`rc-in mt-auto text-[clamp(2.75rem,13vw,4.5rem)] ${BIG}`}
								style={at(1000)}
							>
								Not {your} usual.
							</p>
							<p className={`rc-pop text-[clamp(2.75rem,13vw,4.5rem)] ${BIG}`} style={at(1600)}>
								{p.owner ? "You gave it" : "They gave it"} a {c.surprise.score}.
							</p>
							<p className="rc-in mt-3 mb-2 text-lg font-black opacity-90" style={at(2100)}>
								We guessed a {c.surprise.match}% match.
							</p>
						</>
					),
				}
			case "top":
				return {
					key: c.kind,
					theme: "emerald",
					body: (
						<>
							<p className={`rc-in text-[clamp(2.25rem,11vw,3.5rem)] ${BIG}`} style={at(100)}>
								{Your} top {c.top5.length}
							</p>
							<ol className="mt-6 flex flex-col gap-3">
								{[...c.top5].reverse().map(({ key }, i) => {
									const rank = c.top5.length - i
									const first = rank === 1
									return (
										<li
											key={key}
											className="rc-in flex items-center gap-4"
											style={at(500 + i * 450)}
										>
											<span
												className={`w-10 text-right text-[2.5rem] ${BIG}`}
												style={first ? { color: "var(--accent)" } : undefined}
											>
												{rank}
											</span>
											<Art title={t(key)} w={first ? 76 : 48} className="" />
											<span
												className={`min-w-0 ${first ? "text-2xl font-black" : "text-lg font-bold"}`}
											>
												{t(key)?.title}
											</span>
										</li>
									)
								})}
							</ol>
						</>
					),
				}
			case "shows":
				return {
					key: c.kind,
					theme: "ice",
					solid: true,
					body: (
						<>
							<p className="rc-in text-xl font-bold" style={at(100)}>
								{you} saw
							</p>
							<p className={`rc-pop text-[clamp(6rem,36vw,11rem)] ${BIG}`} style={at(250)}>
								<Count to={c.count} />
							</p>
							<p className={`rc-in ${HEAD}`} style={at(500)}>
								{c.count === 1 ? "show" : "shows"} to the very end.
							</p>
							<div className="relative mt-auto mb-4 h-[30%]">
								{c.keys.slice(0, 4).map((k, i) => (
									<Art
										key={k}
										title={t(k)}
										w={104}
										className="rc-slide absolute bottom-0"
										style={at(1000 + i * 160, {
											left: `${4 + i * 22}%`,
											"--r": `${(i - 1.5) * 5}deg`,
										} as CSSProperties)}
									/>
								))}
							</div>
						</>
					),
				}
			case "people":
				return {
					key: c.kind,
					theme: "ember",
					solid: true,
					body:
						c.people.kind === "solo" ? (
							<>
								<p className="rc-in text-xl font-bold" style={at(100)}>
									You watched solo this year
								</p>
								<p
									className={`rc-pop my-auto text-[clamp(3.25rem,16vw,5.5rem)] ${BIG}`}
									style={at(300)}
								>
									Next year, bring your people.
								</p>
								<p className="rc-in mb-2 max-w-xs text-xl font-bold" style={at(1000)}>
									Follow someone from their profile. They'll show up here.
								</p>
							</>
						) : (
							<>
								<p className="rc-in text-xl font-bold" style={at(100)}>
									{peopleWords(c.people.percent, c.people.shared, p.owner).heading}
								</p>
								<div className="my-auto">
									<span
										className="rc-pop grid size-28 place-items-center rounded-full text-6xl font-black"
										style={at(300, { background: "var(--fg)", color: "var(--bg)" })}
									>
										{(p.twin?.handle ?? "?")[0]?.toUpperCase()}
									</span>
									<p
										className={`rc-in mt-5 text-[clamp(2.5rem,12vw,4rem)] break-all ${BIG}`}
										style={at(700)}
									>
										@{p.twin?.handle}
									</p>
								</div>
							</>
						),
				}
			case "badges": {
				const steps = c.badges.reduce((sum, b) => sum + b.steps, 0)
				return {
					key: c.kind,
					theme: "royal",
					body: (
						<>
							<p className="rc-in text-xl font-bold" style={at(100)}>
								{you} earned
							</p>
							<p className={`rc-pop text-[clamp(3.25rem,18vw,6rem)] ${BIG}`} style={at(250)}>
								{steps} badge {steps === 1 ? "step" : "steps"}
							</p>
							<ul
								className={`mt-auto mb-2 ${p.marks.length <= 2 ? "flex justify-center gap-10" : "grid grid-cols-3 gap-x-2 gap-y-5"}`}
							>
								{p.marks.slice(0, 9).map((m, i) => (
									<li
										key={m.id + m.step}
										className="rc-pop flex flex-col items-center gap-1.5 text-center"
										style={at(700 + i * 140)}
									>
										<BadgeMark item={m} size={p.marks.length <= 2 ? 112 : 64} />
										<span className="text-xs leading-tight font-bold">{m.name}</span>
									</li>
								))}
							</ul>
						</>
					),
				}
			}
			case "share":
				return {
					key: c.kind,
					theme: "royal",
					body: (
						<div className="flex flex-1 flex-col items-center justify-center gap-5">
							<p className={`rc-in text-center ${HEAD}`} style={at(100)}>
								That was {your} {p.year}
							</p>
							{c.top5.length > 0 && (
								<div className="rc-pop w-full max-w-[15rem]" style={at(300)}>
									<ScaledCard
										design={designByKey("podium")}
										card={{
											title: `${p.owner ? "My" : `@${p.handle}'s`} top ${c.top5.length} of ${p.year}`,
											items: c.top5.flatMap(({ key, score }): CardTitle[] => {
												const x = t(key)
												if (!x) return []
												return [
													{
														key,
														type: key.startsWith("show:") ? "show" : "movie",
														title: x.title,
														year: x.year,
														poster: posterUrl(x.poster, "w500"),
														backdrop: null,
														genre: null,
														score,
													},
												]
											}),
											name: `@${p.handle}`,
											theme: "royal",
											date: String(p.year),
										}}
										maxHeight={360}
									/>
								</div>
							)}
							<div className="rc-in" style={at(700)}>
								{share}
							</div>
						</div>
					),
				}
		}
	})
}

export function RecapStory(p: RecapStoryProps) {
	const share = !p.owner ? null : p.canShare ? (
		<ShareButton
			link={`https://goodwatch.app/u/${p.handle}/recap/${p.year}`}
			label="Share your year"
			sheet
			title={`My ${p.year} on GoodWatch`}
			className={primaryButtonClass(
				"pill",
				"relative z-20 flex h-11 items-center gap-2 px-6 text-sm",
			)}
		/>
	) : (
		<p className="relative z-20 max-w-xs text-center text-sm font-bold opacity-80">
			To share your year, let everyone see your scores.
		</p>
	)
	return <StoryPlayer slides={slides(p, share)} />
}

/** The story stage: progress bars, tap and hold, auto-advance. */
export function StoryPlayer({ slides: all }: { slides: Slide[] }) {
	const [params] = useSearchParams()
	// ?card=N opens a card directly (1-based), for a link to one card.
	const [i, setI] = useState(() =>
		Math.min(all.length - 1, Math.max(0, Number(params.get("card") ?? 1) - 1 || 0)),
	)
	const [held, setHeld] = useState(false)
	const [paused, setPaused] = useState(false)
	const downAt = useRef(0)
	const last = i === all.length - 1
	const go = (step: number) => setI((n) => Math.min(all.length - 1, Math.max(0, n + step)))
	const s = all[i]
	if (!s) return null
	const theme = THEMES[s.theme]
	const vars = {
		"--accent": theme.accent,
		"--accent2": theme.accent2,
		"--fg": s.solid ? theme.ink : "#ffffff",
		"--bg": s.solid ? theme.accent : theme.ink,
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
				<span
					aria-hidden
					className="rc-drift pointer-events-none absolute -top-1/4 -right-1/3 size-[90%] rounded-full blur-3xl"
					style={{ background: theme.accent2, opacity: s.solid ? 0.35 : 0.22 }}
				/>
				<ol
					className="absolute inset-x-0 top-0 z-10 flex gap-1 px-4 pt-4"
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
									className="rc-fill block h-full"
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
					className="rc-card relative flex h-full flex-col px-6 pt-20 pb-24 sm:px-8 sm:pb-12"
				>
					{s.body}
				</div>
				{last && all.length > 1 && (
					<button
						type="button"
						onClick={() => setI(0)}
						className="absolute bottom-8 left-1/2 z-20 -translate-x-1/2 text-sm font-bold underline-offset-4 opacity-80 hover:underline sm:bottom-4"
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
