// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant i: the whole painted room, with one title in it.
// The real room (ui/start/room) with its shelf covers and its color grade (ui/start/lighting): each spark lights the
// room in its own color. The room's sheet places the painting from the numbers i.css sets on `.start-stage.i-stage`:
// - on a wide screen the room is as tall as the stage, the words stand on its left over a soft veil, the spotlight
//   card stands on the floor in front of the right-hand bookcase, and the window, the sofa and the lamp show between;
// - on a phone the words stand on the wall, the window and the sofa show under them, and the card, the parts and the
//   dice stand on the floor.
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
		<section aria-labelledby={labelledBy} className="start-stage i-stage" style={SCENE_STYLE}>
			<div className="i-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<RoomGrade grade={grade} />
				</StartRoom>
				<div aria-hidden className="i-veil" />
				{hue && (
					<div aria-hidden key={hue} className="i-glow" style={{ "--i-hue": hue } as CSSProperties} />
				)}
			</div>
			<div className="i-wrap i-stage-in">{children}</div>
		</section>
	)
}
