import { renderToStaticMarkup } from "react-dom/server"
import { MemberScoreChart } from "./MemberScoreChart"

const bins = Array.from({ length: 10 }, (_, i) => ({ score: i + 1, count: i === 2 ? 0 : i + 1 }))
console.log(
	JSON.stringify(
		[false, true].map((dialog) =>
			renderToStaticMarkup(<MemberScoreChart bins={bins} dialog={dialog} />),
		),
	),
)
