// The start page's first screen: the painted room (ui/start/room) with its shelf covers, lit for the roll on show
// (ui/start/lighting), and over it the column of the page's controls and results. roll.css places the painting from
// the first paint:
// - on a wide screen the painting is narrower than the screen and hangs high: the tags and the dice stand over the
//   window, the sofa shows whole under the dice, and the first row of posters stands on the floor in front of it. The
//   bookcases fade into the night at the painting's sides instead of framing the screen;
// - stacked (a phone), the tags and the dice come first, then a strip of room that shows the sofa, then the posters.
import type { CSSProperties, ReactNode } from "react"
import { RoomGrade } from "../lighting/RoomGrade"
import type { Grade } from "../lighting/grades"
import type { ShelfTitle } from "../room/ShelfCovers"
import { StartRoom } from "../room/StartRoom"
import { START_ROOM, START_ROOM_PHONE } from "../room/scene"
import { sceneStyle } from "../stage/placement"

/** The page's one H1, visually hidden: the roll's tags are the headline a visitor sees. */
export const START_HEADING = "Find something to watch"
export const START_HEADING_ID = "start-heading"

const SCENE_STYLE = sceneStyle(START_ROOM, START_ROOM_PHONE) as CSSProperties
/** The room's light: a little night over the painting, so the words on it read. */
const ROOM_NIGHT = 0.06

export function RollStage({
	grade,
	hue,
	shelf,
	guest,
	children,
}: {
	grade: Grade
	/** The roll's own color, for the glow behind its tags; null for none. */
	hue: string | null
	/** The covers on the room's bookcases. */
	shelf: readonly ShelfTitle[]
	/** A guest's page: a shorter room, the results as one row of bigger posters (roll.css `[data-start-guest]`). */
	guest: boolean
	children: ReactNode
}) {
	return (
		<section
			aria-labelledby={START_HEADING_ID}
			className="start-stage roll-stage"
			style={SCENE_STYLE}
			{...(guest ? { "data-start-guest": "" } : {})}
		>
			<div className="roll-room">
				<StartRoom night={ROOM_NIGHT} camera={1} titles={shelf}>
					<RoomGrade grade={grade} />
				</StartRoom>
				<div aria-hidden className="roll-veil" />
				{hue && (
					<div
						aria-hidden
						key={hue}
						className="roll-glow"
						style={{ "--roll-hue": hue } as CSSProperties}
					/>
				)}
			</div>
			<div className="roll-stage-in">
				<h1 id={START_HEADING_ID} className="sr-only">
					{START_HEADING}
				</h1>
				{children}
			</div>
		</section>
	)
}
