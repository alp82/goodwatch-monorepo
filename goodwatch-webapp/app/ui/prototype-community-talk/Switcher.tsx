// PROTOTYPE - throwaway. The one switcher for the community talk prototype: layout, how many members are involved,
// and whether you've seen the show. Unlike ~/ui/prototype/PrototypeSwitcher it also shows in production, because
// the owner tries this prototype on goodwatch.app.
import { useSearchParams } from "@remix-run/react"
import { useEffect } from "react"
import { CROWDS, type Crowd } from "./data"

export function Switcher({
	variants,
	variant,
	crowd,
	seen,
}: {
	variants: Record<string, string>
	variant: string
	crowd: Crowd
	seen: boolean
}) {
	const [params, setParams] = useSearchParams()
	const keys = Object.keys(variants)
	const set = (key: string, value: string) => {
		const p = new URLSearchParams(params)
		p.set(key, value)
		setParams(p, { replace: true, preventScrollReset: true })
	}
	const go = (step: number) =>
		set("variant", keys[(keys.indexOf(variant) + step + keys.length) % keys.length])
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const t = e.target as HTMLElement
			if (t.closest("input, textarea, [contenteditable]")) return
			if (e.key === "ArrowLeft") go(-1)
			if (e.key === "ArrowRight") go(1)
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	})
	const seg = (on: boolean) =>
		`h-7 min-w-7 cursor-pointer rounded-full px-2 text-xs font-bold tabular-nums transition-colors ${on ? "bg-black text-white" : "text-neutral-600 hover:bg-neutral-200"}`
	return (
		<div className="fixed bottom-[88px] left-1/2 z-[60] flex w-[calc(100vw-24px)] max-w-max -translate-x-1/2 flex-col items-stretch gap-1 rounded-3xl bg-white p-1.5 text-sm font-semibold text-black shadow-2xl ring-2 ring-fuchsia-500 sm:w-auto sm:flex-row sm:items-center sm:rounded-full lg:bottom-6">
			<div className="flex items-center justify-between gap-1">
				<button
					type="button"
					onClick={() => go(-1)}
					className="h-8 cursor-pointer rounded-full px-3 hover:bg-neutral-200"
					aria-label="Previous layout"
				>
					←
				</button>
				<span className="min-w-0 truncate text-center sm:min-w-56">{variants[variant]}</span>
				<button
					type="button"
					onClick={() => go(1)}
					className="h-8 cursor-pointer rounded-full px-3 hover:bg-neutral-200"
					aria-label="Next layout"
				>
					→
				</button>
			</div>
			<div className="flex items-center justify-center gap-3 border-neutral-200 px-1 max-sm:border-t max-sm:pt-1 sm:border-l sm:pl-3">
				<fieldset className="flex items-center gap-0.5">
					<legend className="sr-only">Members involved</legend>
					<span aria-hidden className="mr-1 text-xs font-semibold text-neutral-500">
						People
					</span>
					{CROWDS.map((c) => (
						<label key={c} className={`${seg(crowd === c)} flex items-center justify-center`}>
							<input
								type="radio"
								name="ct-people"
								className="sr-only"
								checked={crowd === c}
								onChange={() => set("people", String(c))}
							/>
							{c}
						</label>
					))}
				</fieldset>
				<label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-neutral-600">
					<input
						type="checkbox"
						className="accent-fuchsia-600"
						checked={seen}
						onChange={(e) => set("seen", e.target.checked ? "1" : "0")}
					/>
					I've seen it
				</label>
			</div>
		</div>
	)
}
