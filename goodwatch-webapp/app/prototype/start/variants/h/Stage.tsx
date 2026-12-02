// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant h: the whole painted room as the first screen.
// The real room (ui/start/room) with its shelf covers and its color grade (ui/start/lighting): each spark lights the
// room in its own color. The room's sheet places the painting from the numbers h.css sets on `.start-stage.h-stage`:
// - on a wide screen the painting is as wide as the screen and hangs so that the row of posters stands on the floor
//   in front of the sofa; the words stand over the wall and the window, the sofa and the lamp show under them;
// - on a phone the name stands on the wall above the window, the window and the sofa show under it, and the parts
//   and the dice stand lower, over the row.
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
	/** The covers on the room's bookcases. */
	shelf: readonly ShelfTitle[]
	labelledBy: string
	children: ReactNode
}) {
	return (
		<section aria-labelledby={labelledBy} className="start-stage h-stage" style={SCENE_STYLE}>
			<div className="h-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<RoomGrade grade={grade} />
				</StartRoom>
				<div aria-hidden className="h-veil" />
				{hue && (
					<div aria-hidden key={hue} className="h-glow" style={{ "--h-hue": hue } as CSSProperties} />
				)}
			</div>
			{/* The row of posters on the floor: the shelf keeps its covers out from under it. */}
			<div aria-hidden className="h-hold" data-start-obstacle="" />
			<div className="h-stage-in">{children}</div>
		</section>
	)
}
