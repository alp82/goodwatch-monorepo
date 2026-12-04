// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant d: the painted room as the stage of the hand.
// The real room (ui/start/room: both paintings, the shelf covers) with its color grade (Light.tsx) and its night. The room's own sheet (start.css) places the painting from the numbers d.css puts on `.start-stage.d-stage`:
// the window's top hangs under the heading, the sofa's foot stands where the hand begins.
import type { CSSProperties, ReactNode } from "react"
import type { Grade } from "~/ui/start/lighting/grades"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"
import { StartRoom } from "~/ui/start/room/StartRoom"
import { START_ROOM, START_ROOM_PHONE } from "~/ui/start/room/scene"
import { sceneStyle } from "~/ui/start/stage/placement"
import { Light } from "./Light"

const SCENE_STYLE = sceneStyle(START_ROOM, START_ROOM_PHONE) as CSSProperties

export function Room({
	grade,
	night,
	shelf,
	chosen,
	labelledBy,
	children,
}: {
	grade: Grade
	/** The room's light: 0 lit. */
	night: number
	/** The covers on the room's bookcase. */
	shelf: readonly ShelfTitle[]
	/** A spark is chosen: the hand has gone into the row over its results. */
	chosen: boolean
	labelledBy: string
	children: ReactNode
}) {
	return (
		<section
			aria-labelledby={labelledBy}
			className="start-stage d-stage"
			style={SCENE_STYLE}
			{...(chosen ? { "data-chosen": "" } : {})}
		>
			<div className="d-room">
				<StartRoom night={night} camera={1} titles={shelf}>
					<Light grade={grade} />
				</StartRoom>
				<div aria-hidden className="d-veil" />
			</div>
			<div className="d-over">{children}</div>
		</section>
	)
}
