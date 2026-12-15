import { renderToStaticMarkup } from "react-dom/server"
import { inviteMatch } from "~/domain/taste-invite"
import { ScoreChip } from "../parts"
import { InviteMatch } from "./InviteMatch"

console.log(
	"__INVITE__",
	renderToStaticMarkup(
		<>
			{[4, 49, 50].map((count) => (
				<InviteMatch
					key={count}
					count={count}
					handle="alex"
					avatar={{ url: null, color: "amber" }}
					match={inviteMatch(Array.from({ length: count }, () => ({ score: 8, yours: 9 })))}
				/>
			))}
			{Array.from({ length: 10 }, (_, i) => (
				<ScoreChip key={i} size="sm" score={i + 1} />
			))}
		</>,
	),
)
