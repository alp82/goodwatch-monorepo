import type { MetaFunction } from "@remix-run/node"
import { useState } from "react"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { PageTitle } from "~/ui/heading"
import { Kicker, MoreLink, Question } from "~/ui/info-page"
import { WRAP } from "~/ui/my-pages/style"
import { assetUrl } from "~/utils/asset-url"
import { buildMeta } from "~/utils/meta"

export { pageHeaders as headers } from "~/utils/headers"

export const meta: MetaFunction = () =>
	buildMeta({
		pageMeta: {
			title: "YepWatch | Find a movie together with GoodWatch",
			description:
				"Invite friends to a YepWatch room, vote in private and see which movies and shows everyone likes. Join in a browser or try the Android or iOS beta.",
			url: "https://goodwatch.app/yepwatch",
			image: "https://goodwatch.app/images/yepwatch/05-match.webp",
			alt: "YepWatch on GoodWatch · Find a movie you all want to watch.",
		},
	})

function trackLink(action: "browser" | "android" | "testflight") {
	captureProductEvent("yepwatch link clicked", { action })
}
const web = "https://yepwatch.com/"
const android = "https://yepwatch.com/android-test.html"
const ios = "https://testflight.apple.com/join/V2gzwSFA"
const steps = [
	["02-couch-setup", "Invite friends", "Choose your streaming services, then share a room link."],
	["03-yep", "Vote in private", "Everyone swipes Yep or Nope on their own phone."],
	["05-match", "Find a match", "See which movies or shows got a Yep from everyone."],
	[
		"08-decided",
		"Pick one together",
		"Propose a match, agree on a title and see where it streams.",
	],
]
export default function YepWatch() {
	const [step, show] = useState(2)
	return (
		<div
			className={
				WRAP +
				" pt-7 sm:pt-12 pb-12 [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-white"
			}
		>
			<div className="grid items-center gap-6 lg:grid-cols-[1fr_0.85fr]">
				<div>
					<div className="flex items-center gap-3">
						<img
							className="size-11 rounded-xl"
							src={assetUrl("/images/yepwatch/icon.webp")}
							alt=""
						/>
						<Kicker>YepWatch</Kicker>
					</div>
					<PageTitle className="mt-4 max-w-xl text-4xl leading-[1.05] tracking-tight text-balance sm:text-6xl">
						Find a movie you all want to watch.
					</PageTitle>
					<p className="mt-4 max-w-lg sm:text-lg text-gray-300">
						Share a room, vote on your own phones and see what you agree on. Friends can join in a
						browser without signing up.
					</p>
					<PrimaryButton
						href={web}
						onClick={() => trackLink("browser")}
						target="_blank"
						rel="noreferrer"
						variant="rect"
						className="mt-4 inline-flex min-h-12 items-center px-5 hover:bg-amber-800!"
					>
						Open YepWatch in your browser
					</PrimaryButton>
					<div className="mt-1.5 -mb-2.5 flex flex-wrap gap-x-6 text-sm [&_a]:min-h-10">
						<MoreLink to={android} onClick={() => trackLink("android")}>
							Android · Google Play beta
						</MoreLink>
						<MoreLink to={ios} onClick={() => trackLink("testflight")}>
							iPhone · TestFlight
						</MoreLink>
					</div>
				</div>
				<div className="relative isolate flex justify-center py-2">
					<div className="absolute inset-0 -z-10 bg-radial from-amber-500/15 to-transparent to-70%" />
					{[-1, 1, 0].map((offset) => {
						const i = (step + offset + steps.length) % steps.length
						return (
							<button
								type="button"
								key={offset}
								aria-label={offset ? "Show " + steps[i][1] : "Next screenshot"}
								onClick={() => show(offset ? i : (i + 1) % steps.length)}
								className={
									"w-[31%] sm:w-[36%] max-w-52 rounded-[1.6rem] shadow-2xl ring-4 ring-gray-700 " +
									(offset === 0
										? "relative"
										: "absolute top-[10%] scale-[.82] brightness-75 " +
											(offset < 0
												? "-translate-x-[80%] -rotate-12"
												: "translate-x-[80%] rotate-12"))
								}
							>
								<img
									className="h-auto w-full rounded-[1.6rem]"
									alt={steps[i][1]}
									loading={offset === 0 ? "eager" : "lazy"}
									width={540}
									height={1200}
									src={assetUrl(`/images/yepwatch/${steps[i][0]}.webp`)}
								/>
							</button>
						)
					})}
				</div>
			</div>
			<div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
				{steps.map(([, title, detail], i) => (
					<button
						type="button"
						key={title}
						aria-pressed={i === step}
						className="rounded-2xl bg-white/5 p-4 text-left ring-1 ring-white/10 hover:bg-white/10 aria-pressed:ring-amber-400"
						onClick={() => show(i)}
					>
						<b>
							<span className="mr-2 text-amber-400">{i + 1}.</span>
							{title}
						</b>
						<span className="block mt-2 text-sm text-gray-300">{detail}</span>
					</button>
				))}
			</div>
			<div className="mt-8 divide-y divide-white/10 rounded-2xl ring-1 ring-white/10 [&_summary]:-my-2 [&_summary]:min-h-10">
				<Question q="Can I use my GoodWatch account?">
					Yes. Sign in to bring your streaming services and taste to YepWatch. Guests can join with
					just the room link.
				</Question>
				<Question q="Can friends see my votes?">
					Your Yep and Nope votes stay private. Everyone sees the matches.
				</Question>
			</div>
		</div>
	)
}
