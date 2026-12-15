// What Talk shows before the reader's own stream lands (spec, section 7). The loader's guest preview is the first
// view of Best on the title or list as a whole. A preview the loader didn't get (late, or a failed read) is null:
// unknown, never "Nobody has talked about it yet". The section then waits in its loading state while the stream is
// read after paint.
import type { Sort } from "~/domain/talk"

export function firstView<P>(preview: P | null, view: { episode: boolean; sort: Sort }): P | null {
	return view.episode || view.sort !== "best" ? null : preview
}

/** Whether this reader's stream is read from /api/talk after paint rather than left to the preview. */
export function readsStream(reader: {
	signedIn: boolean
	episode: boolean
	sort: Sort
	list: boolean
	/** Show pages load the full stream, including spoiler covers omitted from the preview. */
	show: boolean
	preview: unknown
}) {
	return (
		reader.signedIn ||
		reader.episode ||
		reader.sort !== "best" ||
		reader.list ||
		reader.show ||
		reader.preview === null
	)
}
