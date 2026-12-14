import { useCommunityOpened } from "~/ui/community/useCommunityOpened"
import type { MetaFunction } from "@remix-run/node"
import { WRAP } from "~/ui/my-pages/style"
export const meta: MetaFunction = () => [
	{ title: "Find members · GoodWatch" },
	{ name: "robots", content: "noindex, follow" },
]
export default function Page() {
	useCommunityOpened("find", "everyone")
	return <h1 className={`${WRAP} pt-6 text-3xl font-bold text-white`}>Find members</h1>
}
