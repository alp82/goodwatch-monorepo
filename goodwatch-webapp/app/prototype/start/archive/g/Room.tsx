// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant g: the whole painted room behind the page's top.
// The real room (ui/start/room) with its shelf covers and its color grade (ui/start/lighting): each spark lights the
// room in its own color, as a mood pick does on today's page. The room's sheet places the painting from the numbers
// g.css sets on `.start-stage.g-stage`: on a wide screen the window, the sofa and the lamp stand right of the words
// and the first posters stand on the rug; on a phone the words stand on the blue wall.
import type { CSSProperties } from "react"
import { RoomGrade } from "~/ui/start/lighting/RoomGrade"
import type { Grade } from "~/ui/start/lighting/grades"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"
import { StartRoom } from "~/ui/start/room/StartRoom"
import { START_ROOM, START_ROOM_PHONE } from "~/ui/start/room/scene"
import { sceneStyle } from "~/ui/start/stage/placement"

const SCENE_STYLE = sceneStyle(START_ROOM, START_ROOM_PHONE) as CSSProperties

export function Room({
	grade,
	hue,
	shelf,
}: {
	grade: Grade
	/** The spark's own color, for the glow behind its name; null for none. */
	hue: string | null
	/** The covers on the room's bookcase. */
	shelf: readonly ShelfTitle[]
}) {
	return (
		<div className="start-stage g-stage" style={SCENE_STYLE}>
			<div className="g-room">
				<StartRoom night={0.04} camera={1} titles={shelf}>
					<RoomGrade grade={grade} />
				</StartRoom>
				<div aria-hidden className="g-veil" />
				{hue && (
					<div aria-hidden key={hue} className="g-glow" style={{ "--g-hue": hue } as CSSProperties} />
				)}
			</div>
		</div>
	)
}
