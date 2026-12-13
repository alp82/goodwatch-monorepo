import { Fragment, useState, useEffect, useRef } from "react"
import { Link } from "@remix-run/react"
import { families } from "~/domain/badge-families"
import { PageTitle, SectionHeading } from "~/ui/heading"
import type { Card } from "~/server/badges/view"
import { BadgeMark, hues } from "./BadgeMark"
function amount(c: Card, n: number) {
	if (!c.unit) return c.step ? "Earned" : "One step"
	return (
		n.toLocaleString("en-US") +
		" " +
		(n === 1 ? c.unit.replace(/ies$/, "y").replace(/s$/, "") : c.unit)
	)
}
function Detail({ item, close }: { item: Card; close: () => void }) {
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
			className="col-span-full my-2 rounded-2xl border p-5 text-left sm:p-7"
			style={{ background: hues(item)[1] + "18", borderColor: color + "42" }}
		>
			<div className="flex items-start gap-4">
				<span className="hidden sm:block">
					<BadgeMark item={item} size={76} />
				</span>
				<div className="grow">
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
export function Badges({
	cards,
	owner,
	onOpen,
}: {
	cards: Card[]
	owner: boolean
	onOpen: (id: string, step: number) => void
}) {
	const [open, setOpen] = useState<number | null>(null)
	const earned = cards.filter((c) => c.step).length
	const fresh = cards.filter((c) => c.fresh)
	const total = fresh.reduce((n, c) => n + c.fresh, 0)
	const [filter, setFilter] = useState("all")
	const shown = cards.filter(
		(c) =>
			filter === "all" ||
			(filter === "earned"
				? c.step
				: filter === "new"
					? c.fresh || c.index === open
					: c.family === filter),
	)
	return (
		<main className="mx-auto max-w-6xl px-4 pb-24 pt-7 font-display text-white sm:px-7">
			<header className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<PageTitle className="text-3xl tracking-tight sm:text-4xl">Badges</PageTitle>
					<p className="mt-1 text-gray-300">
						{earned} of {cards.length} earned{" "}
						{owner && total > 0 && (
							<span className="text-teal-200">
								{" "}
								· {total} new {total === 1 ? "step" : "steps"}
							</span>
						)}
					</p>
				</div>
				<label className="flex items-center gap-3 text-sm text-gray-300">
					Show
					<select
						value={filter}
						onChange={(e) => {
							setFilter(e.target.value)
							setOpen(null)
						}}
						className="max-w-56 rounded-xl border border-white/15 bg-slate-900 px-4 py-2.5 text-white"
					>
						<option value="all">All badges</option>
						<option value="earned">Earned</option>
						{owner && (total > 0 || filter === "new") && <option value="new">New</option>}
						{Object.entries(families).map(([id, name]) => (
							<option key={id} value={id}>
								{name}
							</option>
						))}
					</select>
				</label>
			</header>
			<details className="my-5 max-w-2xl text-sm text-gray-300">
				<summary className="cursor-pointer font-semibold text-teal-200">How badges count</summary>
				<p className="mt-2 leading-relaxed">
					Each title counts once, even if you change or remove a score. Exploring counts titles
					you’ve seen or scored. Imports and bulk scores earn steps quietly. Dates use UTC. Only you
					can see your progress. Rarity is measured among members active in the past 90 days.
				</p>
			</details>
			{!shown.length && <p>No badges in this view yet.</p>}
			{Object.entries(families).map(([id, name]) => {
				const items = shown.filter((c) => c.family === id)
				if (!items.length) return null
				return (
					<section key={id} className="border-t border-white/10 py-6">
						<SectionHeading className="mb-5">
							{name}{" "}
							<span className="ml-1 text-sm font-normal text-gray-400">
								{items.filter((c) => c.step).length} / {items.length}
							</span>
						</SectionHeading>
						<div className="grid grid-flow-row-dense grid-cols-3 gap-x-1 gap-y-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7">
							{items.map((item) => {
								const active = item.index === open
								const reached = item.steps[item.step - 1]
								const next = item.steps[item.step]
								return (
									<Fragment key={item.id}>
										<button
											type="button"
											aria-expanded={active}
											aria-controls={active ? "detail-" + item.index : undefined}
											onClick={() => {
												setOpen(active ? null : item.index)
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
											{!item.locked && (
												<>
													<span className="mt-1 text-xs text-gray-300">
														{reached
															? amount(item, reached.goal)
															: item.have !== undefined && item.unit
																? item.have + " / " + amount(item, next.goal)
																: "Not earned"}
													</span>
													<span
														className="mt-1 text-xs"
														style={{ color: item.step ? hues(item)[0] : "#9ca3af" }}
													>
														{(reached ?? next).rarity}
													</span>
												</>
											)}
										</button>
										{active && <Detail item={item} close={() => setOpen(null)} />}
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
