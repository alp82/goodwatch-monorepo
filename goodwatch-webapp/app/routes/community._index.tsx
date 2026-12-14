import type { MetaFunction } from "@remix-run/node"
import { WRAP } from "~/ui/my-pages/style"
export const meta: MetaFunction = () => [
	{ title: "Activity · GoodWatch" },
	{ name: "robots", content: "noindex, follow" },
]
export default function Page() {
	return <h1 className={`${WRAP} pt-6 text-3xl font-bold text-white`}>Activity</h1>
}
