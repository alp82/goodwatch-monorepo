import type { MetaFunction } from "@remix-run/node"
import { type PageMeta, buildMeta } from "~/utils/meta"
import { PageTitle } from "~/ui/heading"

export { pageHeaders as headers } from "~/utils/headers"

export const meta: MetaFunction = () => {
	const pageMeta: PageMeta = {
		title: "Disclaimer | GoodWatch",
		description: "Legal disclaimer and impressum for GoodWatch",
		url: "https://goodwatch.app/disclaimer",
		image: "https://goodwatch.app/images/heroes/hero-movies.png",
		alt: "GoodWatch Disclaimer",
	}

	return buildMeta({ pageMeta, items: [] })
}

export default function Disclaimer() {
	return (
		<div className="flex flex-col items-center mt-0 py-2 md:py-4 lg:py-8">
			<PageTitle className="mb-8 text-3xl">GoodWatch Disclaimer</PageTitle>

			<h2 className="mb-4 text-2xl">Impressum</h2>
			<section className="prose prose-invert lg:prose-xl mx-auto">
				<p>
					<span className="block">Alper Ortac</span>
					<span className="block">Kassel, Germany</span>
					<span className="block">
						<a href="mailto:hello@goodwatch.app">hello@goodwatch.app</a>
					</span>
				</p>
			</section>

			<h2 className="mt-16 mb-4 text-2xl">Legal Disclaimer</h2>
			<section className="prose prose-invert lg:prose-xl mx-auto w-full max-w-3xl space-y-4 px-6 leading-relaxed">
				<p>
					GoodWatch (goodwatch.app) shows information about movies and TV shows and links to where
					they stream. Trailers and other promotional videos play through YouTube’s own embedded
					player. GoodWatch does not host or stream movies or episodes.
				</p>
				<p>
					Information and streaming availability may change or be incomplete. Please check the
					streaming service for current availability and terms.
				</p>
			</section>
		</div>
	)
}
