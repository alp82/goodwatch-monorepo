// Any emoji for a reaction (Talk spec, section 7, Q101): search, Recently used on top, the Unicode groups and a skin
// tone for the emoji that take one. The data (unicode-emoji-json) loads only when the picker first opens. A popover
// from `sm`, a sheet from the bottom on phones. Jumping to a group scrolls the picker's grid only, never the page.
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { isRefusedReaction } from "~/domain/talk"

type EmojiRow = {
	emoji: string
	name: string
	slug: string
	skin_tone_support: boolean
	emoji_version: string
}
type Group = { name: string; slug: string; emojis: EmojiRow[] }

// Emoji newer than this can draw as empty boxes on phones that haven't updated; the picker leaves them out.
const NEWEST = 15.0
const TONES = ["", "\u{1F3FB}", "\u{1F3FC}", "\u{1F3FD}", "\u{1F3FE}", "\u{1F3FF}"]

let loading: Promise<Group[]> | null = null
function loadGroups() {
	loading ??= import("unicode-emoji-json/data-by-group.json").then((m) =>
		((m.default ?? m) as unknown as Group[]).map((g) => ({
			...g,
			emojis: g.emojis.filter((e) => Number(e.emoji_version) <= NEWEST),
		})),
	)
	return loading
}

/** Adds a skin tone to an emoji that takes one (after dropping a variation selector). */
export function withTone(emoji: string, tone: string, supports: boolean) {
	if (!tone || !supports) return emoji
	const chars = [...emoji.replace(/️/g, "")]
	return chars[0] + tone + chars.slice(1).join("")
}

const SHORT: Record<string, string> = {
	smileys_emotion: "Smileys",
	people_body: "People",
	animals_nature: "Nature",
	food_drink: "Food",
	travel_places: "Places",
	activities: "Activities",
	objects: "Objects",
	symbols: "Symbols",
	flags: "Flags",
}

