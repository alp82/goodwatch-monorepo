// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant v: the painted room behind the title card.
// The real room (ui/start/room) with its shelf covers, lit per spark (Light.tsx: the room's own grades, a trope's
// color softly). The room's sheet places the painting from the numbers v.css sets on `.start-stage.v-stage`:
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
	guest,
	children,
}: {
	grade: Grade
	/** The spark's own color, for the glow behind its name; null for none. */
	hue: string | null
	/** The covers on the room's bookcases. */
	shelf: readonly ShelfTitle[]
	labelledBy: string
	/** A guest's page (round 5): the rail's numbers, and the posters a little higher (v.css). */
	guest?: boolean
	children: ReactNode
}) {
	return (
		<section
			aria-labelledby={labelledBy}
			className="start-stage v-stage"
			style={SCENE_STYLE}
			{...(guest ? { "data-v-guest": "" } : {})}
		>
			<div className="v-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<Light grade={grade} />
				</StartRoom>
				<div aria-hidden className="v-veil" />
				{hue && (
					<div aria-hidden key={hue} className="v-glow" style={{ "--v-hue": hue } as CSSProperties} />
				)}
			</div>
			<div className="v-stage-in">{children}</div>
		</section>
	)
}
