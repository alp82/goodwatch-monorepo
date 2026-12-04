// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant p: the painted room behind the title card.
// The real room (ui/start/room) with its shelf covers, lit per spark (Light.tsx: the room's own grades, a trope's
// color softly). The room's sheet places the painting from the numbers p.css sets on `.start-stage.p-stage`:
// - on a wide screen the painting is narrower than the screen and hangs high: the name stands on the wall, the tags
//   and the dice over the window, the sofa shows whole under the dice, and the first row of posters stands on the
//   floor in front of it. The bookcases fade into the night at the painting's sides instead of framing the screen;
// - on a phone the name stands on the wall, the sofa shows under it, and the tags and the dice stand on the floor.
import type { CSSProperties, ReactNode } from "react"
import type { Grade } from "~/ui/start/lighting/grades"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"
import { StartRoom } from "~/ui/start/room/StartRoom"
import { START_ROOM, START_ROOM_PHONE } from "~/ui/start/room/scene"
import { sceneStyle } from "~/ui/start/stage/placement"
import { Light } from "./Light"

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
		<section aria-labelledby={labelledBy} className="start-stage p-stage" style={SCENE_STYLE}>
			<div className="p-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<Light grade={grade} />
				</StartRoom>
				<div aria-hidden className="p-veil" />
				{hue && (
					<div aria-hidden key={hue} className="p-glow" style={{ "--p-hue": hue } as CSSProperties} />
				)}
			</div>
			<div className="p-stage-in">{children}</div>
		</section>
	)
}
