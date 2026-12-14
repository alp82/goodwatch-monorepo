import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"
import { weeklyOffUrl } from "./weekly-off.ts"
import { weeklyEnabled } from "./weekly.server.ts"

// Exercise both controls and the signed POST with the same in-memory settings writer.
async function controls() {
	const stubs: Record<string, string> = {
		"~/utils/auth": 'export const getUserIdFromRequest=async()=>"member",useUser=()=>({})',
		"~/server/user-settings.server":
			'export const data={},setUserSettings=async({user_id,settings})=>{if(user_id!=="member") throw Error();Object.assign(data,settings);return {rowcount:1}}',
		"~/routes/api.user-settings.get":
			'import {data} from "~/server/user-settings.server"; export const useUserSettings=()=>({data}), queryKeyUserSettings=[]',
		"~/telemetry/product-analytics.server":
			"export const events=[],captureProductEvent=(...args)=>events.push(args),analyticsAction=f=>f",
		"~/domain/member-paths": 'export const SETTINGS_PATHS={inbox:"/settings/inbox"}',
		"~/server/media-context.server":
			"export const saveMediaPreferences=null,currentSavedMediaPreferences=null",
		"~/server/media-preferences-store.server":
			"export class MediaPreferencesConflict extends Error{}",
		"~/utils/media-language": "export const parseLocalizationPair=()=>null",
		"./api.streaming-providers": "export const queryKeyStreamingProviders=[]",
		"~/ui/selection/Segmented": 'export const Segmented="segmented"',
		"~/ui/button/PrimaryButton": 'export const PrimaryButton="button"',
		"~/utils/headers": "export const pageHeaders={}",
		"@remix-run/react":
			'export const Link="a",Form="form",useActionData=null,useLoaderData=null,useNavigation=null,useSearchParams=null',
		"@remix-run/node": "export const json=Response.json.bind(Response)",
		"@tanstack/react-query":
			"export const useMutation=()=>({mutate:args=>pending.push(args)}),pending=[],useQueryClient=()=>({})",
	}
	const result = await build({
		stdin: {
			resolveDir: import.meta.dirname,
			contents: `
 export {WeeklyChoice} from "../../ui/inbox/WeeklyChoice"
 export {data} from "~/server/user-settings.server"
 export {events} from "~/telemetry/product-analytics.server"
 export {pending} from "@tanstack/react-query"
 export {action as save} from "../../routes/api.user-settings.set"
 export {action as unsubscribe,loader} from "../../routes/email.weekly-off"`,
		},
		alias: { "~": import.meta.dirname + "/../.." },
		define: { "process.env.BETTER_AUTH_SECRET": JSON.stringify("fixture") },
		bundle: true,
		platform: "node",
		format: "esm",
		write: false,
		jsx: "automatic",
		plugins: [
			{
				name: "fixture",
				setup(b) {
					b.onResolve({ filter: /.*/ }, ({ path }) =>
						path in stubs ? { path, namespace: "stub" } : undefined,
					)
					b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] }))
				},
			},
		],
	})
	return import(
		"data:text/javascript;base64," + Buffer.from(result.outputFiles[0].text).toString("base64")
	)
}

test("the bell, Settings and one-click POST can all stop the next Weekly email", async () => {
	const { WeeklyChoice, data, events, pending, save, unsubscribe, loader } = await controls()
	const enabled = () => weeklyEnabled("member", async () => [{ value: data.weekly_email }])
	const click = async (bell: boolean, value: string) => {
		const root = WeeklyChoice(bell ? { onClose: () => {} } : {})
		function visit(node: any): boolean {
			if (node?.type === "button") {
				node.props.onClick()
				return true
			}
			if (node?.type === "segmented") {
				node.props.onChange(value)
				return true
			}
			return [node?.props?.children]
				.flat()
				.some((child) => child && typeof child === "object" && visit(child))
		}
		assert.ok(visit(root), "Missing Weekly control")
		const body = pending.shift()
		assert.deepEqual(body, { settings: { weekly_email: value } })
		await save({
			request: new Request("https://goodwatch.app/api/user-settings/set", {
				method: "POST",
				body: JSON.stringify(body),
			}),
		})
		assert.equal(await enabled(), value === "weekly")
	}
	assert.equal(await enabled(), false)
	await click(true, "weekly")
	await click(true, "off")
	await click(false, "weekly")
	await click(false, "off")
	await click(true, "weekly")
	const url = weeklyOffUrl("https://goodwatch.app", "member", "fixture")
	await loader({ request: new Request(url) })
	assert.equal(await enabled(), true)
	const response = await unsubscribe({
		request: new Request(url, {
			method: "POST",
			body: new URLSearchParams("List-Unsubscribe=One-Click"),
		}),
	})
	assert.equal(response.status, 200)
	assert.equal(await enabled(), false)
	assert.deepEqual(events.at(-1), ["member", "weekly email switched", { on: false, from: "email" }])
	assert.deepEqual(events[0], ["member", "weekly email switched", { on: true, from: "settings" }])
})
