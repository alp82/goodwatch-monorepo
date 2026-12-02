// PROTOTYPE (start page, round 1) - throwaway, never merge.
// The one floating switcher: fuchsia, bottom center (above the phone dock), obviously not part of the design.
// ‹ key — name › cycles the variants (and today's page, "live"); the arrow keys do the same unless you are typing
// or a control took the key. Guest | Member goes through the harness's /__preview and comes back to the same
// variant. The dot opens a readout: the variant's notes, the seed, and whatever the variant reports through
// `useProtoState`. Hidden in production builds.
import { useLocation, useNavigation, useSearchParams } from "@remix-run/react"
import { useCallback, useEffect, useState } from "react"
import { useReportedState } from "./proto-state"
import { LIVE, SWITCHER_KEYS, variantOf } from "./registry"

const typing = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	Boolean(target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']"))

const READOUT_KEY = "gw-start-proto-readout"

export function PrototypeSwitcher({
	current,
	member,
	seed,
}: {
	/** The variant on show: a registered key or "live". */
	current: string
	member: boolean
	/** The deal's seed: kept in the address while switching, so every variant shows the same sparks. */
	seed?: string
}) {
	const [params, setParams] = useSearchParams()
	const location = useLocation()
	const navigation = useNavigation()
	const reported = useReportedState()
	const [open, setOpen] = useState(false)
	useEffect(() => {
		try {
			setOpen(window.sessionStorage.getItem(READOUT_KEY) === "1")
		} catch {}
	}, [])
	const toggle = () =>
		setOpen((was) => {
			try {
				window.sessionStorage.setItem(READOUT_KEY, was ? "0" : "1")
			} catch {}
			return !was
		})

	const go = useCallback(
		(step: number) => {
			const keys = SWITCHER_KEYS
			const at = Math.max(0, keys.indexOf(current))
			const next = new URLSearchParams(params)
			next.set("variant", keys[(at + step + keys.length) % keys.length])
			if (seed) next.set("seed", seed)
			setParams(next, { replace: true, preventScrollReset: true })
		},
		[current, params, seed, setParams],
	)

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
				return
			if (typing(event.target)) return
			if (event.key === "ArrowLeft") go(-1)
			if (event.key === "ArrowRight") go(1)
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [go])

	if (process.env.NODE_ENV === "production") return null

	const variant = variantOf(current)
	const name = current === LIVE ? "Today's page" : (variant?.name ?? current)
	const notes = current === LIVE ? "The start page as it is on main." : (variant?.notes ?? "")
	/** A full navigation: the cookie changes who the server renders for. */
	const view = (asMember: boolean) => {
		if (asMember === member) return
		const here = new URLSearchParams(params)
		here.set("variant", current)
		if (seed) here.set("seed", seed)
		const back = `${location.pathname}?${here}`
		window.location.assign(`/__preview?${asMember ? "" : "off&"}to=${encodeURIComponent(back)}`)
	}
	const rows: [string, string][] = [
		["viewer", member ? "member" : "guest"],
		...(seed ? ([["seed", seed]] as [string, string][]) : []),
		...Object.entries(reported).map(([key, value]): [string, string] => [key, String(value)]),
	]
	const side = "rounded-full px-2.5 py-1 leading-none transition-colors hover:bg-white/20 active:bg-white/30"

	return (
		<div
			data-proto-switcher
			className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-dock-height,76px)+34px)] z-[70] flex flex-col items-center gap-2 px-2 lg:bottom-4"
		>
			{open && (
				<div
					data-proto-readout
					className="pointer-events-auto w-[min(26rem,100%)] rounded-2xl bg-fuchsia-950/95 p-3 text-xs text-fuchsia-50 shadow-2xl ring-2 ring-fuchsia-400"
				>
					<p className="font-semibold">
						{current} — {name}
					</p>
					{notes && <p className="mt-1 text-fuchsia-200">{notes}</p>}
					<dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono">
						{rows.map(([key, value]) => (
							<div key={key} className="contents">
								<dt className="text-fuchsia-300">{key}</dt>
								<dd className="truncate">{value}</dd>
							</div>
						))}
					</dl>
				</div>
			)}
			<div
				className={`pointer-events-auto flex max-w-full items-center gap-0.5 rounded-full bg-fuchsia-600 p-1 text-sm font-semibold text-white shadow-2xl ring-2 ring-fuchsia-300 ${
					navigation.state === "loading" ? "opacity-80" : ""
				}`}
			>
				<button type="button" onClick={() => go(-1)} className={side} aria-label="Previous variant">
					‹
				</button>
				<span data-proto-current={current} className="min-w-0 truncate px-1 text-center sm:min-w-40">
					{current} — {name}
				</span>
				<button type="button" onClick={() => go(1)} className={side} aria-label="Next variant">
					›
				</button>
				<span aria-hidden className="mx-0.5 h-4 w-px bg-white/30" />
				<span className="flex rounded-full bg-fuchsia-900/60 p-0.5 text-xs">
					{([false, true] as const).map((asMember) => (
						<button
							key={String(asMember)}
							type="button"
							onClick={() => view(asMember)}
							aria-pressed={member === asMember}
							className={`rounded-full px-2 py-1 leading-none transition-colors ${
								member === asMember ? "bg-white text-fuchsia-800" : "hover:bg-white/20"
							}`}
						>
							{asMember ? "Member" : "Guest"}
						</button>
					))}
				</span>
				<button
					type="button"
					onClick={toggle}
					aria-expanded={open}
					aria-label="Prototype state"
					className={`${side} ${open ? "bg-white/25" : ""}`}
				>
					{open ? "×" : "i"}
				</button>
			</div>
		</div>
	)
}
