// The Inbox's lines grouped by day (Today, Yesterday, Earlier this week, Last week, Earlier), the controls over them
// (Mark all read, the gear to Settings › Inbox and email), the number, and the empty Inbox.
import { Cog6ToothIcon } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { DAY_GROUPS, type InboxLineView, dayGroup } from "~/domain/inbox"
import { SETTINGS_PATHS, tasteTabFor } from "~/domain/member-paths"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { InboxLine } from "./InboxLine"
import { useViewing } from "./useInbox"

export function DayGroups({
	lines,
	now,
	compact = false,
	onOpen,
}: {
	lines: InboxLineView[]
	now: number
	compact?: boolean
	onOpen?: () => void
}) {
	return (
		<>
			{DAY_GROUPS.map((day) => {
				const list = lines.filter((l) => dayGroup(l.at, now) === day)
				if (!list.length) return null
				return (
					<section key={day} className={compact ? "pt-2" : "pt-5"}>
						<h3
							className={`px-3 pb-1.5 font-semibold text-gray-500 ${compact ? "text-xs" : "text-sm"}`}
						>
							{day}
						</h3>
						<ul className="space-y-0.5">
							{list.map((l) => (
								<InboxLine key={l.id} line={l} now={now} compact={compact} onOpen={onOpen} />
							))}
						</ul>
					</section>
				)
			})}
		</>
	)
}

const TEXT_BUTTON =
	"cursor-pointer rounded-full px-3 py-1.5 text-sm font-semibold text-gray-300 hover:bg-white/[0.07] hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"

export function MarkAllRead({ count }: { count: number }) {
	const viewing = useViewing()
	if (!count) return null
	return (
		<button
			type="button"
			onClick={() => void viewing.readAll().catch(() => {})}
			className={TEXT_BUTTON}
		>
			Mark all read
		</button>
	)
}

export function GearLink({ onOpen }: { onOpen?: () => void }) {
	return (
		<Link
			to={SETTINGS_PATHS.inbox}
			onClick={onOpen}
			aria-label="Inbox and email settings"
			className="flex size-9 items-center justify-center rounded-full text-gray-400 hover:bg-white/[0.07] hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
		>
			<Cog6ToothIcon className="size-5" aria-hidden />
		</Link>
	)
}

export function InboxEmpty({
	compact = false,
	onOpen,
}: {
	compact?: boolean
	onOpen?: () => void
}) {
	const viewer = usePathViewer()
	return (
		<div
			className={
				compact ? "px-4 py-6" : "mt-6 rounded-2xl bg-white/[0.04] p-6 ring-1 ring-white/10"
			}
		>
			<p className="text-gray-200">
				Nothing here yet. When someone follows you, replies or reacts, it shows here.
			</p>
			<Link
				to={tasteTabFor(viewer, "profile") + "#similar-taste"}
				onClick={onOpen}
				className="mt-4 inline-flex h-9 items-center rounded-full px-4 text-sm font-bold text-gray-100 ring-1 ring-white/15 ring-inset hover:bg-white/[0.07]"
			>
				Find people with similar taste
			</Link>
		</div>
	)
}
