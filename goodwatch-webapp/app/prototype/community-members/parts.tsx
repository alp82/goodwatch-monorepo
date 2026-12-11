// PROTOTYPE - throwaway (community: finding members). Rows and small pieces more than one variant shows.
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { type ReactNode, useId } from "react"
import { vibe } from "~/ui/profile/format"
import type { Member } from "./data"
import {
	Face,
	FollowButton,
	FollowsYouTag,
	MemberLink,
	SmallPoster,
	Basis,
	TierWord,
	matched,
	titleList,
} from "./kit"

/** A member's score as the site's vibe-colored number. */
export function ScorePill({ score }: { score: number }) {
	return (
		<span
			className="inline-grid h-6 min-w-6 place-items-center rounded-md px-1 text-xs font-black text-gray-950 tabular-nums"
			style={{ background: vibe(score) }}
			aria-label={`Scored ${score}`}
		>
			{score}
		</span>
	)
}

/** One member in a list: face, handle with the tier word, one line of what you share, posters, Follow. */
export function MemberRow({
	member,
	line,
	posters = [],
	trailing,
	dense = false,
}: {
	member: Member
	/** What connects you, in words. Defaults to the titles you both loved. */
	line?: ReactNode
	posters?: string[]
	trailing?: ReactNode
	dense?: boolean
}) {
	return (
		<li
			className={`group flex items-center gap-3 rounded-xl transition-colors hover:bg-white/[0.04] ${dense ? "px-2 py-2" : "px-3 py-3"}`}
		>
			<MemberLink
				member={member}
				className="shrink-0 rounded-full transition-transform duration-200 group-hover:scale-105"
			>
				<Face handle={member.handle} color={member.color} px={dense ? 36 : 44} />
			</MemberLink>
			<div className="min-w-0 flex-1">
				<p className="flex min-w-0 items-center gap-2">
					<MemberLink
						member={member}
						className="truncate font-semibold text-white hover:underline"
					/>
					<FollowsYouTag member={member} />
				</p>
				<p className="mt-0.5 line-clamp-2 text-sm text-gray-400 sm:truncate">
					{line ?? (
						<>
							<TierWord member={member} className="text-sm" />
							{matched(member) && (
								<>
									<span className="text-gray-600"> · </span>
									<Basis
										shared={member.shared}
										percent={member.percent}
										short
										className="align-middle"
									/>
								</>
							)}
							{matched(member) && member.bothLoved.length > 0 && (
								<span className="max-sm:hidden">
									<span className="text-gray-600"> · </span>
									You both loved {titleList(member.bothLoved, 2)}
								</span>
							)}
						</>
					)}
				</p>
			</div>
			{posters.length > 0 && (
				<div className="flex shrink-0 gap-1.5 max-md:hidden">
					{posters.slice(0, 3).map((k) => (
						<SmallPoster key={k} k={k} w={36} />
					))}
				</div>
			)}
			{trailing}
			<FollowButton member={member} size="sm" />
		</li>
	)
}

/** The search field: a magnifier, the input, a clear button. */
export function HandleSearch({
	value,
	onChange,
	placeholder = "Find someone by handle",
}: {
	value: string
	onChange: (v: string) => void
	placeholder?: string
}) {
	const id = useId()
	return (
		<div className="relative">
			<label htmlFor={id} className="sr-only">
				{placeholder}
			</label>
			<MagnifyingGlassIcon
				className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-gray-400"
				aria-hidden
			/>
			<input
				id={id}
				type="search"
				value={value}
				onChange={(e) => onChange(e.target.value)}
				placeholder={placeholder}
				autoComplete="off"
				spellCheck={false}
				className="h-12 w-full rounded-xl bg-white/[0.06] pr-10 pl-11 text-base text-white ring-1 ring-white/10 transition-shadow outline-none placeholder:text-gray-500 focus:ring-2 focus:ring-amber-400/70 [&::-webkit-search-cancel-button]:hidden"
			/>
			{value && (
				<button
					type="button"
					onClick={() => onChange("")}
					className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white"
					aria-label="Clear"
				>
					<XMarkIcon className="size-5" />
				</button>
			)}
		</div>
	)
}

/** Members whose handle starts with the query, then those that contain it. */
export function matchHandles(members: Member[], query: string) {
	const q = query.trim().replace(/^@/, "").toLowerCase()
	if (!q) return []
	const starts = members.filter((m) => m.handle.startsWith(q))
	const contains = members.filter((m) => !m.handle.startsWith(q) && m.handle.includes(q))
	return [...starts, ...contains]
}

/** A panel for a section with nobody in it yet: what will show here and how it fills. */
export function QuietPanel({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10 sm:p-6">
			<p className="font-semibold text-white">{title}</p>
			<div className="mt-1 text-sm leading-relaxed text-gray-400">{children}</div>
		</div>
	)
}
