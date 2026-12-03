// The open band's "What it is": the opening of the TV Tropes description, with TV Tropes' own links, spoilers covered
// until tapped (the general description belongs to no single title, so seen state doesn't apply), emphasis and lists.
// One link closes it: "Read it on TV Tropes" when the opening is the whole text, else "Keep reading on TV Tropes"
// with how many paragraphs follow. Spec: docs/implementation/trope-description-doc.md, step 3.
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/20/solid"
import { Fragment, createContext, useContext, useEffect, useRef, useState } from "react"
import type { Kind } from "~/domain/browse/address"
import { crudeRanges, isCrudeTrope } from "~/domain/tropes/crude"
import { mainPageOf } from "~/domain/tropes/text-links"
import { TropeTextLink } from "~/ui/tropes/LinkedText"
import { TropeNames, TropeText } from "~/ui/tropes/TropeName"
import { type LinkRun, type MarkedText, type TropeOpening, markRuns } from "~/utils/trope-opening"

const LINK =
	"text-sky-200 underline decoration-sky-300/60 decoration-1 underline-offset-[3px] hover:text-sky-100 hover:decoration-sky-200"

/** `live`: the words are there to press. Under a spoiler cover a name is covered without a press of its own. */
function Parts({ run, live, of }: { run: LinkRun; live: boolean; of: string }) {
	const whole = run.parts.map((p) => p.text).join("")
	// A crude name that emphasis cuts in two is covered whole.
	if ((run.href || isCrudeTrope(of)) && crudeRanges(whole).length)
		return <TropeNames text={whole} shown={live ? undefined : false} />
	return run.parts.map((p) =>
		p.em ? <em key={p.key}>{p.text}</em> : <Fragment key={p.key}>{p.text}</Fragment>,
	)
}

/**
 * Where the links go instead of TV Tropes, when a page says so: to our trope pages of `kind`, by the Main page name
 * a link uses (`targets`); every other link is plain text.
 */
export interface OurTropePages {
	kind: Kind
	targets: Record<string, [slug: string, color: string]>
}
const Ours = createContext<OurTropePages | undefined>(undefined)

function Links({ links, live, of }: { links: LinkRun[]; live: boolean; of: string }) {
	const ours = useContext(Ours)
	if (ours)
		return links.map((run) => {
			const page = run.href && live ? mainPageOf(run.href) : null
			const to = page ? ours.targets[page] : undefined
			return to ? (
				<TropeTextLink key={run.key} slug={to[0]} color={to[1]} kind={ours.kind}>
					<Parts run={run} live={live} of={of} />
				</TropeTextLink>
			) : (
				<Parts key={run.key} run={run} live={live} of={of} />
			)
		})
	return links.map((run) =>
		run.href && live ? (
			<a key={run.key} href={run.href} target="_blank" rel="noreferrer" className={LINK}>
				<Parts run={run} live={live} of={of} />
				<span className="sr-only"> (opens TV Tropes in a new tab)</span>
			</a>
		) : (
			<Parts key={run.key} run={run} live={live} of={of} />
		),
	)
}

/**
 * Covered until tapped; links inside stay plain text until then, so a tap never opens one by accident. The wrapper
 * stays when the button goes and takes the focus, so keyboard and screen reader users land on the uncovered text
 * (announced as a spoiler) rather than on the page body. Only the covered text blurs, never the focus ring.
 */
function Spoiler({ links, of }: { links: LinkRun[]; of: string }) {
	const [open, setOpen] = useState(false)
	const wrapper = useRef<HTMLSpanElement>(null)
	const hadFocus = useRef(false)
	useEffect(() => {
		if (open && hadFocus.current) wrapper.current?.focus()
	}, [open])
	return (
		<span
			ref={wrapper}
			tabIndex={open ? -1 : undefined}
			className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70"
		>
			{open ? (
				<>
					<span className="sr-only">Spoiler: </span>
					<Links links={links} live of={of} />
				</>
			) : (
				<button
					type="button"
					onClick={(event) => {
						hadFocus.current = document.activeElement === event.currentTarget
						setOpen(true)
					}}
					aria-label="Spoiler, tap to show"
					className="inline cursor-pointer rounded-sm bg-white/10 text-left outline-none select-none focus-visible:ring-2 focus-visible:ring-sky-300/70"
				>
					<span aria-hidden className="blur-[4px]">
						<Links links={links} live={false} of={of} />
					</span>
				</button>
			)}
		</span>
	)
}

function Marked({ m, of }: { m: MarkedText; of: string }) {
	return markRuns(m).map((run) =>
		run.spoiler ? (
			<Spoiler key={run.key} links={run.links} of={of} />
		) : (
			<Links key={run.key} links={run.links} live of={of} />
		),
	)
}

export function DescriptionOpening({
	opening,
	url,
	of,
	ours,
	className = "",
}: {
	opening: TropeOpening
	url: string
	/** The trope it's about: its name is covered in the text too when crude. */
	of: string
	/** Links to our trope pages instead of TV Tropes. */
	ours?: OurTropePages
	className?: string
}) {
	const { blocks, more } = opening
	return (
		<Ours.Provider value={ours}>
			<OpeningBody blocks={blocks} more={more} url={url} of={of} className={className} />
		</Ours.Provider>
	)
}

function OpeningBody({
	blocks,
	more,
	url,
	of,
	className,
}: Pick<TropeOpening, "blocks" | "more"> & { url: string; of: string; className: string }) {
	return (
		<div className={className}>
			<div className="space-y-3 text-[16px] leading-relaxed text-gray-200 sm:text-[17px]">
				{blocks.map((b, i) =>
					b.kind === "list" ? (
						// biome-ignore lint/suspicious/noArrayIndexKey: blocks never reorder
						<ul key={i} className="space-y-1.5">
							{b.items.map((item, k) => (
								<li
									// biome-ignore lint/suspicious/noArrayIndexKey: items never reorder
									key={k}
									className="relative pl-4"
									style={item.depth ? { marginLeft: `${item.depth * 1.25}rem` } : undefined}
								>
									<span
										aria-hidden
										className="absolute top-[0.7em] left-0.5 size-1.5 rounded-full bg-sky-400/60"
									/>
									<Marked m={item} of={of} />
								</li>
							))}
						</ul>
					) : b.kind === "heading" ? (
						<p
							// biome-ignore lint/suspicious/noArrayIndexKey: blocks never reorder
							key={i}
							className="pt-1 text-xs font-bold tracking-[0.12em] text-gray-400 uppercase"
						>
							<TropeText of={of} text={b.text} />
						</p>
					) : (
						// biome-ignore lint/suspicious/noArrayIndexKey: blocks never reorder
						<p key={i}>
							<Marked m={b} of={of} />
						</p>
					),
				)}
			</div>
			{url && (
				<a
					href={url}
					target="_blank"
					rel="noreferrer"
					className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-sky-300 hover:text-sky-200"
				>
					{more ? "Keep reading on TV Tropes" : "Read it on TV Tropes"}
					{/* One paragraph left only when the opening is one long paragraph: no count then. */}
					{more > 1 && <span className="font-normal text-gray-500">· {more} more paragraphs</span>}
					<ArrowTopRightOnSquareIcon className="size-4" aria-hidden />
					<span className="sr-only">(opens in a new tab)</span>
				</a>
			)}
		</div>
	)
}
