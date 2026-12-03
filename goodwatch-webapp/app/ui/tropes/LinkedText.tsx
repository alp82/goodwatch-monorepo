// Trope texts with TV Tropes' links as links to our own trope pages. A link is set in the color of the trope it opens,
// halfway to the text's light gray, so a paragraph with nine of them stays calm; no line until the pointer is on it.
// Crude names stay covered inside a link, and a link under a cover (a spoiler not shown yet) is plain text.
import { Link } from "@remix-run/react"
import type { CSSProperties, ReactNode } from "react"
import { type Kind, browsePath, ing, place } from "~/domain/browse/address"
import { type TropeLinkTo, linkRuns } from "~/domain/tropes/text-links"
import { TropeName, TropeText } from "~/ui/tropes/TropeName"

// The press area is the whole line box (vertical padding adds no height to a line) and a little to each side on a
// touch screen, so a link is as easy to hit as the line allows without the lines moving apart.
const LINK =
	"rounded-[3px] py-[0.22em] text-[color:var(--link)] decoration-[color:var(--link)] decoration-1 underline-offset-[0.26em] [-webkit-tap-highlight-color:transparent] transition-[color,background-color] duration-150 outline-none hover:text-white hover:underline focus-visible:ring-2 focus-visible:ring-amber-400 active:bg-white/10 [@media(pointer:coarse)]:-mx-[0.2em] [@media(pointer:coarse)]:px-[0.2em]"

/** One link to a trope's page of the kind. */
export function TropeTextLink({
	slug,
	color,
	kind,
	className = "",
	children,
}: {
	/** The trope's address segment and its group color. */
	slug: string
	color: string
	kind: Kind
	className?: string
	children: ReactNode
}) {
	return (
		<Link
			to={browsePath(place(kind, [ing("trope", slug)]))}
			prefetch="intent"
			data-trope-link=""
			className={`${LINK} ${className}`}
			style={{ "--link": `color-mix(in oklab, ${color} 50%, #e5e7eb)` } as CSSProperties}
			// Inside a shown spoiler or a row that is one big link, the link takes its own press.
			onClick={(e) => e.stopPropagation()}
		>
			{children}
		</Link>
	)
}

/**
 * A text about the trope `of` with its links (in the text's own offsets). Without links, or under a cover (`live`
 * false), it is the plain text; the trope's own crude name is covered either way.
 */
export function LinkedText({
	of,
	text,
	links,
	kind,
	live = true,
	linkClassName,
}: {
	of: string
	text: string
	links?: readonly TropeLinkTo[] | null
	/** The page's kind: a link goes to the trope's page of that kind. */
	kind: Kind
	live?: boolean
	linkClassName?: string
}) {
	if (!live || !links?.length) return <TropeText of={of} text={text} />
	return (
		<>
			{linkRuns(text, links).map((run) =>
				run.link ? (
					<TropeTextLink
						key={run.at}
						slug={run.link[2]}
						color={run.link[3]}
						kind={kind}
						className={linkClassName}
					>
						<TropeName of={run.link[2]} label={run.text} />
					</TropeTextLink>
				) : (
					<TropeText key={run.at} of={of} text={run.text} />
				),
			)}
		</>
	)
}
