// A trope's description in its page's header, set to be read: a 65-character measure, generous leading, whole
// paragraphs with their links to our trope pages, and in our own intros italics, bold and spoilers. The first
// sentences show (fewer on a phone); "Read more" opens the rest in place, and all of it is in the HTML either way. A
// quiet "More on TV Tropes" closes it. `compact` sets it in the body size of a short trope page.
import {
	Fragment,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	useMemo,
	useState,
} from "react"
import type { Kind } from "~/domain/browse/address"
import { tropeUrlOf } from "~/domain/tropes/catalog"
import type { Emphasis, Held } from "~/domain/tropes/markup"
import type { TropeProse as Prose } from "~/domain/tropes/pages"
import { type ProseSentence, type Tier, tiersOf } from "~/domain/tropes/prose"
import { segments } from "~/domain/tropes/ranges"
import { type TropeLinkTo, linksWithin } from "~/domain/tropes/text-links"
import { FOCUS } from "~/ui/browse/motion"
import { LinkedText } from "~/ui/tropes/LinkedText"

/** Characters shown before "Read more": on a phone, and from tablets up. */
const BUDGET = { phone: 320, wide: 540 }
// "Read more" is a control, not a link in the text: heavier, white, no line under it.
const MORE = `cursor-pointer rounded-sm font-semibold whitespace-nowrap text-white hover:text-amber-300 ${FOCUS}`

/** What a tier's sentences get while the prose is closed, and once it opens. */
const closed = (tier: Tier) => (tier === 0 ? "" : tier === 1 ? "max-sm:hidden" : "hidden")
const opened = (tier: Tier) => (tier ? "gw-prose-in" : "")

export function TropeProse({
	of,
	prose,
	kind,
	compact = false,
	className = "",
}: {
	/** The trope's TV Tropes page name. */
	of: string
	prose: Prose
	kind: Kind
	compact?: boolean
	className?: string
}) {
	const [open, setOpen] = useState(false)
	const tiers = useMemo(
		() =>
			tiersOf(prose.paragraphs, prose.links, BUDGET, { em: prose.em, spoilers: prose.spoilers }),
		[prose],
	)
	const flat = tiers.flat()
	if (!flat.length) return null
	const has1 = flat.some((s) => s.tier === 1)
	const has2 = flat.some((s) => s.tier === 2)
	// Tiers only rise along the text.
	const last0 = flat.filter((s) => s.tier === 0).length - 1
	const last1 = flat.filter((s) => s.tier <= 1).length - 1
	// Where "Read more" sits: after the last sentence a phone shows, and after the last one a wider screen shows.
	const moreAt = (i: number): string | null => {
		if (open) return null
		if (i === last0 && (has1 || has2)) return has1 ? "sm:hidden" : ""
		if (i === last1 && has1 && has2) return "max-sm:hidden"
		return null
	}
	const hide = open ? opened : closed
	let at = 0
	return (
		<div
			className={`${compact ? "text-[15px] leading-relaxed text-gray-300" : "text-[18px] leading-[1.62] text-gray-200 sm:text-xl sm:leading-[1.65]"} text-pretty ${className}`}
		>
			<div className="max-w-[65ch]">
				{tiers.map((sentences, p) => {
					const start = at
					at += sentences.length
					return (
						<p
							// Paragraphs and sentences never reorder, and a short one ("Clink.") may repeat.
							// oxlint-disable-next-line react/no-array-index-key
							key={p}
							className={`${p === 0 ? "" : "mt-[0.85em]"} ${hide(sentences[0].tier)}`}
						>
							{sentences.map((s, k) => {
								const more = moreAt(start + k)
								return (
									// oxlint-disable-next-line react/no-array-index-key
									<span key={k}>
										<span className={k === 0 ? "" : hide(s.tier)}>
											<Sentence of={of} s={s} kind={kind} />{" "}
										</span>
										{more !== null && (
											<button
												type="button"
												aria-expanded={false}
												onClick={() => setOpen(true)}
												className={`${MORE} ${more}`}
											>
												Read more <span aria-hidden>›</span>
											</button>
										)}
									</span>
								)
							})}
							{open && p === tiers.length - 1 && (has1 || has2) && (
								<button
									type="button"
									aria-expanded
									onClick={() => setOpen(false)}
									className={`${MORE} ${has2 ? "" : "sm:hidden"}`}
								>
									Show less
								</button>
							)}
						</p>
					)
				})}
			</div>
			<p className="mt-3 text-sm leading-normal text-gray-500">
				<a
					href={tropeUrlOf(of)}
					target="_blank"
					rel="noreferrer"
					className={`rounded-sm font-medium text-gray-400 underline decoration-white/15 underline-offset-2 hover:text-white ${FOCUS}`}
				>
					More on TV Tropes<span className="sr-only"> (opens in a new tab)</span>
				</a>
			</p>
		</div>
	)
}

/** Emphasis inside `[from, to)`, cut to it and moved to its offsets: a spoiler may start or end inside italics. */
function emWithin(em: readonly Emphasis[], from: number, to: number): Emphasis[] {
	return em.flatMap(([s, e, k]) =>
		e > from && s < to ? [[Math.max(s, from) - from, Math.min(e, to) - from, k] as Emphasis] : [],
	)
}

/** One sentence: its links and emphasis, and any spoiler in it held back until pressed. */
function Sentence({ of, s, kind }: { of: string; s: ProseSentence<TropeLinkTo>; kind: Kind }) {
	if (!s.spoilers.length)
		return <LinkedText of={of} text={s.text} links={s.links} em={s.em} kind={kind} />
	return (
		<>
			{segments({ text: s.text, spoilers: s.spoilers as Held[] }).map((seg) => {
				const end = seg.at + seg.text.length
				const words = (live: boolean) => (
					<LinkedText
						of={of}
						text={seg.text}
						links={linksWithin(s.links, seg.at, end)}
						em={emWithin(s.em, seg.at, end)}
						kind={kind}
						live={live}
					/>
				)
				return seg.spoiler ? (
					<HeldBack key={seg.at}>{words}</HeldBack>
				) : (
					<Fragment key={seg.at}>{words(true)}</Fragment>
				)
			})}
		</>
	)
}

/**
 * A spoiler in an intro: the words keep their place under a quiet wash and fade in when pressed (`.gw-isp`, main.css;
 * opacity only). While hidden it is a control a screen reader names ("Spoiler, hidden"), its words plain and silent,
 * so nothing inside it can be pressed or focused. Once shown it is ordinary text with live links, and it stays shown:
 * a button can't hold links.
 */
function HeldBack({ children }: { children: (shown: boolean) => ReactNode }) {
	const [shown, setShown] = useState(false)
	if (shown)
		return (
			// Focus stays where the press was, on the words it opened.
			<span tabIndex={-1} data-shown="" className="gw-isp">
				<span className="gw-isp-words">{children(true)}</span>
			</span>
		)
	return (
		<span
			// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- inline words that wrap across lines; a <button> can't
			role="button"
			tabIndex={0}
			aria-expanded={false}
			aria-label="Spoiler, hidden. Press to show it."
			title="Spoiler. Click to show it."
			className="gw-isp"
			onClick={(ev: MouseEvent) => {
				ev.preventDefault()
				setShown(true)
			}}
			onKeyDown={(k: KeyboardEvent) => {
				if (k.key === "Enter" || k.key === " ") {
					k.preventDefault()
					setShown(true)
				}
			}}
		>
			<span className="gw-isp-words" aria-hidden>
				{children(false)}
			</span>
		</span>
	)
}