export function EmojiPicker({
	mine,
	recents,
	onPick,
	onClose,
	anchor,
}: {
	mine: string | null
	recents: string[]
	onPick: (emoji: string) => void
	onClose: () => void
	/** The React button's box: the popover opens under it, or above when there's no room below. */
	anchor: DOMRect | null
}) {
	const [groups, setGroups] = useState<Group[] | null>(null)
	const [q, setQ] = useState("")
	const [tone, setTone] = useState("")
	const [refused, setRefused] = useState(false)
	const grid = useRef<HTMLDivElement>(null)
	const search = useRef<HTMLInputElement>(null)

	useEffect(() => {
		let live = true
		void loadGroups().then((g) => live && setGroups(g))
		if (window.matchMedia("(min-width: 640px)").matches)
			search.current?.focus({ preventScroll: true })
		return () => {
			live = false
		}
	}, [])
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
		// The popover is placed for where the button was; when the page moves, it closes (the sheet stays).
		const onScroll = () => window.matchMedia("(min-width: 640px)").matches && onClose()
		document.addEventListener("keydown", onKey)
		window.addEventListener("scroll", onScroll, { passive: true })
		return () => {
			document.removeEventListener("keydown", onKey)
			window.removeEventListener("scroll", onScroll)
		}
	}, [onClose])
	const WIDTH = 336
	const HEIGHT = 380
	const up = Boolean(
		anchor && anchor.bottom + HEIGHT + 16 > window.innerHeight && anchor.top > HEIGHT + 16,
	)
	const place = anchor
		? ({
				"--picker-top": `${up ? anchor.top - HEIGHT - 8 : anchor.bottom + 8}px`,
				"--picker-left": `${Math.max(8, Math.min(anchor.left, window.innerWidth - WIDTH - 8))}px`,
			} as CSSProperties)
		: undefined

	const query = q.trim().toLowerCase()
	const found = useMemo(
		() =>
			query && groups
				? groups
						.flatMap((g) => g.emojis)
						.filter((e) => e.name.includes(query) || e.slug.includes(query.replace(/\s+/g, "_")))
				: null,
		[query, groups],
	)
	const pick = (emoji: string) => {
		if (isRefusedReaction(emoji)) return setRefused(true)
		onPick(emoji)
	}
	// The group's heading to the top of the grid, inside the grid: the page itself never scrolls.
	const jump = (slug: string) => {
		const box = grid.current
		const target = box?.querySelector<HTMLElement>(`[data-group="${slug}"]`)
		// The grid is the group's offset parent (it is `relative`), so offsetTop is already inside it.
		if (box && target) box.scrollTo({ top: target.offsetTop, behavior: "auto" })
	}
	const cell = (e: EmojiRow) => {
		const shown = withTone(e.emoji, tone, e.skin_tone_support)
		const on = mine === shown
		return (
			<button
				key={e.slug}
				type="button"
				onClick={() => pick(shown)}
				title={e.name}
				aria-label={e.name}
				className={`flex aspect-square cursor-pointer items-center justify-center rounded-lg text-[22px] leading-none transition-transform duration-100 hover:scale-110 hover:bg-white/10 motion-reduce:transition-none motion-reduce:hover:scale-100 ${on ? "bg-amber-400/20 ring-1 ring-amber-400/50" : ""}`}
			>
				{shown}
			</button>
		)
	}
	const heading =
		"sticky top-0 z-10 bg-gray-900 px-1 pt-2 pb-1 text-[11px] font-semibold tracking-[0.12em] text-gray-500 uppercase"

	return createPortal(
		<>
			<button
				type="button"
				aria-label="Close"
				onClick={onClose}
				className="fixed inset-0 z-[1190] cursor-default bg-black/55 sm:bg-transparent"
			/>
			<div
				data-emoji-sheet
				// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a positioned popover and phone sheet, not a modal <dialog>
				role="dialog"
				aria-label="Pick a reaction"
				style={place}
				className="fixed inset-x-0 bottom-0 z-[1200] flex max-h-[72vh] flex-col overflow-hidden rounded-t-3xl bg-gray-900 pb-[env(safe-area-inset-bottom)] shadow-[0_-20px_50px_-10px_rgba(0,0,0,0.8)] ring-1 ring-white/10 sm:inset-x-auto sm:top-[var(--picker-top)] sm:bottom-auto sm:left-[var(--picker-left)] sm:h-[380px] sm:w-[336px] sm:rounded-2xl sm:pb-0 sm:shadow-[0_20px_50px_-10px_rgba(0,0,0,0.8)]"
			>
				<div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-white/20 sm:hidden" />
				<div className="flex shrink-0 items-center gap-2 p-2.5">
					<label className="relative flex-1">
						<span className="sr-only">Search emoji</span>
						<MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-gray-500" />
						<input
							ref={search}
							value={q}
							onChange={(e) => {
								setQ(e.target.value)
								setRefused(false)
							}}
							placeholder="Search"
							className="h-9 w-full rounded-lg bg-white/[0.06] pr-2 pl-8 text-sm text-white ring-1 ring-white/10 placeholder:text-gray-500 focus:outline-none focus:ring-amber-400/60"
						/>
					</label>
					<button
						type="button"
						onClick={() => setTone(TONES[(TONES.indexOf(tone) + 1) % TONES.length])}
						aria-label="Skin tone"
						title="Skin tone"
						className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-lg ring-1 ring-white/10 hover:bg-white/10"
					>
						{withTone("👍", tone, true)}
					</button>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close"
						className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-gray-400 hover:bg-white/10 hover:text-white sm:hidden"
					>
						<XMarkIcon className="h-5 w-5" />
					</button>
				</div>
				{!found && groups && (
					<div className="flex shrink-0 gap-0.5 border-b border-white/[0.07] px-2 pb-1.5">
						{groups.map((g) => (
							<button
								key={g.slug}
								type="button"
								onClick={() => jump(g.slug)}
								title={SHORT[g.slug] ?? g.name}
								aria-label={SHORT[g.slug] ?? g.name}
								className="flex h-8 flex-1 cursor-pointer items-center justify-center rounded-md text-base opacity-70 grayscale transition hover:bg-white/10 hover:opacity-100 hover:grayscale-0"
							>
								{g.emojis[0]?.emoji}
							</button>
						))}
					</div>
				)}
				<div
					ref={grid}
					className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 [scrollbar-width:thin]"
				>
					{!groups ? (
						<p className="px-2 py-6 text-center text-sm text-gray-500">Loading…</p>
					) : found ? (
						found.length ? (
							<div className="grid grid-cols-8 gap-0.5 pt-2">{found.slice(0, 160).map(cell)}</div>
						) : (
							<p className="px-2 py-6 text-center text-sm text-gray-500">No emoji for “{q}”.</p>
						)
					) : (
						<>
							{recents.length > 0 && (
								<div>
									<p className={heading}>Recently used</p>
									<div className="grid grid-cols-8 gap-0.5">
										{recents.map((emoji) => (
											<button
												key={emoji}
												type="button"
												onClick={() => pick(emoji)}
												aria-label={emoji}
												className={`flex aspect-square cursor-pointer items-center justify-center rounded-lg text-[22px] leading-none hover:bg-white/10 ${mine === emoji ? "bg-amber-400/20 ring-1 ring-amber-400/50" : ""}`}
											>
												{emoji}
											</button>
										))}
									</div>
								</div>
							)}
							{groups.map((g) => (
								<div key={g.slug} data-group={g.slug}>
									<p className={heading}>{SHORT[g.slug] ?? g.name}</p>
									<div className="grid grid-cols-8 gap-0.5">{g.emojis.map(cell)}</div>
								</div>
							))}
						</>
					)}
				</div>
				{refused && (
					<p className="shrink-0 border-t border-white/[0.07] bg-red-950/50 px-3 py-2 text-sm text-red-100">
						That one reads like a dig at someone. Pick another.
					</p>
				)}
			</div>
		</>,
		document.body,
	)
}
