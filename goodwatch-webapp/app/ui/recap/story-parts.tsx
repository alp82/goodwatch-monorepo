// The year recap's story pieces, shared by its card slides: big type, numbers that count, posters, a card's shape.
import { type CSSProperties, type ReactNode, useEffect, useState } from "react"
import { PosterImg } from "~/ui/profile/parts"
import type { ThemeKey } from "~/ui/share-card/model"

export const BIG = "font-display font-black leading-[0.9] tracking-[-0.04em]"
export const HEAD = `text-[clamp(1.75rem,8vw,2.75rem)] ${BIG}`

export type RecapTitle = {
	key: string
	title: string
	year: number | null
	poster: string | null
	href: string
}

export const at = (ms: number, extra: CSSProperties = {}): CSSProperties =>
	({ "--d": `${ms}ms`, ...extra }) as CSSProperties

/** Counts from `from` to `to` once the card shows; the final number under reduced motion. */
export function Count({
	from = 0,
	to,
	ms = 1400,
	delay = 200,
	year = false,
}: {
	from?: number
	to: number
	ms?: number
	delay?: number
	year?: boolean
}) {
	const [n, setN] = useState(from)
	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			setN(to)
			return
		}
		let raf = 0
		const start = performance.now() + delay
		const tick = (now: number) => {
			const p = Math.min(1, Math.max(0, (now - start) / ms))
			setN(Math.round(from + (to - from) * (1 - (1 - p) ** 3)))
			if (p < 1) raf = requestAnimationFrame(tick)
		}
		raf = requestAnimationFrame(tick)
		return () => cancelAnimationFrame(raf)
	}, [from, to, ms, delay])
	return <span className="tabular-nums">{year ? String(n) : n.toLocaleString("en-US")}</span>
}

export function Art({
	title,
	w,
	style,
	className = "rc-in",
}: {
	title: RecapTitle | undefined
	w: number
	style?: CSSProperties
	className?: string
}) {
	if (!title) return null
	return (
		<span
			className={`block shrink-0 overflow-hidden rounded-xl shadow-2xl ring-1 shadow-black/50 ring-black/20 ${className}`}
			style={{ width: w, ...style }}
		>
			<PosterImg title={title} width={w} priority="high" />
		</span>
	)
}

export const region = (code: string) => {
	try {
		return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code
	} catch {
		return code
	}
}
export const list = (items: string[]) =>
	items.length <= 1
		? (items[0] ?? "")
		: `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`

/** One story card: its share-card theme, solid (accent ground) or dark, and what it shows. */
export type Slide = { key: string; theme: ThemeKey; solid?: boolean; body: ReactNode }
