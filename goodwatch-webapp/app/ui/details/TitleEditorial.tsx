import editorials from "~/content/title-editorial.json"

export function TitleEditorial({ mediaType, tmdbId }: { mediaType: string; tmdbId: number }) {
	const key = `${mediaType}:${tmdbId}`
	if (!Object.prototype.hasOwnProperty.call(editorials, key)) return null
	const entry = editorials[key as keyof typeof editorials]
	return (
		<section
			aria-label="Viewing recommendation"
			className="flex flex-col gap-3 border-t border-white/10 pt-5"
		>
			<h3 className="text-xl font-semibold text-white">{entry.title}</h3>
			<p className="leading-relaxed text-gray-200">{entry.recommendation}</p>
			<p className="leading-relaxed text-gray-300">{entry.caveat}</p>
			<h4 className="font-semibold text-white">Two other ways to spend the evening</h4>
			<ul className="flex flex-col gap-3 text-gray-200">
				{entry.alternatives.map(([title, path, reason]) => (
					<li key={path}>
						<a href={path} className="text-amber-200 underline">
							{title}
						</a>
						{" — "}
						{reason}
					</li>
				))}
			</ul>
			<p className="text-sm leading-relaxed text-gray-400">
				Research-based recommendation, checked December 4, 2026 by GoodWatch’s AI coding assistant
				against catalog data and{" "}
				<a href={entry.source} className="underline">
					official descriptions
				</a>
				; no first-hand viewing claimed. These judgments are separate from the model-inferred
				fingerprint and fit cards. Use the country selector and Where to watch for current offers;
				availability varies by country and season.
			</p>
		</section>
	)
}
