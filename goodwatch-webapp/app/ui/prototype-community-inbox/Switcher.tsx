// PROTOTYPE - throwaway. The one switcher for the inbox prototype: layout, how many members were involved this week,
// and which page (the inbox, its settings, the weekly email). Like the other community prototypes it also shows in
// production, because the owner tries it on goodwatch.app.
import { useSearchParams } from "@remix-run/react"
import { useEffect } from "react"
import { PEOPLE, type People } from "./data"

export type Page = "inbox" | "settings" | "email"
const PAGES: { key: Page; label: string }[] = [
	{ key: "inbox", label: "Inbox" },
	{ key: "settings", label: "Settings" },
	{ key: "email", label: "Email" },
]

export function Switcher({
	variants,
	variant,
	people,
	page,
}: {
	variants: Record<string, string>
	variant: string
	people: People
	page: Page
}) {
	const [params, setParams] = useSearchParams()
	const keys = Object.keys(variants)
	const set = (key: string, value: string) => {
		const p = new URLSearchParams(params)
		p.set(key, value)
		if (key === "variant") p.set("page", "inbox")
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
		`flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-full px-2 text-xs font-bold tabular-nums transition-colors ${on ? "bg-black text-white" : "text-neutral-600 hover:bg-neutral-200"}`
	return (
		<div className="fixed bottom-[88px] left-1/2 z-[60] flex w-[calc(100vw-24px)] max-w-max -translate-x-1/2 flex-col items-stretch gap-1 rounded-3xl bg-white p-1.5 text-sm font-semibold text-black shadow-2xl ring-2 ring-fuchsia-500 lg:bottom-6 lg:w-auto lg:flex-row lg:items-center lg:rounded-full">
			<div className="flex items-center justify-between gap-1">
				<button
					type="button"
					onClick={() => go(-1)}
					className="h-8 cursor-pointer rounded-full px-3 hover:bg-neutral-200"
					aria-label="Previous layout"
				>
					←
				</button>
				<span className="min-w-0 truncate text-center lg:min-w-52">{variants[variant]}</span>
				<button
					type="button"
					onClick={() => go(1)}
					className="h-8 cursor-pointer rounded-full px-3 hover:bg-neutral-200"
					aria-label="Next layout"
				>
					→
				</button>
			</div>
			<div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-neutral-200 px-1 max-lg:border-t max-lg:pt-1 lg:border-l lg:pl-3">
				<fieldset className="flex items-center gap-0.5">
					<legend className="sr-only">Members involved this week</legend>
					<span aria-hidden className="mr-1 text-xs font-semibold text-neutral-500">
						People
					</span>
					{PEOPLE.map((n) => (
						<label key={n} className={seg(people === n)}>
							<input
								type="radio"
								name="ib-people"
								className="sr-only"
								checked={people === n}
								onChange={() => set("people", String(n))}
							/>
							{n}
						</label>
					))}
				</fieldset>
				<fieldset className="flex items-center gap-0.5">
					<legend className="sr-only">Page</legend>
					{PAGES.map((p) => (
						<label key={p.key} className={seg(page === p.key)}>
							<input
								type="radio"
								name="ib-page"
								className="sr-only"
								checked={page === p.key}
								onChange={() => set("page", p.key)}
							/>
							{p.label}
						</label>
					))}
				</fieldset>
			</div>
		</div>
	)
}
