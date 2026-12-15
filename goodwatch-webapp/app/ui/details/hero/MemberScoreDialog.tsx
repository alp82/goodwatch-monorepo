import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { ChatBubbleLeftRightIcon, EyeSlashIcon, XMarkIcon } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import type { TitleFollows } from "~/domain/title-follows"
import type { TitlePerson } from "~/server/community/title-follows.server"
import type { Score } from "~/server/scores.server"
import { FollowButton } from "~/ui/community/FollowButton"
import { Face } from "~/ui/talk/TalkCard"
import { getVibeColorValue, selectedScoreStyle } from "~/utils/ratings"
import { MemberScoreChart, MIN_CHART_VOTES } from "./MemberScoreChart"

const groups = [
	["following", "People you follow"],
	["similar", "Similar taste"],
	["other", "Other members"],
] as const

interface Props {
	data: TitleFollows<TitlePerson>
	title: string
	guest: boolean
	position: { left: number; top: number }
	close: () => void
	toTalk: (anchor?: string) => void
	refresh: () => void
}

export function MemberScoreDialog({ data, title, guest, position, close, toTalk, refresh }: Props) {
	const total = data.people.length + data.more
	return (
		<Dialog open onClose={close} className="relative z-[90]">
			<div className="fixed inset-0 bg-black/40" aria-hidden />
			<DialogPanel
				className="fixed bottom-0 left-0 sm:left-[min(var(--dialog-left),calc(100vw-28rem))] sm:top-[min(var(--dialog-top),max(5dvh,calc(100dvh-28rem)))] flex max-h-[76dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-gray-900 text-white shadow-2xl ring-1 ring-white/10 sm:bottom-auto sm:max-h-[min(27rem,90dvh)] sm:w-[27rem] sm:rounded-2xl"
				style={
					{
						"--dialog-left": position.left + "px",
						"--dialog-top": position.top + "px",
					} as React.CSSProperties
				}
			>
				<header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
					<div className="min-w-0">
						<DialogTitle className="truncate text-base font-bold">
							{title} · Member scores
						</DialogTitle>
						<p className="text-xs text-gray-400">
							{total} public {total === 1 ? "score" : "scores"} · Out of 10
						</p>
					</div>
					<button
						type="button"
						className="rounded-full bg-white/5 p-2 hover:bg-white/10"
						aria-label="Close scores"
						onClick={close}
					>
						<XMarkIcon className="size-5" />
					</button>
				</header>
				{total >= MIN_CHART_VOTES && (
					<div className="flex items-center justify-between gap-3 px-4 py-3 text-xs font-semibold text-gray-300">
						Score distribution <MemberScoreChart bins={data.bins} dialog />
					</div>
				)}
				<div className="overflow-y-auto overscroll-contain">
					{groups.map(([group, name]) => {
						const people = data.people.filter((p) => p.group === group)
						if (!people.length) return null
						return (
							<section key={group}>
								<h3 className="flex justify-between bg-white/5 px-4 py-2 text-xs font-semibold text-gray-200">
									{people.length === data.people.length && group === "other" ? "Members" : name}
									<span className="text-gray-400">{people.length}</span>
								</h3>
								<ul className="divide-y divide-white/10 px-4">
									{people.map((p) => (
										<li key={p.handle} className="py-2.5">
											<div className="grid grid-cols-[minmax(0,1fr)_2.5rem_2.25rem_6.5rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_4rem_2.5rem_6.5rem]">
												<Link
													to={"/u/" + p.handle}
													onClick={close}
													className="flex min-w-0 items-center gap-2 text-sm font-semibold hover:underline"
												>
													<Face handle={p.handle} avatar={p.avatar} size={30} />
													<span className="truncate">@{p.handle}</span>
												</Link>
												<span
													aria-hidden
													className="h-1.5 overflow-hidden rounded-full bg-white/10"
												>
													<span
														className="block h-full rounded-full"
														style={{
															backgroundColor: getVibeColorValue(p.score as Score),
															width: p.score * 10 + "%",
														}}
													/>
												</span>
												<span
													className="rounded-md py-1 text-center text-base font-bold tabular-nums"
													style={selectedScoreStyle(p.score as Score)}
												>
													{p.score}
												</span>
												<FollowButton
													handle={p.handle}
													guest={guest}
													state={group === "following" ? "following" : "none"}
													size="sm"
													onChange={(_, count) => {
														if (count !== undefined) refresh()
													}}
												/>
											</div>
											{p.review && (
												<a
													href={"#" + p.review.anchor}
													onClick={(e) => {
														e.preventDefault()
														toTalk(p.review?.anchor)
													}}
													className="mt-1.5 ml-10 block text-sm text-gray-300 hover:text-white"
												>
													{p.review.text ? (
														<span className="line-clamp-3">{p.review.text}</span>
													) : (
														<span className="flex items-center gap-1.5 text-gray-400">
															<EyeSlashIcon className="size-4 shrink-0" />
															Covered until you've seen {title}
														</span>
													)}
													<span className="mt-1 block text-xs font-semibold text-amber-300">
														Read in Talk
													</span>
												</a>
											)}
										</li>
									))}
								</ul>
							</section>
						)
					})}
				</div>
				<footer className="flex items-center justify-between border-t border-white/10 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
					<a
						href="#talk"
						onClick={(e) => {
							e.preventDefault()
							toTalk()
						}}
						className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-300 hover:text-amber-200"
					>
						<ChatBubbleLeftRightIcon className="size-4" />
						Open Talk
					</a>
					{data.more > 0 && <p className="text-xs text-gray-400">And {data.more} more</p>}
				</footer>
			</DialogPanel>
		</Dialog>
	)
}
