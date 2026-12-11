// PROTOTYPE - throwaway. The one switcher for the community activity prototype: placement (← →, arrow keys), how many
// people are involved, and the notes for the current placement. Shown in production too: the owner tests on the site.
import { useSearchParams } from "@remix-run/react"
import { useEffect, useState } from "react"
import { PEOPLE, type People, peopleLabel } from "./data"

export function Switcher({
	variants,
	notes,
	current,
	people,
}: {
	variants: Record<string, string>
	notes: Record<string, string[]>
	current: string
	people: People
}) {
	const [params, setParams] = useSearchParams()
	const [showNotes, setShowNotes] = useState(false)
	const keys = Object.keys(variants)
	const index = keys.indexOf(current)
	const set = (key: string, value: string) => {
		const p = new URLSearchParams(params)
		p.set(key, value)
		setParams(p, { replace: true, preventScrollReset: true })
	}
	const go = (step: number) => set("v", keys[(index + step + keys.length) % keys.length])
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return
			if (e.key === "ArrowLeft") go(-1)
			if (e.key === "ArrowRight") go(1)
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	})
	return (
		<div className="fixed inset-x-2 bottom-28 z-[60] flex lg:bottom-3 flex-col items-center gap-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2">
			<div
				className={`w-full max-w-md origin-bottom rounded-2xl bg-white p-4 text-sm text-gray-800 shadow-2xl ring-2 ring-fuchsia-500 transition-[opacity,transform] duration-200 ${
					showNotes
						? "scale-100 opacity-100"
						: "pointer-events-none absolute bottom-full scale-95 opacity-0"
				}`}
			>
				<p className="font-bold text-black">{variants[current]}</p>
				<ul className="mt-2 list-disc space-y-1 pl-4">
					{(notes[current] ?? []).map((n) => (
						<li key={n}>{n}</li>
					))}
					<li>Titles are real; every member and their activity is invented for this prototype.</li>
				</ul>
			</div>
			<div className="flex w-full flex-wrap items-center justify-center gap-x-2 gap-y-1.5 rounded-2xl bg-white px-2 py-1.5 text-sm font-semibold text-black shadow-2xl ring-2 ring-fuchsia-500 sm:w-auto sm:flex-nowrap sm:rounded-full">
				<div className="flex items-center">
					<button
						type="button"
						onClick={() => go(-1)}
						className="rounded-full px-3 py-1.5 hover:bg-neutral-200"
						aria-label="Previous placement"
					>
						←
					</button>
					<span className="min-w-52 text-center">
						<span className="text-neutral-500 tabular-nums">
							{index + 1}/{keys.length}
						</span>{" "}
						{variants[current]}
					</span>
					<button
						type="button"
						onClick={() => go(1)}
						className="rounded-full px-3 py-1.5 hover:bg-neutral-200"
						aria-label="Next placement"
					>
						→
					</button>
				</div>
				<fieldset
					aria-label="People involved"
					className="flex items-center gap-0.5 rounded-full bg-neutral-100 p-0.5"
				>
					{PEOPLE.map((n) => (
						<button
							key={n}
							type="button"
							aria-pressed={n === people}
							onClick={() => set("people", String(n))}
							className={`rounded-full px-2.5 py-1 transition-colors ${n === people ? "bg-black text-white" : "text-neutral-600 hover:bg-neutral-200"}`}
						>
							{peopleLabel(n)}
						</button>
					))}
				</fieldset>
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
