// The Community Overview's shared pieces: a chapter's frame, faces small enough to sit on a poster, a grid that shows
// what fits, the score bars, the guests' join strips, and the rise chapters make as they scroll into view.
import { Link } from "@remix-run/react"
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react"
import { tastePath } from "~/domain/member-paths"
import type { Face } from "~/server/community/overview"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { vibe } from "~/ui/profile/parts"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { PANEL, SectionHead } from "~/ui/profile/taste/parts"
import { useAuthHref } from "~/utils/auth-href"

export const LIFT =
	"transition-transform duration-300 ease-out hover:-translate-y-1 focus-visible:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0"

const NO_FACE = { url: null, color: "amber" } as const
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect
const SCORE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

/**
 * Chapters below the window wait under `cov-wait` and rise in as they scroll into view. Anything already on screen,
 * and everything under reduced motion, stays as the server rendered it.
 */
export function useRise() {
	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
		const io = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (!e.isIntersecting) continue
					e.target.classList.remove("cov-wait")
					io.unobserve(e.target)
				}
			},
			{ rootMargin: "0px 0px -15% 0px" },
		)
		for (const el of document.querySelectorAll<HTMLElement>(".cov-rise")) {
			if (el.getBoundingClientRect().top < window.innerHeight * 0.9) continue
			el.classList.add("cov-wait")
			io.observe(el)
		}
		return () => io.disconnect()
	}, [])
}

/** One chapter: its amber kicker and sentence heading, then its picture. */
export function Chapter({
	id,
	kicker,
	lead,
	accent,
	tail,
	sub,
	children,
	className = "",
}: {
	id: string
	kicker: string
	lead: string
	accent: string
	tail?: string
	sub?: string
	children: ReactNode
	className?: string
}) {
	return (
		<section
			id={id}
			aria-labelledby={`${id}-h`}
			className={`cov-rise flex flex-col gap-8 sm:gap-10 ${className}`}
		>
			<SectionHead
				id={`${id}-h`}
				eyebrow={kicker}
				lead={lead}
				accent={accent}
				tail={tail}
				sub={sub}
			/>
			{children}
		</section>
	)
}

/** A member's face, smaller than the smallest ProfileAvatar, ringed so it sits on a poster. */
export function MiniFace({ face, size = "sm" }: { face: Face; size?: "xs" | "sm" }) {
	return (
		<span
			className={`block rounded-full ${size === "xs" ? "[&>*]:size-5! [&>*]:text-[10px]!" : "[&>*]:size-5! [&>*]:text-[10px]! sm:[&>*]:size-6! sm:[&>*]:text-[11px]!"} [&>*]:ring-[1.5px]! [&>*]:ring-gray-950/90!`}
		>
			<ProfileAvatar size="xs" handle={face.handle} avatar={face.avatar ?? NO_FACE} />
		</span>
	)
}

/**
 * Who watched or loved a title: their faces overlapping, "+N" past `max` (`members` counts the faces not sent too).
 * Faces link to their profiles unless they sit on a link already.
 */
export function Faces({
	faces,
	members,
	max,
	label,
	still = false,
}: {
	faces: Face[]
	members: number
	max: number
	label?: string
	still?: boolean
}) {
	const shown = faces.slice(0, members > max ? max - 1 : max)
	const rest = members - shown.length
	const list = (
		<ul
			className="flex -space-x-1.5"
			aria-label={still ? undefined : faces.map((f) => "@" + f.handle).join(", ")}
		>
			{shown.map((f) => (
				<li key={f.handle}>
					{still ? (
						<MiniFace face={f} />
					) : (
						<Link
							to={tastePath(f.handle)}
							title={"@" + f.handle}
							aria-label={"@" + f.handle}
							className="block rounded-full transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:-translate-y-0.5 motion-reduce:transition-none"
						>
							<MiniFace face={f} />
						</Link>
					)}
				</li>
			))}
			{rest > 0 && (
				<li
					aria-hidden
					className="flex size-5 items-center justify-center rounded-full bg-gray-900 text-[10px] font-bold text-gray-100 ring-[1.5px] ring-gray-950/90 sm:size-6 sm:text-[11px]"
				>
					+{rest}
				</li>
			)}
		</ul>
	)
	if (!label) return list
	return (
		<div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
			{list}
			<span className="text-sm text-gray-400">{label}</span>
		</div>
	)
}

/**
 * A grid that shows as many items as fit in `rows` rows (phone, wider); when more are left, the last slot is a "+N"
 * tile that opens the rest. Never scrolls sideways.
 */
