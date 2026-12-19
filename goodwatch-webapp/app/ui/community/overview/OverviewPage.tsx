// The Community Overview (/community): the week told as a story you scroll. The header's score columns, what everyone
// watched, loved and finished, one review, fun across members, then the places the community meets beyond this page.
// The same page for guests and members; guests get a slim join strip under the header and one at the end.
import type { DiscordCounts } from "~/server/community/discord-counts.server"
import type { MembersFun as Fun } from "~/server/community/members-fun.server"
import type { CommunityOverview } from "~/server/community/overview.server"
import { WRAP } from "~/ui/my-pages/style"
import { KeepWatching, type WeeklyEmailHead } from "./KeepWatching"
import { MembersFun } from "./MembersFun"
import { JoinStrip, SlimJoin, useRise } from "./parts"
import { ScoreRain } from "./ScoreRain"
import { Finished, Loved, Said, Watched } from "./WeekChapters"
import { Say, num } from "./words"

export function OverviewPage({
	week,
	fun,
	discord,
	email,
	guest,
	invite,
}: {
	week: CommunityOverview
	fun: Fun | null
	discord: DiscordCounts
	email: WeeklyEmailHead | null
	guest: boolean
	invite: string | null
}) {
	useRise()
	return (
		<div className="overflow-x-clip pb-10 text-gray-300 [&_.flex>*]:min-w-0 [&_.grid>*]:min-w-0">
			<ScoreRain week={week} />
			{guest && (
				<div className={`${WRAP} mt-10 sm:mt-12`}>
					<SlimJoin />
				</div>
			)}
			<div className={`${WRAP} mt-20 flex flex-col gap-24 sm:mt-28 sm:gap-36`}>
				<Watched week={week} />
				<Loved week={week} />
				<Finished week={week} />
				<Said week={week} />
				{fun && <MembersFun fun={fun} />}
				<KeepWatching discord={discord} email={email} guest={guest} invite={invite} />
				{guest && (
					<JoinStrip
						title={`${Say(week.members)} members made this week. Make it ${num(week.members + 1)}.`}
						line="Sign up, rate a few titles, and you're part of the next one."
					/>
				)}
			</div>
		</div>
	)
}
