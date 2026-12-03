// A trope page's header, in two parts for the page's two columns. TropeHead is the left column's top: group, name,
// + Add, our one-liner, then TV Tropes' description as prose. TropeFacts opens the right column: how many titles, how
// often it's twisted, what its titles feel like, what it plays against. The page (TropePage.tsx) puts the lists of
// related tropes under the facts, so the right column is one column of facts with no gap.
import { Link } from "@remix-run/react"
import { type Address, familyPage, ing, kindNoun, place } from "~/domain/browse/address"
import { hubListPath } from "~/domain/tropes/hub-address"
import { type TropePageData, many, twistWords } from "~/domain/tropes/pages"
import { AddEntry } from "~/ui/browse/blend/AddEntry"
import { FOCUS, QUICK_T } from "~/ui/browse/motion"
import { TraitWord } from "~/ui/browse/TraitWord"
import { NamePlate } from "~/ui/browse/tropes/parts"
import { TropeProse } from "~/ui/browse/tropes/TropeProse"
import { CAPTION } from "~/ui/eyebrow"

type To = (a: Address, extra?: Record<string, string | undefined>) => string
interface Props {
	data: TropePageData
	address: Address
	to: To
	className?: string
}

export function TropeHead({ data, address, to, className = "" }: Props) {
	const t = data.trope
	const kind = address.kind
	return (
		<header className={`min-w-0 ${className}`}>
			<Link
				to={
					data.group ? hubListPath(kind, { group: data.group.id }) : to(familyPage(kind, "trope"))
				}
				className={`inline-flex items-center gap-2 rounded-sm text-xs font-bold tracking-[0.16em] uppercase ${FOCUS}`}
				style={{ color: data.group?.color ?? t.color }}
			>
				{data.group?.name ?? "Tropes"}
			</Link>
			<div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">
				<h1>
					<NamePlate of={t.id} label={t.label} color={t.color} size="lg" />
				</h1>
				<AddEntry address={address} to={to} />
			</div>
			<p className="mt-4 max-w-xl text-xl leading-snug text-gray-100 sm:text-2xl">{t.line}</p>
			{t.prose && <TropeProse of={t.id} prose={t.prose} kind={kind} className="mt-7 sm:mt-8" />}
		</header>
	)
}

function Feels({ data, noun }: { data: TropePageData; noun: string }) {
	if (!data.feels.length) return null
	return (
		<div>
			<p className={`${CAPTION} text-balance`}>What these {noun} feel like</p>
			<p className="mt-2 text-lg leading-relaxed text-gray-300">
				{data.feels.map((w, i) => (
					<span key={w.key}>
						{i > 0 && (i === data.feels.length - 1 ? " and " : ", ")}
						<TraitWord trait={w} noun={noun} className="font-semibold" />
					</span>
				))}
			</p>
		</div>
	)
}

/** "Plays against": the other trope as a card; on a phone without its one-liner. */
function Contrast({ data, address, to }: Props) {
	const vs = data.contrast
	if (!vs) return null
	return (
		<Link
			to={to(place(address.kind, [ing("trope", vs.slug)]))}
			prefetch="intent"
			className={`group block rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 ${QUICK_T} hover:bg-white/[0.07] ${FOCUS}`}
		>
			<span className={CAPTION}>Plays against</span>
			<span className="mt-2 flex items-center justify-between gap-3">
				<NamePlate of={vs.slug} label={vs.label} color={vs.color} size="md" />
				<span
					aria-hidden
					className={`text-xl text-gray-500 ${QUICK_T} group-hover:translate-x-0.5 group-hover:text-white`}
				>
					›
				</span>
			</span>
			<span className="mt-1.5 block pl-4 text-sm text-gray-400 max-sm:hidden">{vs.line}</span>
		</Link>
	)
}

export function TropeFacts({ data, address, to, className = "" }: Props) {
	const noun = kindNoun(address.kind)
	return (
		<div className={`flex min-w-0 flex-col gap-5 lg:gap-6 ${className}`}>
			{/* In a line on a phone and a tablet, one under the other in the narrow column. */}
			<p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] leading-relaxed text-gray-300 max-sm:flex-col max-sm:items-start lg:flex-col lg:items-start lg:gap-0">
				<span className="font-semibold text-white">
					{many(data.trope.n)} well-known {noun}
				</span>
				<span aria-hidden className="text-gray-600 max-sm:hidden lg:hidden">
					·
				</span>
				<span>{twistWords[data.twist]}</span>
			</p>
			<Feels data={data} noun={noun} />
			<Contrast data={data} address={address} to={to} />
		</div>
	)
}