export function FitGrid<T>({
	items,
	rows,
	cols,
	render,
}: {
	items: T[]
	rows: [number, number]
	/** Tailwind grid-template-columns classes, auto-fill so the column count follows the width. */
	cols: string
	render: (item: T) => ReactNode
}) {
	const box = useRef<HTMLUListElement>(null)
	const [fit, setFit] = useState<number | null>(null)
	const [all, setAll] = useState(false)
	const [phone, wide] = rows
	useIsoLayoutEffect(() => {
		const el = box.current
		if (!el) return
		const measure = () => {
			const columns = getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length
			setFit(columns * (window.innerWidth < 640 ? phone : wide))
		}
		measure()
		const watch = new ResizeObserver(measure)
		watch.observe(el)
		return () => watch.disconnect()
	}, [phone, wide])
	const cut = !all && fit != null && items.length > fit
	const shown = cut ? items.slice(0, fit - 1) : items
	const rest = items.length - shown.length
	return (
		<ul ref={box} className={`grid ${cols}`}>
			{shown.map(render)}
			{rest > 0 && (
				<li>
					<button
						type="button"
						onClick={() => setAll(true)}
						aria-label={`Show ${rest} more`}
						className="flex aspect-[2/3] w-full cursor-pointer items-center justify-center rounded-xl bg-white/5 text-lg font-bold text-gray-300 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
					>
						+{rest}
					</button>
				</li>
			)}
		</ul>
	)
}

/** This week's scores as small bars in their score colours. Pointing at a bar tells its count; the 10s' count shows. */
export function CompactBars({ scores }: { scores: number[] }) {
	const max = Math.max(1, ...scores)
	const total = scores.reduce((a, b) => a + b, 0)
	return (
		<figure className="flex flex-col gap-2">
			<ul className="flex h-[4.75rem] items-end gap-1 pt-5" aria-label="Scores this week">
				{scores.map((n, i) => {
					const score = i + 1
					const ten = score === 10
					return (
						<li
							key={score}
							// oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a bar tells its count on focus
							tabIndex={0}
							aria-label={`${n} scores of ${score}`}
							className="group relative flex h-full min-w-0 flex-1 flex-col justify-end outline-none"
						>
							<span
								className={`pointer-events-none absolute inset-x-0 text-center text-[11px] font-bold tabular-nums transition-opacity duration-200 ${ten ? "text-white opacity-100" : "text-gray-300 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}
								style={{ bottom: `calc(${(n / max) * 100}% + 0.25rem)` }}
							>
								{n}
							</span>
							<span
								className="cov-bar block w-full rounded-t-[3px] transition-[filter] group-hover:brightness-110"
								style={{
									height: `${Math.max(3, (n / max) * 100)}%`,
									background: vibe(score),
									transitionDelay: `${i * 40}ms`,
								}}
							/>
						</li>
					)
				})}
			</ul>
			<div className="flex gap-1 border-t border-white/10 pt-1.5" aria-hidden>
				{SCORE_NUMBERS.map((score) => (
					<span
						key={score}
						className={`flex-1 text-center text-[11px] font-bold tabular-nums ${score === 10 ? "text-white" : "text-gray-500"}`}
					>
						{score}
					</span>
				))}
			</div>
			<figcaption className="sr-only">{total} scores this week, from 1 to 10.</figcaption>
		</figure>
	)
}

/** Guests only, right under the header: one line and the way in. */
export function SlimJoin() {
	const href = useAuthHref()
	return (
		<aside
			aria-label="Join GoodWatch"
			className="flex flex-col gap-4 rounded-2xl bg-white/[0.035] px-5 py-4 ring-1 ring-white/10 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:py-3.5 sm:pr-3.5 sm:pl-6"
		>
			<p className="text-pretty text-gray-300">
				<span className="font-semibold text-white">
					Rate what you watch, and next week's story has you in it.
				</span>{" "}
				It's free.
			</p>
			<div className="flex shrink-0 items-center gap-x-5">
				<Link
					to={href("sign-in")}
					className="order-last text-sm font-semibold text-gray-300 hover:text-white sm:order-first"
				>
					Sign in
				</Link>
				<PrimaryButton
					variant="rect"
					to={href("sign-up")}
					className="inline-flex min-h-11 items-center px-5"
				>
					Join GoodWatch
				</PrimaryButton>
			</div>
		</aside>
	)
}

/** Guests only, at the end: the invitation to be part of next week's story. */
export function JoinStrip({ title, line }: { title: string; line: string }) {
	const href = useAuthHref()
	return (
		<aside
			aria-label="Join GoodWatch"
			className={`${PANEL} flex flex-col gap-5 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-8 sm:py-7`}
		>
			<div className="flex max-w-2xl flex-col gap-1.5">
				<p className="text-lg font-semibold text-balance text-white sm:text-xl">{title}</p>
				<p className="text-gray-400">{line}</p>
			</div>
			<div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-3">
				<PrimaryButton
					variant="rect"
					to={href("sign-up")}
					className="inline-flex min-h-12 items-center px-5"
				>
					Join GoodWatch
				</PrimaryButton>
				<Link to={href("sign-in")} className="text-sm text-gray-400 hover:text-white">
					Have an account? <span className="font-semibold text-amber-300">Sign in</span>
				</Link>
			</div>
		</aside>
	)
}
