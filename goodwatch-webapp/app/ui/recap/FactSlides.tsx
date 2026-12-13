// The recap's fun-fact cards (owner Q111, Q113) in the story-card look. Each card says one thing (owner, 2026-12-13:
// "clarity, simplicity and punch"): a short lead-in, one hero (a big word, number or picture), at most one short line,
// and a visual that carries the meaning. The thresholds behind a card stay in the counting (fun-facts.ts); the card
// never prints them. Secret cards say so. Words follow the viewer: "you" for the owner, "@handle" and "they" for others.
import type { CSSProperties, ReactNode } from "react"
import { MOOD_BY_KEY } from "~/domain/moods"
import { type FactCard, type RecapPageCard, SECRET_KINDS } from "~/server/recap/model"
import { Art, BIG, Count, HEAD, type RecapTitle, type Slide, at, region } from "./story-parts"

type FactPageCard = Extract<RecapPageCard, { kind: FactCard["kind"] | "units" }>
const FACT_PAGE_KINDS: ReadonlySet<string> = new Set([
	"units",
	"personality",
	"hotTake",
	"decade",
	"passport",
	"trope",
	"gem",
	"fast",
	"streak",
	"onlyTen",
	"centurion",
	"again",
	"runtime",
	"critics",
	"moods",
	"anime",
	"budget",
	"cheapGem",
	"priciest",
	"boxOffice",
	"littleFilm",
	"blockbuster",
])
export const isFactCard = (c: RecapPageCard): c is FactPageCard => FACT_PAGE_KINDS.has(c.kind)

const LEAD = "rc-in text-xl font-bold"
const LINE = "rc-in max-w-xs text-xl font-bold"
const HUGE = `text-[clamp(5.5rem,32vw,10rem)] ${BIG}`
const HERO = `text-[clamp(2.75rem,13vw,4.5rem)] ${BIG}`
/** A sentence as the hero: a size that keeps its last word company. */
const SAY = `text-[clamp(2.25rem,10.5vw,3.75rem)] ${BIG}`

