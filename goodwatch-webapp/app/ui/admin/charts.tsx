// The admin pages' charts: plain SVG drawn at the panel's real width, with a marker line and a tooltip under the
// pointer. Every chart also has its numbers as a table for screen readers.
import { type PointerEvent, useEffect, useRef, useState } from "react"
import { count, longDay, shortDay } from "./days"

/** Checked on the panel color for color-blind readers, in this order. */
export const COLOR = { blue: "#338ced", orange: "#e76624", teal: "#00a888", gray: "#6b7688" }
const LEFT = 40
const RIGHT = 6
const TOP = 8
const BOTTOM = 22

export interface Line {
	label: string
	color: string
	/** One value a day, the last one today. */
	values: number[]
}

function useWidth() {
	const ref = useRef<HTMLDivElement>(null)
	const [width, setWidth] = useState(640)
	useEffect(() => {
		if (!ref.current) return
		const observer = new ResizeObserver(([entry]) =>
			setWidth(Math.max(160, Math.round(entry.contentRect.width))),
		)
		observer.observe(ref.current)
		return () => observer.disconnect()
	}, [])
	return [ref, width] as const
}

/** The first round number at or above the highest value whose half is also whole. */
const ceiling = (max: number) => {
	if (max <= 2) return 2
	const power = 10 ** Math.floor(Math.log10(max))
	return ([1, 2, 4, 6, 8, 10].find((s) => s * power >= max && (s * power) % 2 === 0) ?? 10) * power
}
const column = (x: number, y: number, w: number, h: number, r: number) =>
	`M${x},${y + h}V${y + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${y + h}Z`

export function Legend({ lines }: { lines: Pick<Line, "label" | "color">[] }) {
	return (
		<ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-300">
			{lines.map((line) => (
				<li key={line.label} className="flex items-center gap-1.5">
					<span className="size-2.5 rounded-sm" style={{ background: line.color }} />
					{line.label}
				</li>
			))}
		</ul>
	)
}

