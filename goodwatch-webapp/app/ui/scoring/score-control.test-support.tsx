import { ScoreFace, SplitFrame, StatusFace } from "~/ui/details/hero/seen-score-faces"
import { renderToStaticMarkup } from "react-dom/server"
import { SCORES } from "./score-model"
import { ScoreStrip, ScoreStripClear } from "./ScoreStrip"

const draw = (value: (typeof SCORES)[number] | null, busy = false) =>
	renderToStaticMarkup(
		<ScoreStrip value={value} busy={busy} onPick={() => {}} onClear={() => {}} />,
	)
console.log(
	`__SCORE_CONTROL__${JSON.stringify({
		library: renderToStaticMarkup(
			<ScoreStrip value={7} gw={8} size="compact" label="Your score for Dune" onPick={() => {}} />,
		),
		clearNone: renderToStaticMarkup(<ScoreStripClear value={null} onClear={() => {}} pill />),
		clearPill: renderToStaticMarkup(<ScoreStripClear value={8} onClear={() => {}} pill />),
		clearOnly: renderToStaticMarkup(<ScoreStripClear value={8} onClear={() => {}} />),
		noClear: renderToStaticMarkup(<ScoreStrip value={7} onPick={() => {}} />),
		faces: SCORES.map((score) =>
			renderToStaticMarkup(
				<SplitFrame score={score} left="Seen" right={<ScoreFace score={score} ask="Rate it" />} />,
			),
		),
		status: renderToStaticMarkup(
			<SplitFrame
				big
				score={1}
				left={<StatusFace tone="new_episodes" label="12 new episodes" detail="S2 E4 · 24/36" />}
				right={<ScoreFace score={1} ask="Rate it" />}
			/>,
		),
		empty: draw(null),
		scored: SCORES.map((n) => draw(n)),
		busy: draw(7, true),
	})}`,
)
