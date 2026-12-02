// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant f: the whole painted room, with the roll in it.
// The real room (ui/start/room) with its shelf covers and its color grade (ui/start/lighting): each spark lights the
// room in its own color, and the covers on the bookcase turn into the spark's titles. The room's sheet places the
// painting from the numbers f.css sets on `.start-stage.f-stage`:
// - on a wide screen the room stands whole on the right of the words, as tall as the screen leaves above one row of
//   posters, and that row stands on the floor in front of the sofa;
// - on a phone the words stand on the wall above the window, the window and the sofa show under them, and the parts
//   and the dice stand on the floor.
// The stage is taller than its content by the first row of the results (f.css `--f-under`): the page's results are
// pulled up onto the floor, so the room and the list are one place.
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
		<section aria-labelledby={labelledBy} className="start-stage f-stage" style={SCENE_STYLE}>
			<div className="f-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<RoomGrade grade={grade} />
				</StartRoom>
				<div aria-hidden className="f-veil" />
				{hue && (
					<div aria-hidden key={hue} className="f-glow" style={{ "--f-hue": hue } as CSSProperties} />
				)}
			</div>
			{/* What stands over the bookcase without being in the stage: the first row of the results on the floor,
			    and the link in the top corner. The shelf keeps its covers out from under them. */}
			<div aria-hidden className="f-hold f-hold-floor" data-start-obstacle="" />
			<div aria-hidden className="f-hold f-hold-corner" data-start-obstacle="" />
			<div className="f-wrap f-stage-in">{children}</div>
		</section>
	)
}
