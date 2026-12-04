// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant j: today's room, with one roll where the search was.
// The real room (ui/start/room: both paintings and the shelf covers) with its color grade (ui/start/lighting): each
// spark lights the room in its own color, and the covers on the bookcase turn into the spark's titles. The room's own
// sheet (start.css) places the painting from the numbers j.css puts on `.start-stage.j-stage`, as today's stage does:
// the words stand on the wall over the window, the window and the sofa show whole under them, and the results module
// stands on the floor in front of the sofa, where today's ledge is (it is pulled up over the stage's foot from below).
import type { ReactNode } from "react"
import type { CSSProperties } from "react"
import { RoomGrade } from "~/ui/start/lighting/RoomGrade"
import type { Grade } from "~/ui/start/lighting/grades"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"
import { StartRoom } from "~/ui/start/room/StartRoom"
import { START_ROOM, START_ROOM_PHONE } from "~/ui/start/room/scene"
import { sceneStyle } from "~/ui/start/stage/placement"

const SCENE_STYLE = sceneStyle(START_ROOM, START_ROOM_PHONE) as CSSProperties

export function Stage({
	grade,
	shelf,
	labelledBy,
	children,
}: {
	grade: Grade
	/** The covers on the room's bookcase. */
	shelf: readonly ShelfTitle[]
	labelledBy: string
	children: ReactNode
}) {
	return (
		<section aria-labelledby={labelledBy} className="start-stage j-stage" style={SCENE_STYLE}>
			<div className="j-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<RoomGrade grade={grade} />
				</StartRoom>
				<div aria-hidden className="j-veil" />
			</div>
			{/* The results module stands over the stage's foot from outside it: the shelf keeps its covers out from
			    under this box. */}
			<div aria-hidden className="j-hold" data-start-obstacle="" />
			<div className="j-stage-in">{children}</div>
		</section>
	)
}
