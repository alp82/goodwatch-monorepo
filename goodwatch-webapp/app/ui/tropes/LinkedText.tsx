// Trope texts with TV Tropes' links as links to our own trope pages. A link is set in the color of the trope it opens,
// halfway to the text's light gray, with an underline to distinguish it from the surrounding text.
// Crude names stay covered inside a link, and a link under a cover (a spoiler not shown yet) is plain text. Our own
// intros also set words in italics or bold (domain/tropes/markup.ts); TV Tropes' text has none.
import { Link } from "@remix-run/react"
import { type CSSProperties, Fragment, type ReactNode } from "react"
import { type Kind, browsePath, ing, place } from "~/domain/browse/address"
import { type Emphasis, emPieces } from "~/domain/tropes/markup"
import { type TropeLinkTo, linkRuns } from "~/domain/tropes/text-links"
import { TropeName, TropeText } from "~/ui/tropes/TropeName"

// The press area is the whole line box (vertical padding adds no height to a line) and a little to each side on a
// touch screen, so a link is as easy to hit as the line allows without the lines moving apart.
const LINK =
	"rounded-[3px] py-[0.22em] text-[color:var(--link)] decoration-[color:var(--link)] underline decoration-1 underline-offset-[0.26em] [-webkit-tap-highlight-color:transparent] transition-[color,background-color] duration-150 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-amber-400 active:bg-white/10 [@media(pointer:coarse)]:-mx-[0.2em] [@media(pointer:coarse)]:px-[0.2em]"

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
	em,
	kind,
	live = true,
	linkClassName,
}: {
	of: string
	text: string
	links?: readonly TropeLinkTo[] | null
	/** Italics and bold, in the text's offsets. */
	em?: readonly Emphasis[] | null
	/** The page's kind: a link goes to the trope's page of that kind. */
	kind: Kind
	live?: boolean
	linkClassName?: string
}) {
	const words = (at: number, run: string) =>
		em?.length ? (
			<Emphasized of={of} text={run} em={em} from={at} />
		) : (
			<TropeText of={of} text={run} />
		)
	if (!live || !links?.length) return words(0, text)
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
						{em?.some(([a, b]) => a < run.at + run.text.length && b > run.at) ? (
							<Emphasized of={run.link[2]} text={run.text} em={em} from={run.at} />
						) : (
							<TropeName of={run.link[2]} label={run.text} />
						)}
					</TropeTextLink>
				) : (
					<Fragment key={run.at}>{words(run.at, run.text)}</Fragment>
				),
			)}
		</>
	)
}

/** A run of the text with its italics and bold; `from` is where the run starts in the ranges' offsets. */
function Emphasized({
	of,
	text,
	em,
	from,
}: {
	of: string
	text: string
	em: readonly Emphasis[]
	from: number
}) {
	return (
		<>
			{emPieces(text, em, from).map((p) => {
				const plain = <TropeText of={of} text={p.text} />
				const italic = p.i ? <em>{plain}</em> : plain
				return (
					<Fragment key={p.at}>
						{p.b ? <strong className="font-semibold">{italic}</strong> : italic}
					</Fragment>
				)
			})}
		</>
	)
}
