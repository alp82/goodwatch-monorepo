// The recap's fun-fact cards (owner Q111, Q113) in the story-card look: share-card themes, big type, real posters,
// numbers that count. Secret cards say so. Words follow the viewer: "you" for the owner, "@handle" and "they" for others.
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
	"timing",
	"streak",
	"onlyTen",
	"centurion",
	"again",
	"runtime",
	"critics",
	"moods",
	"anime",
])
export const isFactCard = (c: RecapPageCard): c is FactPageCard => FACT_PAGE_KINDS.has(c.kind)

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
const day = (ms: number) =>
	new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })
const plural = (n: number, one: string, many = one + "s") =>
	`${n.toLocaleString("en-US")} ${n === 1 ? one : many}`
/** One decimal under 10, whole above: "2.4 flights", "17 flights". */
const amount = (n: number) =>
	(n < 10 ? Math.round(n * 10) / 10 : Math.round(n)).toLocaleString("en-US")
const length = (minutes: number) =>
	minutes < 60
		? `${minutes} min`
		: `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`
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

function Bars({
	values,
	labels,
	peak,
	delay,
	height,
	solid = false,
}: {
	values: number[]
	labels: string[]
	peak: number
	delay: number
	height: string
	/** On an accent ground the peak takes the ink colour; the accent would vanish into it. */
	solid?: boolean
}) {
	const max = Math.max(...values)
	return (
		<ol
			className={`grid items-end gap-1.5 ${height}`}
			style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}
		>
			{values
				.map((n, i) => ({ n, i, label: labels[i] }))
				.map(({ n, i, label }) => (
					<li key={label} className="flex h-full flex-col justify-end gap-1">
						<span
							className="rc-bar block w-full rounded-t-md"
							style={at(delay + i * 60, {
								height: `${max ? Math.max(3, (n / max) * 100) : 3}%`,
								background:
									i === peak
										? solid
											? "var(--fg)"
											: "var(--accent)"
										: "color-mix(in srgb, var(--fg) 30%, transparent)",
							})}
						/>
						<span className="text-center text-[11px] font-bold opacity-70">{label}</span>
					</li>
				))}
		</ol>
	)
}

const PERSONALITY = {
	cheerleader: {
		name: "The cheerleader",
		line: (w: Words, n: number) => `${w.You} score${w.s} ${n} points above Everyone, on average.`,
	},
	critic: {
		name: "The tough critic",
		line: (w: Words, n: number) => `${w.You} score${w.s} ${-n} points below Everyone, on average.`,
	},
	wildcard: {
		name: "The wild card",
		line: (w: Words, _: number, s: number) =>
			`${w.You} land${w.s} ${s} points away from Everyone, either way.`,
	},
	whisperer: {
		name: "The crowd whisperer",
		line: (w: Words, _: number, s: number) =>
			`${w.You} land${w.s} within ${s} points of Everyone, on average.`,
	},
	compass: {
		name: "Your own compass",
		line: (_: Words, __: number, s: number) =>
			`Sometimes with Everyone, sometimes ${s} points away.`,
	},
}

/** The viewer's words: "You score" for the owner, "@handle scores" for others (`s` is the verb ending). */
type Words = { You: string; you: string; your: string; Your: string; owner: boolean; s: string }

