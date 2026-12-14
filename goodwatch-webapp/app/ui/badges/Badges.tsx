import { Fragment, type ReactNode, useState, useEffect, useRef } from "react"
import { amountWords, progress } from "~/domain/badge-progress"
import { Link } from "@remix-run/react"
import { families } from "~/domain/badge-families"
import { PageTitle, SectionHeading } from "~/ui/heading"
import type { Card } from "~/server/badges/view"
import { BadgeMark, hues } from "./BadgeMark"
import { StepEffect } from "./StepEffect"
import { effectRarity } from "~/domain/badge-effects"
import { NewPill } from "~/ui/site-strip/SiteStrip"
function amount(c: Card, n: number) {
	if (!c.unit) return c.step ? "Earned" : "One step"
	return amountWords(c.unit, n)
}
function Detail({ item, fresh, close }: { item: Card; fresh: boolean; close: () => void }) {
	const panel = useRef<HTMLDivElement>(null)
	useEffect(() => {
		const el = panel.current
		if (el && el.getBoundingClientRect().bottom > window.innerHeight - 90)
			el.scrollIntoView({ block: "center", behavior: "instant" })
	}, [])
	const color = hues(item)[0]
	const next = item.steps[item.step]
	const current = Math.max(0, item.step - 1)
	return (
		<div
			id={"detail-" + item.index}
			ref={panel}
			className="isolate col-span-full my-2 overflow-hidden rounded-2xl border p-5 text-left sm:p-7"
			style={{ background: hues(item)[1] + "18", borderColor: color + "42" }}
		>
			{fresh && (
				// A New step gets a stage of its own above the text: the effect plays at the page's pixel sizes there
				// (up to 3x for Legendary) without covering the words.
				<div
					className="relative -mx-5 -mt-5 mb-4 grid h-52 place-items-center sm:-mx-7 sm:-mt-7 sm:h-60"
					style={{
						background: `radial-gradient(circle at 50% 55%, ${hues(item)[1]}38, transparent 65%)`,
					}}
				>
					<StepEffect rarity={effectRarity(item)} hue={hues(item)} fresh>
						<BadgeMark item={item} size={92} />
					</StepEffect>
				</div>
			)}
			<div className="flex items-start gap-4">
				{!fresh && <BadgeMark item={item} size={76} />}
				<div className="relative z-[3] grow">
					<SectionHeading as="h3" size="group">
						{item.name}
					</SectionHeading>
					<p className="mt-1 text-gray-200">{item.condition}</p>
					{next && item.have !== undefined && item.unit && (
						<p className="mt-1 text-sm" style={{ color }}>
							{item.have.toLocaleString("en-US")} of {amount(item, next.goal)}
						</p>
					)}
				</div>
				<button
					type="button"
					className="size-9 shrink-0 rounded-full bg-white/10 text-xl hover:bg-white/20"
					aria-label="Close badge"
					onClick={close}
				>
					×
				</button>
			</div>
			{!item.locked && (
				<>
					<ol className="my-5 flex flex-wrap gap-2">
						{item.steps.map(({ goal, rarity }, i) => (
							<li
								className="rounded-lg border border-white/10 px-3 py-2 text-sm"
								key={goal}
								style={i < item.step ? { color, background: color + "14" } : undefined}
							>
								<div>
									{i < item.step ? "✓ " : ""}
									{item.id === "time-still-here"
										? "Year " + goal
										: item.unit
											? amount(item, goal)
											: "Step 1"}
								</div>
								<div className="text-xs text-gray-400">{rarity}</div>
							</li>
						))}
					</ol>
					<p className="text-sm text-gray-300">
						{item.rarity[current]}
						{item.rarity[current]?.includes("members") ? " at this step" : ""}
					</p>
					{item.titles.length > 0 && (
						<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
							<strong>Earned with</strong>
							{item.titles.map((t) => (
								<Link className="underline underline-offset-4" key={t.href} to={t.href}>
									{t.name}
								</Link>
							))}
						</div>
					)}
					{item.following.length > 0 && (
						<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
							<strong>People you follow</strong>
							{item.following.map((handle) => (
								<Link
									className="underline underline-offset-4"
									key={handle}
									to={"/u/" + handle + "/badges"}
								>
									@{handle}
								</Link>
							))}
						</div>
					)}
				</>
			)}
		</div>
	)
}
/** Under a mark: the owner's current count (and the next step while there is one); a visitor's last step reached. */
function countLine(item: Card) {
	const { current, next } = progress(item)
	if (!item.unit) return item.step ? "Earned" : "Not earned"
	if (item.have === undefined || next == null) return amount(item, current)
	return current.toLocaleString("en-US") + " of " + amount(item, next)
}
export function Badges({
	cards,
	owner,
	initial,
	onOpen,
	intro,
}: {
	cards: Card[]
	owner: boolean
	/** A card above the badges (the owner's badge notice, when it waits on this tab). */
	intro?: ReactNode
	/** The badge to open first: a badge's own page (/u/:handle/badges/:badge). */
	initial?: string
	onOpen: (id: string, step: number) => void
}) {
	const first = initial ? cards.find((c) => c.id === initial) : undefined
	const [open, setOpen] = useState<number | null>(first?.index ?? null)
	// Whether the open badge had a New step when it was opened: its effect keeps looping while it stays open, even
	// after opening marks the step seen and the page data reloads.
	const [fresh, setFresh] = useState(!!first?.fresh)
	// Opening a badge's page opens its New step: it's seen now, and its effect plays while it stays open.
	const opened = useRef(false)
	useEffect(() => {
		if (opened.current || !first?.fresh) return
		opened.current = true
		onOpen(first.id, first.step)
	}, [first, onOpen])
	const total = cards.reduce((n, c) => n + c.fresh, 0)
	return (
		<main className="mx-auto max-w-6xl px-4 pb-24 pt-7 font-display text-white sm:px-7">
			<header className="flex items-center gap-3">
				<PageTitle className="text-3xl tracking-tight sm:text-4xl">Badges</PageTitle>
				{owner && total > 0 && <NewPill size="title">{total} new</NewPill>}
			</header>
			{intro}
			<details className="my-5 max-w-2xl text-sm text-gray-300">
				<summary className="cursor-pointer font-semibold text-teal-200">How badges count</summary>
				<p className="mt-2 leading-relaxed">
					Each title counts once, even if you change or remove a score. Exploring counts titles
					you’ve seen or scored. Imports and bulk scores earn steps quietly. Dates use UTC. Only you
					can see your progress. Rarity is measured among members active in the past 90 days.
				</p>
			</details>
			{!cards.length && (
				<p className="text-gray-300">
					{owner ? "No badges yet. Score titles and track Shows to start one." : "No badges yet."}
				</p>
			)}
			{Object.entries(families).map(([id, name]) => {
				const items = cards.filter((c) => c.family === id)
				if (!items.length) return null
				return (
					<section key={id} className="border-t border-white/10 py-6">
						<SectionHeading className="mb-5">{name}</SectionHeading>
						<div className="grid grid-flow-row-dense grid-cols-3 gap-x-1 gap-y-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7">
							{items.map((item) => {
								const active = item.index === open
								const shownStep = item.steps[item.step - 1] ?? item.steps[item.step]
								return (
									<Fragment key={item.id}>
										<button
											type="button"
											aria-expanded={active}
											aria-controls={active ? "detail-" + item.index : undefined}
											onClick={() => {
												setOpen(active ? null : item.index)
												setFresh(!active && item.fresh > 0)
												if (!active && item.fresh) onOpen(item.id, item.step)
											}}
											className={
												"relative flex min-w-0 flex-col items-center rounded-2xl px-1 py-3 text-center hover:bg-white/5 focus-visible:outline-2 " +
												(active ? "bg-white/10" : "")
											}
										>
											<BadgeMark item={item} />
											{item.fresh > 0 && (
												<span
													className="absolute top-1 rounded-full px-2 py-0.5 text-xs font-bold text-slate-950"
													style={{ background: hues(item)[0] }}
												>
													New
												</span>
											)}
											<span className="mt-2.5 text-sm font-semibold leading-tight text-balance sm:text-base">
												{item.name}
											</span>
											<span className="mt-1 text-xs text-gray-300">{countLine(item)}</span>
											{shownStep && (
												<span
													className="mt-1 text-xs"
													style={{ color: item.step ? hues(item)[0] : "#9ca3af" }}
												>
													{shownStep.rarity}
												</span>
											)}
										</button>
										{active && <Detail item={item} fresh={fresh} close={() => setOpen(null)} />}
									</Fragment>
								)
							})}
						</div>
					</section>
				)
			})}
		</main>
	)
}
