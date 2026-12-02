// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant b: the painted room as the roll's lit stage.
// The real room (ui/start/room) with its shelf covers and its color grade (ui/start/lighting): each spark lights the
// room in its own color, as a mood pick does on today's page. The room's sheet places the painting from the numbers
// b.css sets on `.start-stage.b-stage`: on a wide screen the window, the sofa and the lamp stand on the right of the
// words; on a phone the words stand on the blue wall over the window.
import type { CSSProperties, ReactNode } from "react"
import { RoomGrade } from "~/ui/start/lighting/RoomGrade"
import type { Grade } from "~/ui/start/lighting/grades"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"
import { StartRoom } from "~/ui/start/room/StartRoom"
import { START_ROOM, START_ROOM_PHONE } from "~/ui/start/room/scene"
import { sceneStyle } from "~/ui/start/stage/placement"

const SCENE_STYLE = sceneStyle(START_ROOM, START_ROOM_PHONE) as CSSProperties

export function Stage({
	grade,
	hue,
	shelf,
	labelledBy,
	children,
}: {
	grade: Grade
	/** The spark's own color, for the glow behind its name; null for none. */
	hue: string | null
	/** The covers on the room's bookcase. */
	shelf: readonly ShelfTitle[]
	labelledBy: string
	children: ReactNode
}) {
	return (
		<section aria-labelledby={labelledBy} className="start-stage b-stage" style={SCENE_STYLE}>
			<div className="b-room">
				<StartRoom night={0.1} camera={1} titles={shelf}>
					<RoomGrade grade={grade} />
				</StartRoom>
				<div aria-hidden className="b-veil" />
				{hue && (
					<div aria-hidden key={hue} className="b-glow" style={{ "--b-hue": hue } as CSSProperties} />
				)}
			</div>
			<div className="b-wrap b-stage-in">{children}</div>
		</section>
	)
}