/** Columns (stacked) for what adds up over days, lines for how many there are on a day. */
export function DayChart({
	lines,
	kind,
	today,
	height = 220,
}: {
	lines: Line[]
	kind: "columns" | "lines"
	today: number
	height?: number
}) {
	const [ref, width] = useWidth()
	const [hover, setHover] = useState<number | null>(null)
	const length = lines[0].values.length
	// A year of daily columns is too thin to read: whole weeks instead.
	const size = kind === "columns" && length > 120 ? 7 : 1
	const n = Math.ceil(length / size)
	const data = lines.map((line) =>
		Array.from({ length: n }, (_, i) => {
			const from = length - (n - i) * size
			return line.values.slice(Math.max(0, from), from + size).reduce((a, b) => a + b, 0)
		}),
	)
	const days = Array.from({ length: n }, (_, i) => today - (n - 1 - i) * size)
	const innerWidth = width - LEFT - RIGHT
	const innerHeight = height - TOP - BOTTOM
	const slot = innerWidth / n
	const x = (i: number) => LEFT + slot * (i + 0.5)
	const tops =
		kind === "columns" ? days.map((_, i) => data.reduce((s, d) => s + d[i], 0)) : data.flat()
	const max = ceiling(Math.max(...tops))
	const y = (value: number) => TOP + innerHeight * (1 - value / max)
	const barWidth = Math.min(24, Math.max(1.5, slot - 2))
	const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerWidth / 80))))
	const move = (event: PointerEvent<HTMLDivElement>) => {
		const left = event.currentTarget.getBoundingClientRect().left
		const i = Math.floor((event.clientX - left - LEFT) / slot)
		setHover(Math.max(0, Math.min(n - 1, i)))
	}
	const name = (day: number) => (size === 1 ? longDay(day) : `Week to ${longDay(day)}`)
	return (
		<div
			ref={ref}
			className="relative min-w-0 touch-pan-y"
			onPointerMove={move}
			onPointerLeave={() => setHover(null)}
		>
			<svg width={width} height={height} aria-hidden="true" className="block max-w-full">
				{[0, max / 2, max].map((tick) => (
					<g key={tick}>
						<line
							x1={LEFT}
							x2={width - RIGHT}
							y1={y(tick)}
							y2={y(tick)}
							stroke="rgb(255 255 255 / 0.09)"
						/>
						<text x={LEFT - 8} y={y(tick) + 4} textAnchor="end" fontSize="11" fill="#9ca3af">
							{tick >= 10_000 ? `${tick / 1000}K` : count(tick)}
						</text>
					</g>
				))}
				{hover !== null && (
					<line
						x1={x(hover)}
						x2={x(hover)}
						y1={TOP}
						y2={TOP + innerHeight}
						stroke="rgb(255 255 255 / 0.35)"
					/>
				)}
				{kind === "columns"
					? days.flatMap((day, i) => {
							let base = 0
							return lines.map((line, k) => {
								const value = data[k][i]
								if (!value) return null
								const tall = (value / max) * innerHeight
								const gap = base ? 1.5 : 0
								const last = data.slice(k + 1).every((d) => !d[i])
								base += value
								return (
									<path
										key={`${day}-${line.label}`}
										fill={line.color}
										d={column(
											x(i) - barWidth / 2,
											y(base),
											barWidth,
											Math.max(1, tall - gap),
											last ? Math.min(3, barWidth / 2, tall) : 0,
										)}
									/>
								)
							})
						})
					: lines.map((line, k) => {
							const path = data[k].map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("")
							return (
								<g key={line.label}>
									{lines.length === 1 && (
										<path
											d={`${path}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`}
											fill={line.color}
											opacity="0.12"
										/>
									)}
									<path
										d={path}
										fill="none"
										stroke={line.color}
										strokeWidth="2"
										strokeLinejoin="round"
									/>
									{hover !== null && (
										<circle
											cx={x(hover)}
											cy={y(data[k][hover])}
											r="4.5"
											fill={line.color}
											stroke="#111827"
											strokeWidth="2"
										/>
									)}
								</g>
							)
						})}
				{days.map((day, i) =>
					(n - 1 - i) % every === 0 && x(i) > LEFT + 14 ? (
						<text
							key={day}
							x={Math.min(x(i), width - 20)}
							y={height - 5}
							textAnchor="middle"
							fontSize="11"
							fill="#9ca3af"
						>
							{shortDay(day)}
						</text>
					) : null,
				)}
			</svg>
			{hover !== null && (
				<div
					className="pointer-events-none absolute top-0 z-20 w-max max-w-60 rounded-lg bg-gray-950/95 px-3 py-2 text-xs text-gray-400 ring-1 ring-white/15"
					style={x(hover) > width / 2 ? { right: width - x(hover) + 10 } : { left: x(hover) + 10 }}
				>
					<p className="mb-1 font-semibold text-white">{name(days[hover])}</p>
					{lines.map((line, k) => (
						<p key={line.label} className="flex items-center gap-2">
							<span className="size-2 rounded-sm" style={{ background: line.color }} />
							{line.label}
							<span className="ml-auto pl-3 font-semibold tabular-nums text-white">
								{count(data[k][hover])}
							</span>
						</p>
					))}
				</div>
			)}
			<div className="sr-only">
				<table>
					<thead>
						<tr>
							<th>Day</th>
							{lines.map((line) => (
								<th key={line.label}>{line.label}</th>
							))}
						</tr>
					</thead>
					<tbody>
						{days.map((day, i) => (
							<tr key={day}>
								<th>{name(day)}</th>
								{lines.map((line, k) => (
									<td key={line.label}>{data[k][i]}</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</div>
	)
}

export function Spark({ values }: { values: number[] }) {
	const max = Math.max(1, ...values)
	const points = values.map(
		(v, i) => `${2 + (i / (values.length - 1)) * 92},${26 - Math.sqrt(v / max) * 24}`,
	)
	return (
		<svg width="96" height="28" aria-hidden="true" className="block">
			<polyline
				points={points.join(" ")}
				fill="none"
				stroke={COLOR.blue}
				strokeWidth="1.5"
				strokeLinejoin="round"
			/>
		</svg>
	)
}

/** Bars with their count; with `of`, also the share of it. */
export function BarList({ rows, of }: { rows: [string, number][]; of?: number }) {
	const max = of ?? Math.max(1, ...rows.map(([, n]) => n))
	return (
		<ul className="flex flex-col gap-2.5 text-sm">
			{rows.map(([label, n]) => (
				<li key={label}>
					<div className="mb-1 flex justify-between gap-3">
						<span className="min-w-0 truncate text-gray-300">{label}</span>
						<span className="shrink-0 tabular-nums text-white">
							{count(n)}
							{of !== undefined && (
								<span className="inline-block w-12 text-right text-gray-400">
									{of ? Math.round((n / of) * 100) : 0}%
								</span>
							)}
						</span>
					</div>
					<div className="h-1.5 rounded-full bg-white/[0.07]">
						<div
							className="h-full rounded-full"
							style={{ width: `${(n / max) * 100}%`, background: COLOR.blue }}
						/>
					</div>
				</li>
			))}
		</ul>
	)
}

/** A square's color: `share` from 0 (nothing) to 1. */
export const heat = (share: number) =>
	share <= 0
		? "rgb(255 255 255 / 0.05)"
		: `rgb(51 140 237 / ${(0.2 + 0.8 * Math.min(1, share)).toFixed(2)})`
