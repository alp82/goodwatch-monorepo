// TV Tropes' description in a trope page's header, set to be read: a 65-character measure, generous leading, whole
// paragraphs with their links to our trope pages. The first sentences show (fewer on a phone); "Read more" opens the
// rest in place, and all of it is in the HTML either way. A quiet "More on TV Tropes" closes it.
import { useMemo, useState } from "react"
import type { Kind } from "~/domain/browse/address"
import { tropeUrlOf } from "~/domain/tropes/catalog"
import type { TropeProse as Prose } from "~/domain/tropes/pages"
import { type Tier, tiersOf } from "~/domain/tropes/prose"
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
	className = "",
}: {
	/** The trope's TV Tropes page name. */
	of: string
	prose: Prose
	kind: Kind
	className?: string
}) {
	const [open, setOpen] = useState(false)
	const tiers = useMemo(() => tiersOf(prose.paragraphs, prose.links, BUDGET), [prose])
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
			className={`text-[18px] leading-[1.62] text-pretty text-gray-200 sm:text-xl sm:leading-[1.65] ${className}`}
		>
			<div className="max-w-[65ch]">
				{tiers.map((sentences, p) => {
					const start = at
					at += sentences.length
					return (
						<p
							key={sentences[0].text}
							className={`${p === 0 ? "" : "mt-[0.85em]"} ${hide(sentences[0].tier)}`}
						>
							{sentences.map((s, k) => {
								const more = moreAt(start + k)
								return (
									<span key={s.text}>
										<span className={k === 0 ? "" : hide(s.tier)}>
											<LinkedText of={of} text={s.text} links={s.links} kind={kind} />{" "}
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