const length = (minutes: number) =>
	minutes < 60
		? `${minutes} min`
		: `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60}` : ""}`
/** "$4.2 billion", "$326 million", "$250,000"; the amount never breaks across lines. */
export const dollars = (n: number) =>
	n >= 1e9
		? `$${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace(/\.0$/, "")}\u00a0billion`
		: n >= 1e6
			? `$${Math.round(n / 1e6)}\u00a0million`
			: `$${(Math.round(n / 1000) * 1000).toLocaleString("en-US")}`
/** A score out of 10 as the card prints it: "9", "6.1". */
const ten = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-US")
/** The score values behind a card, briefly: "You: 9 · Everyone: 6.1". */
function Scores({
	parts,
	delay,
	className = "",
}: {
	parts: string[]
	delay: number
	className?: string
}) {
	return (
		<p className={`rc-in text-lg font-black opacity-90 ${className}`} style={at(delay)}>
			{parts.join(" · ")}
		</p>
	)
}
const fan = (i: number, n: number) =>
	({
		left: `${8 + i * (n === 3 ? 26 : 34)}%`,
		"--r": `${(i - (n - 1) / 2) * 7}deg`,
	}) as CSSProperties

function Secret() {
	return (
		<p
			className="rc-pop mb-3 inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black tracking-[0.18em] uppercase"
			style={at(0, { background: "var(--fg)", color: "var(--bg)" })}
		>
			<span aria-hidden>✦</span> Secret card
		</p>
	)
}

function Fan({
	keys,
	t,
	delay,
}: {
	keys: string[]
	t: (k: string) => RecapTitle | undefined
	delay: number
}) {
	return (
		<div className="relative mt-auto mb-4 h-[32%]">
			{keys.map((k, i) => (
				<Art
					key={k}
					title={t(k)}
					w={118}
					className="rc-slide absolute bottom-0"
					style={at(delay + i * 180, fan(i, keys.length))}
				/>
			))}
		</div>
	)
}

function Plane({ delay }: { delay: number }) {
	return (
		<svg
			viewBox="0 0 24 24"
			className="rc-pop size-9"
			style={at(delay)}
			aria-hidden
			fill="currentColor"
		>
			<path d="M21 15.5v-1.9l-8-5V3.5a1.5 1.5 0 0 0-3 0v5.1l-8 5v1.9l8-2.5v5.4l-2 1.5V21l3.5-1 3.5 1v-1.6l-2-1.5V13l8 2.5Z" />
		</svg>
	)
}

/** Where you stand next to Everyone: a track with Everyone in the middle and you where your scores sit. */
function Scale({ you, spread, label }: { you: number; spread: number; label: string }) {
	const pos = (d: number) => `${50 + Math.max(-42, Math.min(42, d * 1.4))}%`
	return (
		<div className="relative mt-auto mb-8 h-24" aria-hidden>
			<span
				className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full"
				style={{ background: "color-mix(in srgb, var(--fg) 25%, transparent)" }}
			/>
			{spread >= 18 && Math.abs(you) < 8 && (
				<>
					<span
						className="rc-pop absolute top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-50"
						style={at(1300, { left: pos(-spread), background: "var(--fg)" })}
					/>
					<span
						className="rc-pop absolute top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-50"
						style={at(1450, { left: pos(spread), background: "var(--fg)" })}
					/>
				</>
			)}
			<span className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center">
				<span
					className="size-5 rounded-full"
					style={{ background: "var(--bg)", boxShadow: "0 0 0 4px var(--fg)" }}
				/>
				<span className="absolute top-8 text-sm font-black whitespace-nowrap">Everyone</span>
			</span>
			<span
				className="rc-pop absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
				style={at(1100, { left: pos(you) })}
			>
				<span className="absolute bottom-11 text-sm font-black whitespace-nowrap">{label}</span>
				<span className="size-9 rounded-full" style={{ background: "var(--fg)" }} />
			</span>
		</div>
	)
}

/** A tug-of-war rope between two ends, the knot pulled toward the end you take (`toRight`) by `share` (0.5 to 1). */
function Rope({
	ends,
	toRight,
	share,
	label,
}: {
	ends: [string, string]
	toRight: boolean
	share: number
	label: string
}) {
	const knot = toRight ? 50 + (share - 0.5) * 80 : 50 - (share - 0.5) * 80
	return (
		<div className="relative mt-auto mb-12 h-28" aria-hidden>
			<span className="absolute top-0 left-0 text-base font-black">{ends[0]}</span>
			<span className="absolute top-0 right-0 text-base font-black">{ends[1]}</span>
			<span
				className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 rounded-full"
				style={{
					background:
						"repeating-linear-gradient(115deg, var(--fg) 0 7px, color-mix(in srgb, var(--fg) 55%, transparent) 7px 14px)",
				}}
			/>
			<span
				className="absolute top-1/2 left-1/2 h-12 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-50"
				style={{ background: "var(--fg)" }}
			/>
			<span
				className="rc-pop absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
				style={at(1100, { left: `${Math.max(12, Math.min(88, knot))}%` })}
			>
				<span
					className="size-10 rounded-full"
					style={{ background: "var(--fg)", boxShadow: "0 0 0 5px var(--bg)" }}
				/>
				<span className="absolute top-12 text-sm font-black whitespace-nowrap">{label}</span>
			</span>
		</div>
	)
}

const PERSONALITY = {
	cheerleader: {
		name: "The cheerleader",
		line: (o: boolean) =>
			o ? "You see the best in everything." : "They see the best in everything.",
	},
	critic: {
		name: "The tough critic",
		line: (o: boolean) =>
			o ? "Hard to please. Worth it when you are." : "Hard to please. Worth it when they are.",
	},
	wildcard: { name: "The wild card", line: () => "Nobody can guess the score." },
	whisperer: {
		name: "The crowd whisperer",
		line: (o: boolean) => (o ? "You and Everyone, in sync." : "In sync with Everyone."),
	},
	compass: {
		name: "Your own compass",
		line: (o: boolean) => (o ? "You follow your own taste." : "They follow their own taste."),
	},
}

export function factSlide(
	c: FactPageCard,
	ctx: { handle: string; owner: boolean; titles: Record<string, RecapTitle> },
): Slide {
	const t = (key: string) => ctx.titles[key]
	const o = ctx.owner
	const You = o ? "You" : `@${ctx.handle}`
	const you = o ? "you" : "they"
	const Your = o ? "Your" : "Their"
	const slide = (theme: Slide["theme"], body: ReactNode, solid = false): Slide => ({
		key: c.kind,
		theme,
		solid,
		body: (
			<>
				{SECRET_KINDS.has(c.kind) && <Secret />}
				{body}
			</>
		),
	})
	switch (c.kind) {
		case "units": {
			const hours = Math.round(c.minutes / 60)
			const flights = Math.round(c.minutes / 60 / 14)
			const marathons = Math.max(1, Math.round(c.minutes / 1179))
			return slide(
				"emerald",
				<>
					<p className={LEAD} style={at(100)}>
						{You} watched for
					</p>
					<p className={`rc-pop mt-2 ${HUGE}`} style={at(300)}>
						<Count to={hours} />
					</p>
					<p className={`rc-in ${HEAD}`} style={at(600)}>
						hours.
					</p>
					{flights >= 1 ? (
						<>
							<div className="mt-auto flex flex-wrap gap-2">
								{Array.from({ length: Math.min(flights, 14) }, (_, i) => i).map((n) => (
									<Plane key={`plane-${n}`} delay={1100 + n * 90} />
								))}
							</div>
							<p className={`${LINE} mt-4 mb-2`} style={at(1500)}>
								Enough to fly to Tokyo {flights === 1 ? "once" : `${flights} times`}.
							</p>
						</>
					) : (
						<p className={`${LINE} mt-auto mb-2`} style={at(1200)}>
							That's {marathons} Harry Potter marathon{marathons > 1 ? "s" : ""}.
						</p>
					)}
				</>,
				true,
			)
		}
		case "streak": {
			const d = c.fact.days
			return slide(
				"acid",
				<>
					<p className={LEAD} style={at(100)}>
						{Your} longest streak
					</p>
					<p className={`rc-pop mt-2 ${HUGE}`} style={at(300)}>
						<Count to={d} />
					</p>
					<p className={`rc-in ${HEAD}`} style={at(600)}>
						days in a row.
					</p>
					<div className="mt-auto flex flex-wrap gap-2" aria-hidden>
						{Array.from({ length: Math.min(d, 28) }, (_, i) => i).map((n) => (
							<span
								key={`day-${n}`}
								className="rc-pop size-7 rounded-full"
								style={at(900 + n * 60, { background: "var(--accent)" })}
							/>
						))}
					</div>
					<p className={`${LINE} mt-4 mb-2`} style={at(1300)}>
						Not one day off.
					</p>
				</>,
			)
		}
		case "moods":
			return slide(
				"royal",
				<>
					<p className={LEAD} style={at(100)}>
						{Your} mood board
					</p>
					<ul className="my-auto flex flex-col gap-5">
						{c.fact.moods.map((x, i) => {
							const mood = MOOD_BY_KEY[x.key]
							return (
								<li
									key={x.key}
									className="rc-slide flex items-center gap-4"
									style={at(300 + i * 350, { "--r": `${[-2, 1.5, -1][i]}deg` } as CSSProperties)}
								>
									<Art title={t(x.title)} w={72} className="" />
									<span
										className={`min-w-0 [overflow-wrap:anywhere] text-[clamp(2.25rem,10vw,3.5rem)] ${BIG}`}
										style={{ color: mood.hue }}
									>
										{mood.name}
									</span>
								</li>
							)
						})}
					</ul>
				</>,
			)
		case "trope":
			return slide(
				"emerald",
				<>
					<p className={LEAD} style={at(100)}>
						A trope {you} can't resist
					</p>
					<p
						className={`rc-pop mt-3 [overflow-wrap:anywhere] ${c.fact.name.length > 22 ? "text-[clamp(2rem,9vw,3.25rem)]" : c.fact.name.length > 14 ? "text-[clamp(2.5rem,11vw,3.75rem)]" : "text-[clamp(2.75rem,13vw,4.5rem)]"} ${BIG}`}
						style={at(300)}
					>
						“{c.fact.name}”
					</p>
					{c.about && (
						<p className="rc-in mt-4 max-w-sm text-lg font-bold opacity-85" style={at(1000)}>
							{c.about}
						</p>
					)}
					<Fan keys={c.fact.keys} t={t} delay={1300} />
				</>,
			)
		case "anime":
			return slide(
				"rose",
				<>
					<p className={LEAD} style={at(100)}>
						{Your} year was
					</p>
					<p className={`rc-pop mt-2 ${HUGE}`} style={at(300)}>
						<Count to={c.fact.share} />%
					</p>
					<p className={`rc-in ${HEAD}`} style={at(600)}>
						anime.
					</p>
					<Fan keys={c.fact.keys} t={t} delay={1000} />
				</>,
				true,
			)
		case "decade": {
			const d = c.fact
			const shown = d.decades.slice(-8)
			const max = Math.max(...shown.map(([, n]) => n))
			return slide(
				"ember",
				<>
					<p className={LEAD} style={at(100)}>
						The decade {you} live in
					</p>
					<p className={`rc-pop mt-2 ${HUGE}`} style={at(300)}>
						{String(d.decade).slice(2)}s
					</p>
					<ol className="mt-auto mb-2 flex h-40 items-end gap-2" aria-hidden>
						{shown.map(([dec, n], i) => (
							<li key={dec} className="flex h-full flex-1 flex-col justify-end gap-1">
								<span
									className="rc-bar block w-full rounded-t-md"
									style={at(900 + i * 70, {
										height: `${Math.max(4, (n / max) * 100)}%`,
										background:
											dec === d.decade
												? "var(--accent)"
												: "color-mix(in srgb, var(--fg) 25%, transparent)",
									})}
								/>
								<span className="text-center text-[11px] font-bold opacity-70">
									'{String(dec).slice(2)}
								</span>
							</li>
						))}
					</ol>
				</>,
			)
		}
		case "passport":
			return slide(
				"neon",
				<>
					<p className={LEAD} style={at(100)}>
						{You} travelled to
					</p>
					<p className={`rc-pop mt-2 ${HUGE}`} style={at(300)}>
						<Count to={c.fact.countries} />
					</p>
					<p className={`rc-in ${HEAD}`} style={at(600)}>
						countries.
					</p>
					<ul className="mt-auto mb-2 flex flex-wrap gap-x-3 gap-y-4" aria-hidden>
						{c.fact.stamps.map((s, i) => (
							<li
								key={s.code}
								className="rc-pop max-w-full truncate rounded-xl border-[3px] border-double px-3 py-1.5 text-sm font-black tracking-wide uppercase"
								style={at(900 + i * 170, {
									transform: `rotate(${[-6, 5, -3, 7, 4, -5][i]}deg)`,
									borderColor: i % 2 ? "var(--accent2)" : "var(--accent)",
									color: i % 2 ? "var(--accent2)" : "var(--accent)",
								})}
							>
								{region(s.code)}
							</li>
						))}
					</ul>
				</>,
			)
		case "runtime": {
			const { short, long } = c.fact
			return slide(
				"acid",
				<>
					<p className={`rc-in ${HEAD}`} style={at(100)}>
						Shortest and longest
					</p>
					<div className="my-auto flex flex-col gap-8">
						{[short, long].map((x, i) => (
							<div key={x.key} className="rc-in flex items-end gap-4" style={at(500 + i * 800)}>
								<Art title={t(x.key)} w={84} className="" />
								<div className="min-w-0 flex-1">
									<span className={`block text-[clamp(2.5rem,12vw,3.75rem)] ${BIG}`}>
										{length(x.minutes)}
									</span>
									<span
										className="rc-in mt-2 block h-3 rounded-full"
										style={at(900 + i * 800, {
											width: `${Math.max(4, (x.minutes / long.minutes) * 100)}%`,
											background: i
												? "var(--accent)"
												: "color-mix(in srgb, var(--fg) 45%, transparent)",
										})}
									/>
								</div>
							</div>
						))}
					</div>
				</>,
			)
		}
		case "budget":
			return slide(
				"acid",
				<>
					<p className={LEAD} style={at(100)}>
						{You} watched
					</p>
					<p className={`rc-pop mt-2 ${HERO}`} style={at(300)}>
						{dollars(c.fact.total)}
					</p>
					<p className={`rc-in ${HEAD}`} style={at(700)}>
						of filmmaking.
					</p>
					<Fan keys={c.fact.keys} t={t} delay={1100} />
				</>,
				true,
			)
		case "cheapGem":
			return slide(
				"ice",
				<>
					<p className={LEAD} style={at(100)}>
						{Your} cheapest gem
					</p>
					<div className="mt-6 flex justify-center">
						<Art
							title={t(c.fact.key)}
							w={180}
							className="rc-pop"
							style={at(300, { transform: "rotate(-3deg)" })}
						/>
					</div>
					<p className={`rc-in mt-auto ${SAY}`} style={at(1000)}>
						Made for {dollars(c.fact.budget)}.
					</p>
					<p className={`${LINE} mt-3 mb-2`} style={at(1600)}>
						Worth every penny.
					</p>
				</>,
				true,
			)
		case "priciest":
			return slide(
				"royal",
				<>
					<p className={LEAD} style={at(100)}>
						{Your} priciest film
					</p>
					<div className="mt-6 flex justify-center">
						<Art
							title={t(c.fact.key)}
							w={190}
							className="rc-pop"
							style={at(300, { transform: "rotate(3deg)" })}
						/>
					</div>
					<p className={`rc-in mt-auto ${HERO}`} style={at(1000)}>
						{dollars(c.fact.budget)}.
					</p>
					<p className={`${LINE} mt-3 mb-2`} style={at(1500)}>
						Every dollar on screen.
					</p>
				</>,
			)
		case "boxOffice":
			return slide(
				"emerald",
				<>
					<p className={LEAD} style={at(100)}>
						{Your} films took
					</p>
					<p className={`rc-pop mt-2 ${HERO}`} style={at(300)}>
						{dollars(c.fact.total)}
					</p>
					<p className={`rc-in ${HEAD}`} style={at(700)}>
						at the box office.
					</p>
					<Fan keys={c.fact.keys} t={t} delay={1100} />
				</>,
				true,
			)
		case "littleFilm":
			return slide(
				"acid",
				<>
					<p className={LEAD} style={at(100)}>
						The little film that could
					</p>
					<p className={`rc-pop mt-2 ${HUGE}`} style={at(300)}>
						×{c.fact.times.toLocaleString("en-US")}
					</p>
					<p className={`${LINE} mt-2`} style={at(700)}>
						Its budget, back {c.fact.times.toLocaleString("en-US")} times over.
					</p>
					<div className="mt-auto flex justify-center">
						<Art
							title={t(c.fact.key)}
							w={150}
							className="rc-slide"
							style={at(1100, { "--r": "-4deg" } as CSSProperties)}
						/>
					</div>
				</>,
			)
		case "blockbuster":
			return slide(
				"ember",
				<>
					<p className={LEAD} style={at(100)}>
						Blockbuster or indie?
					</p>
					<p className={`rc-pop mt-3 ${HERO}`} style={at(300)}>
						Team {c.fact.side}.
					</p>
					<p className={`${LINE} mt-4`} style={at(900)}>
						{c.fact.side === "indie" ? "Small budgets, big taste." : "Go big or go home."}
					</p>
					<Rope
						ends={["Indie", "Blockbuster"]}
						toRight={c.fact.side === "blockbuster"}
						share={c.fact.share / 100}
						label={You}
					/>
				</>,
				true,
			)
		case "personality": {
			const p = c.fact
			const name = p.label === "compass" ? `${Your} own compass` : PERSONALITY[p.label].name
			return slide(
				"neon",
				<>
					<p className={LEAD} style={at(100)}>
						{Your} score personality
					</p>
					<p
						className={`rc-pop mt-3 ${name.length > 14 ? "text-[clamp(2.75rem,13vw,4.75rem)]" : "text-[clamp(3.5rem,17vw,6rem)]"} ${BIG}`}
						style={at(300)}
					>
						{name}
					</p>
					<p className={`${LINE} mt-4`} style={at(900)}>
						{PERSONALITY[p.label].line(o)}
					</p>
					<Scale you={p.signed} spread={p.spread} label={You} />
					<Scores
						parts={[`${You}: ${ten(p.you)}`, `Everyone: ${ten(p.everyone)}`]}
						delay={1600}
						className="-mt-2 mb-2"
					/>
				</>,
				true,
			)
		}
		case "critics": {
			const k = c.fact
			return slide(
				"ember",
				<>
					<p className={LEAD} style={at(100)}>
						Critics vs audiences
					</p>
					<p className={`rc-pop mt-3 text-[clamp(3.5rem,18vw,6rem)] ${BIG}`} style={at(300)}>
						Team {k.side === "critics" ? "critics" : "audience"}.
					</p>
					<p className={`${LINE} mt-4`} style={at(900)}>
						When they disagree, {o ? "you side" : `${You} sides`} with the{" "}
						{k.side === "critics" ? "pros" : "crowd"}.
					</p>
					<Rope
						ends={["Critics", "Audiences"]}
						toRight={k.side !== "critics"}
						share={k.agree / k.of}
						label={You}
					/>
					<Scores
						parts={[
							`${t(k.example.key)?.title ?? "Like this one"}: critics ${ten(k.example.critics / 10)}`,
							`audiences ${ten(k.example.audience / 10)}`,
							`${o ? "you" : You} ${k.example.mine}`,
						]}
						delay={1600}
						className="-mt-4 mb-2 text-base"
					/>
				</>,
				true,
			)
		}
		case "hotTake": {
			const h = c.fact
			const low = h.mine * 10 < h.everyone
			return slide(
				"ice",
				<>
					<p className={LEAD} style={at(100)}>
						{Your} hottest take
					</p>
					<div className="mt-6 flex justify-center">
						<Art
							title={t(h.key)}
							w={190}
							className="rc-pop"
							style={at(300, { transform: "rotate(3deg)" })}
						/>
					</div>
					<p className={`rc-in mt-auto ${SAY}`} style={at(1000)}>
						{low ? "Everyone loved it." : "Everyone shrugged."}
					</p>
					<p className={`rc-pop ${SAY}`} style={at(1600)}>
						{low ? `${You} didn't.` : `${You} loved it.`}
					</p>
					<Scores
						parts={[`${You}: ${h.mine}`, `Everyone: ${ten(h.everyone / 10)}`]}
						delay={2100}
						className="mt-3 mb-2"
					/>
				</>,
				true,
			)
		}
		case "gem":
			return slide(
				"royal",
				<>
					<p className={LEAD} style={at(100)}>
						{Your} hidden gem
					</p>
					<div className="relative mt-6 flex justify-center">
						<span
							aria-hidden
							className="rc-pop absolute top-1/2 left-1/2 size-64 -translate-x-1/2 -translate-y-1/2 rounded-full blur-2xl"
							style={at(200, { background: "var(--accent)", opacity: 0.45 })}
						/>
						<Art title={t(c.fact.key)} w={190} className="rc-pop relative" style={at(400)} />
					</div>
					<p className={`rc-in mt-auto ${SAY}`} style={at(1200)}>
						Hardly anyone's seen it.
					</p>
					<p className={`${LINE} mt-3 mb-2`} style={at(1800)}>
						{You} gave it a {c.fact.score}.
					</p>
				</>,
			)
		case "fast": {
			const f = c.fact
			return slide(
				"ice",
				<>
					<p className={LEAD} style={at(100)}>
						First in line
					</p>
					<div className="mt-6 flex justify-center">
						<Art
							title={t(f.key)}
							w={190}
							className="rc-pop"
							style={at(300, { transform: "rotate(-3deg)" })}
						/>
					</div>
					<p className={`rc-pop mt-auto text-[clamp(4rem,21vw,7rem)] ${BIG}`} style={at(1000)}>
						{f.days === 0 ? "Day 1" : `${f.days} ${f.days === 1 ? "day" : "days"}`}
					</p>
					<p className={`${LINE} mb-2`} style={at(1500)}>
						{f.days === 0
							? `${You} saw it the day it came out.`
							: `From release to ${o ? "your" : "their"} screen.`}
					</p>
				</>,
				true,
			)
		}
		case "again": {
			const a = c.fact
			const top = t(a.top.key)?.title
			return slide(
				"rose",
				<>
					<p className={`rc-pop ${HUGE}`} style={at(200)}>
						Again!
					</p>
					<div className="mt-auto flex items-end gap-5">
						<span className="relative shrink-0">
							<Art
								title={t(a.top.key)}
								w={150}
								className="rc-slide"
								style={at(900, { "--r": "-4deg" } as CSSProperties)}
							/>
							<span
								className={`rc-pop absolute -right-4 -bottom-4 grid size-16 place-items-center rounded-full text-3xl ${BIG}`}
								style={at(1300, { background: "var(--accent)", color: "var(--bg)" })}
							>
								×{a.top.times}
							</span>
						</span>
						<p className={`${LINE} pb-2`} style={at(1600)}>
							{a.top.key.startsWith("show:")
								? `${top}, one episode on repeat.`
								: `${top}, ${a.top.times} times.`}
						</p>
					</div>
				</>,
			)
		}
		case "centurion":
			return slide(
				"royal",
				<>
					<p className={LEAD} style={at(150)}>
						Centurion
					</p>
					<p className={`rc-pop mt-2 ${HUGE}`} style={at(400)}>
						<Count to={c.fact.episodes} />
					</p>
					<p className={`rc-in ${HEAD}`} style={at(700)}>
						episodes.
					</p>
					<div className="mt-auto flex items-end gap-4">
						<Art
							title={t(c.fact.key)}
							w={130}
							className="rc-slide"
							style={at(1100, { "--r": "4deg" } as CSSProperties)}
						/>
						<p className={`${LINE} pb-2`} style={at(1400)}>
							Every single one.
						</p>
					</div>
				</>,
			)
		case "onlyTen":
			return slide(
				"acid",
				<>
					<p className={`rc-in ${HEAD}`} style={at(150)}>
						The one and only
					</p>
					<div className="relative my-auto flex justify-center">
						<Art
							title={t(c.fact.key)}
							w={210}
							className="rc-pop"
							style={at(400, { transform: "rotate(-3deg)" })}
						/>
						<span
							className={`rc-pop absolute right-2 -bottom-5 grid size-24 place-items-center rounded-full text-5xl ${BIG}`}
							style={at(1300, { background: "var(--fg)", color: "var(--bg)" })}
						>
							10
						</span>
					</div>
					<p className={`${LINE}`} style={at(1800)}>
						{Your} only 10 all year.
					</p>
					{c.fact.everyone != null && (
						<Scores
							parts={[`${You}: 10`, `Everyone: ${ten(c.fact.everyone)}`]}
							delay={2200}
							className="mt-2 mb-2"
						/>
					)}
				</>,
				true,
			)
	}
}
