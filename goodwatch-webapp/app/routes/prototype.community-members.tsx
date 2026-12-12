// PROTOTYPE - throwaway. Question: how does a member find other members and follow them? Five places it can happen,
// switchable with ?variant=, each shown with 0, 1, 3 or 30 people involved (?people=). Members are made up (no follow
// tables exist); titles are real and copied into the page, so it reads nothing and writes nothing.
import type { MetaFunction } from "@remix-run/node"
import { useSearchParams } from "@remix-run/react"
import { CROWDS, type Crowd, MEMBERS } from "~/prototype/community-members/data"
import {
	FollowProvider,
	SampleNote,
	Switcher,
	type VariantInfo,
} from "~/prototype/community-members/kit"
import MembersPage from "~/prototype/community-members/variants/MembersPage"
import ProfileFollow from "~/prototype/community-members/variants/ProfileFollow"
import SearchBoards from "~/prototype/community-members/variants/SearchBoards"
import TasteNeighbors from "~/prototype/community-members/variants/TasteNeighbors"
import TitleMembers from "~/prototype/community-members/variants/TitleMembers"

export function loader() {
	if (process.env.NODE_ENV === "production") throw new Response("Not found", { status: 404 })
	return null
}

export const meta: MetaFunction = () => [
	{ title: "Finding members prototype" },
	{ name: "robots", content: "noindex, nofollow" },
]

const VARIANTS: (VariantInfo & { Page: typeof MembersPage })[] = [
	{ key: "taste", label: "Neighbors on your Taste page", Page: TasteNeighbors },
	{ key: "members", label: "A Members page", Page: MembersPage },
	{ key: "title", label: "Members on a title page", Page: TitleMembers },
	{ key: "profile", label: "Follow on a profile", Page: ProfileFollow },
	{ key: "search", label: "Search and monthly boards", Page: SearchBoards },
]

export default function CommunityMembersPrototype() {
	const [params] = useSearchParams()
	const variant = VARIANTS.find((v) => v.key === params.get("variant")) ?? VARIANTS[0]
	// No ?people= means the full crowd: Number(null) would be 0, the empty state.
	const asked = Number(params.get("people") ?? 30)
	const crowd: Crowd = (CROWDS as readonly number[]).includes(asked) ? (asked as Crowd) : 30
	const members = MEMBERS.slice(0, crowd)
	const { Page } = variant
	return (
		<FollowProvider>
			<main className="min-h-screen bg-gray-950">
				<Page members={members} />
				<div className="-mt-32 pb-36">
					<SampleNote />
				</div>
			</main>
			<Switcher variants={VARIANTS} current={variant.key} crowd={crowd} />
		</FollowProvider>
	)
}
