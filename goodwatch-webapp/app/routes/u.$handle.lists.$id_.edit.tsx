import { sharedLink } from "~/utils/shared-link"
import { blockedEitherWay } from "~/server/community/block.server"
// The editor for a saved share list: /u/:handle/lists/:id/edit, inside the profile layout (the header and the Profile
// row with Lists lit stay above it). Only the owner can open it; everyone else goes to the list page. A wrong or
// differently cased handle redirects to the canonical URL, and deleted lists answer 404. The underscore after $id
// keeps it out of the list page.
import { type LoaderFunctionArgs, type MetaFunction, json, redirect } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { tastePath } from "~/domain/member-paths"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { getList } from "~/server/share-lists/store.server"
import { getQuickPicks, resolveCardTitles } from "~/server/share-lists/titles.server"
import { getCachedProfileByUserId } from "~/server/share-lists/view.server"
import { publicOrigin, shareListEditPath, shareListPath } from "~/ui/share-card/links"
import { designOptions } from "~/ui/share-card/designs"
import { cardDate, listByline } from "~/ui/share-card/model"
import { SharedNotice } from "~/ui/share-list-editor/ShareFlow"
import { ShareListEditor } from "~/ui/share-list-editor/ShareListEditor"
import type { ListDraft } from "~/ui/share-list-editor/list-state"
import { getUserIdFromRequest } from "~/utils/auth"
import { parseAudience } from "~/domain/talk"
import { repo } from "~/server/talk/repo.server"
import { WhoCanComment } from "~/ui/talk/ListComments"
import { EDITOR_UNDER_ROW } from "./lists.new"

// A list or profile can come back (Undo, a restored account), so "not found" must never be cached.
const notFound = () =>
	new Response("Not found", {
		status: 404,
		headers: { "Cache-Control": "private, no-store" },
	})

export { pageHeaders as headers } from "~/utils/headers"

async function canonicalLoader({ params, request }: LoaderFunctionArgs) {
	const list = await getList(params.id ?? "")
	if (!list) throw notFound()
	const userId = await getUserIdFromRequest({ request })
	if (userId && (await blockedEitherWay(userId, list.userId))) throw notFound()
	const owner = await getCachedProfileByUserId(list.userId)
	if (!owner) throw notFound()

	if (userId !== list.userId)
		return redirect(shareListPath(owner.handle, list.id), {
			headers: { "Cache-Control": "private, no-store" },
		})
	if (list.collection)
		return redirect(`/lists/${list.id}`, {
			headers: { "Cache-Control": "private, no-store" },
		})
	if (params.handle !== owner.handle) return redirect(shareListEditPath(owner.handle, list.id), 301)

	const [items, quickPicks, talkList] = await Promise.all([
		resolveCardTitles(list.items),
		getQuickPicks(),
		repo.getList(list.id).catch(() => null),
	])
	const initial: ListDraft = {
		title: list.title,
		promptId: list.promptId,
		design: list.design,
		theme: list.theme,
		items,
		remixedFrom: list.remixedFrom,
	}
	return json(
		{
			designOptions,
			id: list.id,
			handle: owner.handle,
			initial,
			quickPicks,
			date: cardDate(new Date(list.createdAt)),
			comments: parseAudience(talkList?.comments),
			visibility: list.visibility,
		},
		{ headers: { "Cache-Control": "private, no-store" } },
	)
}

export const meta: MetaFunction<typeof loader> = ({ data }) => [
	{ title: `Edit ${data?.initial.title ?? "list"} · GoodWatch` },
	{ name: "robots", content: "noindex, nofollow" },
]

export default function EditShareList() {
	const { designOptions, id, handle, initial, quickPicks, date, comments, visibility } =
		useLoaderData<typeof loader>()
	const byline = listByline(handle)
	const path = shareListPath(handle, id)
	return (
		<>
			<div className={EDITOR_UNDER_ROW}>
				<ShareListEditor
					initial={initial}
					designOptions={designOptions}
					quickPicks={quickPicks}
					date={date}
					byline={byline}
					saveTarget={{ kind: "list", id }}
					back={tastePath(handle, "lists")}
					share={async () => {
						// Make sure the card image is current before the link gets pasted somewhere.
						navigator.sendBeacon?.("/api/og-image-warm", new Blob([path], { type: "text/plain" }))
						return await sharedLink(`${publicOrigin()}${path}`)
					}}
				/>
			</div>
			{visibility !== "private" && (
				<div className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
					<WhoCanComment listId={id} initial={comments} />
				</div>
			)}
			<SharedNotice />
		</>
	)
}

export const loader = presentCatalogLoader(canonicalLoader, { live: true })