export function factSlide(
	c: FactPageCard,
	ctx: { handle: string; owner: boolean; titles: Record<string, RecapTitle> },
): Slide {
	const t = (key: string) => ctx.titles[key]
	const w: Words = ctx.owner
		? { You: "You", you: "you", your: "your", Your: "Your", owner: true, s: "" }
		: { You: `@${ctx.handle}`, you: "they", your: "their", Your: "Their", owner: false, s: "s" }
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
			const hours = c.minutes / 60
			const rows = [
				{ n: hours / 14, text: "flights from Frankfurt to Tokyo" },
				{ n: c.minutes / 1179, text: "Harry Potter marathons, all eight films" },
				{ n: hours / 76, text: "trips to the Moon at Apollo 11 speed" },
			].filter((r) => r.n >= 0.5)
			return slide(
				"emerald",
				<>
					<p className={`rc-in mt-auto ${HEAD}`} style={at(150)}>
						{Math.round(hours).toLocaleString("en-US")} hours is
					</p>
					<ul className="mt-6 mb-auto flex flex-col gap-4">
						{rows.map((r, i) => (
							<li
								key={r.text}
								className="rc-in flex items-baseline gap-3"
								style={at(600 + i * 500)}
							>
								<span className={`w-24 shrink-0 text-right text-[3rem] ${BIG}`}>{amount(r.n)}</span>
								<span className="text-lg leading-tight font-bold">{r.text}</span>
							</li>
						))}
					</ul>
				</>,
				true,
			)
		}
		case "streak": {
			const s = c.fact
			return slide(
				"acid",
				<>
					<p className="rc-in text-xl font-bold" style={at(100)}>
						{w.Your} longest streak
					</p>
					<p className={`rc-pop mt-2 text-[clamp(6rem,36vw,11rem)] ${BIG}`} style={at(300)}>
						<Count to={s.days} />
					</p>
					<p className={`rc-in ${HEAD}`} style={at(600)}>
						days in a row.
					</p>
					<p className="rc-in mt-3 text-xl font-bold" style={at(900)}>
						{day(s.from)} to {day(s.to)}, something watched or scored every day.
					</p>
					<p className="rc-in mt-auto text-xl font-black" style={at(1500)}>
						{WEEKDAYS[s.weekday]}s were {w.owner ? "yours" : "theirs"}.
					</p>
					<div className="mt-3 mb-2">
						<Bars
							values={s.weekdays}
							labels={WEEKDAYS.map((d) => d.slice(0, 2))}
							peak={s.weekday}
							delay={1700}
							height="h-24"
						/>
					</div>
				</>,
			)
		}
		case "moods": {
			const m = c.fact
			return slide(
				"royal",
				<>
					<p className={`rc-in ${HEAD}`} style={at(100)}>
						{w.Your} mood board
					</p>
					<ul className="mt-6 flex flex-col gap-3">
						{m.moods.map((x, i) => {
							const mood = MOOD_BY_KEY[x.key]
							return (
								<li
									key={x.key}
									className="rc-slide flex items-center gap-4 rounded-2xl p-3"
									style={at(500 + i * 350, {
										background: `color-mix(in srgb, ${mood.hue} 22%, transparent)`,
										boxShadow: `inset 0 0 0 2px ${mood.hue}`,
										"--r": `${[-2, 1.5, -1][i]}deg`,
									} as CSSProperties)}
								>
									<Art title={t(x.title)} w={64} className="" />
									<p className="min-w-0">
										<span
											className={`block text-[clamp(2rem,9vw,2.75rem)] ${BIG}`}
											style={{ color: mood.hue }}
										>
											{mood.name}
										</span>
										<span className="text-base font-bold opacity-85">
											{Math.round((x.count / m.of) * 100)}% of {w.your} titles
										</span>
									</p>
								</li>
							)
						})}
					</ul>
					<p className="rc-in mt-auto text-sm font-bold opacity-75" style={at(1700)}>
						From the title analysis of {plural(m.of, "title")} {w.you} scored.
					</p>
				</>,
			)
		}
		case "trope":
			return slide(
				"emerald",
				<>
					<p className="rc-in text-xl font-bold" style={at(100)}>
						A trope {w.you} can't resist
					</p>
					<p
						className={`rc-pop mt-3 ${c.fact.name.length > 22 ? "text-[clamp(2rem,9vw,3.25rem)]" : "text-[clamp(2.75rem,13vw,4.5rem)]"} ${BIG}`}
						style={at(300)}
					>
						“{c.fact.name}”
					</p>
					<p className="rc-in mt-4 text-xl font-bold" style={at(900)}>
						In {c.fact.count} of the {c.fact.loved} titles {w.you} gave an 8 or more.
					</p>
					{c.about && (
						<p className="rc-in mt-3 max-w-sm text-base font-semibold opacity-75" style={at(1300)}>
							{c.about}
						</p>
					)}
					<div className="relative mt-auto mb-4 h-[30%]">
						{c.fact.keys.map((k, i) => (
							<Art
								key={k}
								title={t(k)}
								w={112}
								className="rc-slide absolute bottom-0"
								style={at(1500 + i * 180, fan(i, c.fact.keys.length))}
							/>
						))}
					</div>
				</>,
			)
		case "anime":
			return slide(
				"rose",
				<>
					<p className="rc-in text-xl font-bold" style={at(100)}>
						Anime was
					</p>
					<p className={`rc-pop text-[clamp(6rem,36vw,11rem)] ${BIG}`} style={at(300)}>
						<Count to={c.fact.share} />%
					</p>
					<p className={`rc-in ${HEAD}`} style={at(600)}>
						of {w.your} year.
					</p>
					<p className="rc-in mt-3 text-xl font-bold" style={at(900)}>
						{plural(c.fact.count, "anime title")}. {w.Your} favourite: {t(c.fact.keys[0])?.title}.
					</p>
					<div className="relative mt-auto mb-4 h-[30%]">
						{c.fact.keys.map((k, i) => (
							<Art
								key={k}
								title={t(k)}
								w={112}
								className="rc-slide absolute bottom-0"
								style={at(1200 + i * 180, fan(i, c.fact.keys.length))}
							/>
						))}
					</div>
				</>,
				true,
			)
		case "decade": {
			const d = c.fact
			const shown = d.decades.slice(-8)
			return slide(
				"ember",
				<>
					<p className="rc-in text-xl font-bold" style={at(100)}>
						The decade {w.you} live in
					</p>
					<p className={`rc-pop mt-2 text-[clamp(5.5rem,32vw,10rem)] ${BIG}`} style={at(300)}>
						{String(d.decade).slice(2)}s
					</p>
					<p className="rc-in mt-2 max-w-xs text-xl font-bold" style={at(900)}>
						{plural(d.count, "title")} from the {d.decade}s. {w.Your} average title came out in{" "}
						{d.average}.
					</p>
					<div className="mt-auto mb-2">
						<Bars
							values={shown.map(([, n]) => n)}
							labels={shown.map(([dec]) => `'${String(dec).slice(2)}`)}
							peak={shown.findIndex(([dec]) => dec === d.decade)}
							delay={1300}
							height="h-40"
						/>
					</div>
				</>,
			)
		}
		case "passport": {
			const p = c.fact
			return slide(
				"neon",
				<>
					<p className="rc-in text-xl font-bold" style={at(100)}>
						{w.Your} passport this year
					</p>
					<p className={`rc-pop mt-2 text-[clamp(4.5rem,24vw,8rem)] ${BIG}`} style={at(300)}>
						<Count to={p.countries} />
					</p>
					<p className={`rc-in ${HEAD}`} style={at(600)}>
						countries, {plural(p.languages, "language")}.
					</p>
					<ul className="mt-6 grid grid-cols-2 gap-2.5">
						{p.stamps.map((s, i) => (
							<li
								key={s.code}
								className="rc-pop rounded-lg border-2 border-dashed px-3 py-2"
								style={at(1100 + i * 160, {
									borderColor: i % 2 ? "var(--accent2)" : "var(--accent)",
									transform: `rotate(${[-4, 3, -2, 5, -5, 2][i]}deg)`,
								})}
							>
								<span className="block truncate text-sm font-black tracking-wide uppercase">
									{region(s.code)}
								</span>
								<span className="text-xs font-bold opacity-70">{plural(s.count, "title")}</span>
							</li>
						))}
					</ul>
					{p.abroad && (
						<p className="rc-in mt-auto text-lg font-bold" style={at(2300)}>
							Most visited beyond the US{p.home && p.home !== "US" ? " and home" : ""}:{" "}
							{region(p.abroad.code)}, {plural(p.abroad.count, "title")}.
						</p>
					)}
				</>,
			)
		}
		case "runtime": {
			const { short, long } = c.fact
			return slide(
				"acid",
				<>
					<p className={`rc-in ${HEAD}`} style={at(100)}>
						Shortest and longest
					</p>
					{[short, long].map((x, i) => (
						<div
							key={x.key}
							className={`rc-in flex items-center gap-4 ${i ? "mt-6" : "mt-8"}`}
							style={at(500 + i * 900)}
						>
							<Art title={t(x.key)} w={96} className="" />
							<p className="min-w-0">
								<span className={`block text-[clamp(2.5rem,12vw,3.75rem)] ${BIG}`}>
									{length(x.minutes)}
								</span>
								<span className="text-lg leading-tight font-bold">{t(x.key)?.title}</span>
							</p>
						</div>
					))}
					<div className="mt-auto mb-2 flex flex-col gap-2" aria-hidden>
						{[short, long].map((x, i) => (
							<span
								key={x.key}
								className="rc-in block h-3 rounded-full"
								style={at(1600 + i * 300, {
									width: `${Math.max(3, (x.minutes / long.minutes) * 100)}%`,
									background: i
										? "var(--accent)"
										: "color-mix(in srgb, var(--fg) 45%, transparent)",
								})}
							/>
						))}
					</div>
				</>,
			)
		}
		case "personality": {
			const p = c.fact
			const name =
				p.label === "compass"
					? `${w.owner ? "Your" : "Their"} own compass`
					: PERSONALITY[p.label].name
			const peak = p.dist.indexOf(Math.max(...p.dist))
			return slide(
				"neon",
				<>
					<p className="rc-in text-xl font-bold" style={at(100)}>
						{w.Your} score personality
					</p>
					<p
						className={`rc-pop mt-3 ${name.length > 14 ? "text-[clamp(2.75rem,13vw,4.75rem)]" : "text-[clamp(3.5rem,17vw,6rem)]"} ${BIG}`}
						style={at(300)}
					>
						{name}
					</p>
					<p className="rc-in mt-4 max-w-xs text-xl font-bold" style={at(900)}>
						{PERSONALITY[p.label].line(w, p.signed, p.spread)}
					</p>
					<div className="mt-auto mb-2">
						<Bars
							values={p.dist}
							labels={p.dist.map((_, i) => String(i + 1))}
							peak={peak}
							delay={1200}
							height="h-40"
							solid
						/>
					</div>
					<p className="rc-in text-sm font-bold opacity-80" style={at(2000)}>
						{w.Your} scores, 1 to 10. {p.tens ? `${plural(p.tens, "perfect 10")}.` : "Not one 10."}
					</p>
				</>,
				true,
			)
		}
		case "critics": {
			const k = c.fact
			const ex = k.example
			const box = (label: string, value: string, of: string, strong: boolean) => (
				<p
					className="min-w-0 rounded-2xl p-3"
					style={
						strong
							? { background: "var(--fg)", color: "var(--bg)" }
							: { background: "color-mix(in srgb, var(--fg) 12%, transparent)" }
					}
				>
					<span className="block truncate text-sm font-bold opacity-80">{label}</span>
					<span className={`text-[2.25rem] ${BIG}`}>{value}</span>
					<span className="text-sm font-bold opacity-70"> / {of}</span>
				</p>
			)
			return slide(
				"ember",
				<>
					<p className="rc-in text-xl font-bold" style={at(100)}>
						When critics and audiences split
					</p>
					<p className={`rc-pop mt-3 text-[clamp(3rem,15vw,5rem)] ${BIG}`} style={at(300)}>
						{w.You} side{w.s} with the {k.side === "critics" ? "critics" : "audience"}.
					</p>
					<p className="rc-in mt-4 max-w-xs text-xl font-bold" style={at(1000)}>
						{k.agree} of {k.of} times, when they were 15+ points apart.
					</p>
					<div className="mt-auto flex items-end gap-4">
						<Art
							title={t(ex.key)}
							w={92}
							className="rc-slide"
							style={at(1500, { "--r": "-4deg" } as CSSProperties)}
						/>
						<p className="rc-in min-w-0 pb-1 text-lg font-bold" style={at(1700)}>
							Like {t(ex.key)?.title}.
						</p>
					</div>
					<div className="rc-in mt-4 grid grid-cols-3 gap-2" style={at(2000)}>
						{box("Critics", String(ex.critics), "100", k.side === "critics")}
						{box("Audiences", String(ex.audience), "100", k.side === "audience")}
						{box(w.owner ? "You" : `@${ctx.handle}`, String(ex.mine), "10", false)}
					</div>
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
					<p className="rc-in text-xl font-bold" style={at(100)}>
						{w.Your} hottest take
					</p>
					<div className="mt-5 flex justify-center">
						<Art
							title={t(h.key)}
							w={170}
							className="rc-pop"
							style={at(300, { transform: "rotate(3deg)" })}
						/>
					</div>
					<p className={`rc-in mt-6 text-[clamp(1.75rem,8vw,2.6rem)] ${BIG}`} style={at(1000)}>
						{low ? "Everyone loved it." : "Everyone shrugged."}
					</p>
					<p className={`rc-pop text-[clamp(2.25rem,11vw,3.5rem)] ${BIG}`} style={at(1600)}>
						{low ? `${w.You} didn't.` : `${w.You} loved it.`}
					</p>
					<div className="rc-in mt-auto grid grid-cols-2 gap-3" style={at(2200)}>
						<p
							className="rounded-2xl p-3"
							style={{ background: "color-mix(in srgb, var(--fg) 12%, transparent)" }}
						>
							<span className="block text-sm font-bold opacity-80">Everyone</span>
							<span className={`text-[2.75rem] ${BIG}`}>{h.everyone}</span>
							<span className="font-bold opacity-70"> / 100</span>
						</p>
						<p
							className="min-w-0 rounded-2xl p-3"
							style={{ background: "var(--fg)", color: "var(--bg)" }}
						>
							<span className="block truncate text-sm font-bold opacity-80">
								{w.owner ? "You" : `@${ctx.handle}`}
							</span>
							<span className={`text-[2.75rem] ${BIG}`}>{h.mine}</span>
							<span className="font-bold opacity-70"> / 10</span>
						</p>
					</div>
				</>,
				true,
			)
		}
		case "gem":
			return slide(
				"royal",
				<>
					<p className="rc-in text-xl font-bold" style={at(100)}>
						{w.Your} hidden gem
					</p>
					<div className="relative mt-6 flex justify-center">
						<span
							aria-hidden
							className="rc-pop absolute top-1/2 left-1/2 size-64 -translate-x-1/2 -translate-y-1/2 rounded-full blur-2xl"
							style={at(200, { background: "var(--accent)", opacity: 0.45 })}
						/>
						<Art title={t(c.fact.key)} w={180} className="rc-pop relative" style={at(400)} />
					</div>
					<p className={`rc-in mt-8 text-[clamp(1.6rem,7.5vw,2.4rem)] ${BIG}`} style={at(1200)}>
						Only <Count to={c.fact.votes} delay={1300} /> people on IMDb have rated it.
					</p>
					<p className={`rc-pop mt-3 text-[clamp(2.25rem,11vw,3.5rem)] ${BIG}`} style={at(2400)}>
						{w.owner ? "You gave" : "They gave"} it a {c.fact.score}.
					</p>
				</>,
			)
		case "timing": {
			const { fast, slow } = c.fact
			const size = fast && slow ? 92 : 150
			return slide(
				"ice",
				<>
					<p className={`rc-in ${HEAD}`} style={at(100)}>
						Fast and slow
					</p>
					{fast && (
						<div
							className={`rc-in flex items-center gap-4 ${slow ? "mt-6" : "my-auto"}`}
							style={at(400)}
						>
							<Art title={t(fast.key)} w={size} className="" />
							<p className="min-w-0">
								<span className={`block text-[clamp(2.5rem,12vw,3.75rem)] ${BIG}`}>
									{fast.days === 0 ? "Day one" : plural(fast.days, "day")}
								</span>
								<span className="text-lg leading-tight font-bold">
									{fast.days === 0
										? `${w.You} saw ${t(fast.key)?.title} the day it came out.`
										: `That's how soon ${w.you} saw ${t(fast.key)?.title} after it came out.`}
								</span>
							</p>
						</div>
					)}
					{slow && (
						<div
							className={`rc-in flex items-center gap-4 ${fast ? "mt-8" : "my-auto"}`}
							style={at(fast ? 1600 : 400)}
						>
							<Art title={t(slow.key)} w={size} className="" />
							<p className="min-w-0">
								<span className={`block text-[clamp(2.5rem,12vw,3.75rem)] ${BIG}`}>
									{plural(slow.days, "day")}
								</span>
								<span className="text-lg leading-tight font-bold">
									{t(slow.key)?.title} waited on {w.your} Want to See. Then {w.you} gave it a{" "}
									{slow.score}.
								</span>
							</p>
						</div>
					)}
				</>,
				true,
			)
		}
		case "again": {
			const a = c.fact
			return slide(
				"rose",
				<>
					<p className="rc-in text-xl font-bold" style={at(100)}>
						Again!
					</p>
					<p className={`rc-in mt-2 ${HEAD}`} style={at(250)}>
						{w.You} came back to
					</p>
					<p className={`rc-pop text-[clamp(6rem,36vw,11rem)] ${BIG}`} style={at(400)}>
						<Count to={a.count} />
					</p>
					<p className={`rc-in ${HEAD}`} style={at(650)}>
						{a.count === 1 ? "title" : "titles"} this year.
					</p>
					<div className="mt-auto flex items-end gap-4">
						<span className="relative">
							<Art
								title={t(a.top.key)}
								w={120}
								className="rc-slide"
								style={at(1200, { "--r": "-4deg" } as CSSProperties)}
							/>
							<span
								className={`rc-pop absolute -right-3 -bottom-3 grid size-14 place-items-center rounded-full text-2xl ${BIG}`}
								style={at(1600, { background: "var(--accent)", color: "var(--bg)" })}
							>
								×{a.top.times}
							</span>
						</span>
						<p className="rc-in pb-2 text-lg font-bold" style={at(1800)}>
							{a.top.key.startsWith("show:")
								? `${t(a.top.key)?.title}: the same episode on ${a.top.times} different days.`
								: `${t(a.top.key)?.title}, watched on ${a.top.times} different days.`}
						</p>
					</div>
				</>,
			)
		}
		case "centurion":
			return slide(
				"royal",
				<>
					<p className={`rc-in ${HEAD}`} style={at(150)}>
						Centurion
					</p>
					<p className={`rc-pop mt-2 text-[clamp(6rem,36vw,11rem)] ${BIG}`} style={at(400)}>
						<Count to={c.fact.episodes} />
					</p>
					<p className="rc-in text-xl font-bold" style={at(800)}>
						episodes long, and {w.you} finished it this year.
					</p>
					<div className="mt-auto flex items-end gap-4">
						<Art
							title={t(c.fact.key)}
							w={120}
							className="rc-slide"
							style={at(1300, { "--r": "4deg" } as CSSProperties)}
						/>
						<p className="rc-in pb-2 text-lg font-bold" style={at(1600)}>
							{t(c.fact.key)?.title}, every last episode of it.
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
					<div className="relative mt-6 flex justify-center">
						<Art
							title={t(c.fact.key)}
							w={200}
							className="rc-pop"
							style={at(400, { transform: "rotate(-3deg)" })}
						/>
						<span
							className={`rc-pop absolute -right-1 -bottom-4 grid size-24 place-items-center rounded-full text-5xl ${BIG}`}
							style={at(1300, { background: "var(--fg)", color: "var(--bg)" })}
						>
							10
						</span>
					</div>
					<p className="rc-in mt-auto text-xl font-bold" style={at(1800)}>
						All year, one title got a perfect 10 from {w.owner ? "you" : `@${ctx.handle}`}:{" "}
						{t(c.fact.key)?.title}.
					</p>
				</>,
				true,
			)
	}
}
