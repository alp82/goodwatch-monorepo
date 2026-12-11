// PROTOTYPE - throwaway. The one switcher for the growth prototype: which artifact (← →, arrow keys), its layout, how
// many people are involved, the match result on the reveal, and notes. Shown in production too: the owner tests there.
import { useSearchParams } from "@remix-run/react"
import { useEffect, useState } from "react"
import { PEOPLE, type People, RESULT_LABELS, type ResultKey } from "./data"

export interface View {
	label: string
	layouts: Record<string, string>
	/** What the People count means on this view. */
	people: string
	notes: string[]
}

export function Switcher({
	views,
	current,
	layout,
	people,
	result,
}: {
	views: Record<string, View>
	current: string
	layout: string
	people: People
	result: ResultKey
}) {
	const [params, setParams] = useSearchParams()
	const [showNotes, setShowNotes] = useState(false)
	const keys = Object.keys(views)
	const index = keys.indexOf(current)
	const view = views[current]
	const set = (key: string, value: string | null) => {
		const p = new URLSearchParams(params)
		if (value == null) p.delete(key)
		else p.set(key, value)
		setParams(p, { replace: true, preventScrollReset: true })
	}
	const go = (step: number) => {
		const p = new URLSearchParams(params)
		p.set("v", keys[(index + step + keys.length) % keys.length])
		p.delete("layout")
		setParams(p, { replace: true })
	}
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return
			if (e.key === "ArrowLeft") go(-1)
			if (e.key === "ArrowRight") go(1)
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	})
	const seg = (on: boolean) =>
		`rounded-full px-2.5 py-1 whitespace-nowrap transition-colors ${on ? "bg-black text-white" : "text-neutral-600 hover:bg-neutral-200"}`
	const layouts = Object.entries(view.layouts)
	return (
		<div className="fixed inset-x-2 bottom-28 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 lg:bottom-3">
			<div
				className={`w-full max-w-md origin-bottom rounded-2xl bg-white p-4 text-sm text-gray-800 shadow-2xl ring-2 ring-fuchsia-500 transition-[opacity,transform] duration-200 ${
					showNotes
						? "scale-100 opacity-100"
						: "pointer-events-none absolute bottom-full scale-95 opacity-0"
				}`}
			>
				<p className="font-bold text-black">{view.label}</p>
				<ul className="mt-2 list-disc space-y-1 pl-4">
					<li>People: {view.people}</li>
					{view.notes.map((n) => (
						<li key={n}>{n}</li>
					))}
					<li>Titles are real; every member, count and score is invented. Nothing is saved.</li>
				</ul>
			</div>
			<div className="flex w-full max-w-[min(100%,60rem)] flex-wrap items-center justify-center gap-x-2 gap-y-1.5 rounded-2xl bg-white px-2 py-1.5 text-sm font-semibold text-black shadow-2xl ring-2 ring-fuchsia-500 sm:w-auto">
				<div className="flex items-center">
					<button
						type="button"
						onClick={() => go(-1)}
						className="rounded-full px-3 py-1.5 hover:bg-neutral-200"
						aria-label="Previous card"
					>
						←
					</button>
					<span className="min-w-56 text-center">
						<span className="text-neutral-500 tabular-nums">
							{index + 1}/{keys.length}
						</span>{" "}
						{view.label}
					</span>
					<button
						type="button"
						onClick={() => go(1)}
						className="rounded-full px-3 py-1.5 hover:bg-neutral-200"
						aria-label="Next card"
					>
						→
					</button>
				</div>
				{layouts.length > 1 && (
					<fieldset
						aria-label="Layout"
						className="flex items-center gap-0.5 rounded-full bg-neutral-100 p-0.5"
					>
						{layouts.map(([k, label]) => (
							<button
								key={k}
								type="button"
								aria-pressed={k === layout}
								onClick={() => set("layout", k)}
								className={seg(k === layout)}
							>
								{label}
							</button>
						))}
					</fieldset>
				)}
				<fieldset
					aria-label="People involved"
					className="flex items-center gap-0.5 rounded-full bg-neutral-100 p-0.5"
				>
					<span className="pr-1 pl-2 text-xs text-neutral-500">People</span>
					{PEOPLE.map((n) => (
						<button
							key={n}
							type="button"
							aria-pressed={n === people}
							onClick={() => set("people", String(n))}
							className={seg(n === people)}
						>
							{n}
						</button>
					))}
				</fieldset>
				{current === "twins-reveal" && (
					<fieldset
						aria-label="Match result"
						className="flex items-center gap-0.5 rounded-full bg-neutral-100 p-0.5"
					>
						{(Object.keys(RESULT_LABELS) as ResultKey[]).map((k) => (
							<button
								key={k}
								type="button"
								aria-pressed={k === result}
								onClick={() => set("result", k)}
								className={seg(k === result)}
							>
								{RESULT_LABELS[k]}
							</button>
						))}
					</fieldset>
				)}
				<button
					type="button"
					aria-expanded={showNotes}
					onClick={() => setShowNotes(!showNotes)}
					className={`rounded-full px-3 py-1 transition-colors ${showNotes ? "bg-fuchsia-100 text-fuchsia-800" : "hover:bg-neutral-200"}`}
				>
					Notes
				</button>
			</div>
		</div>
	)
}
