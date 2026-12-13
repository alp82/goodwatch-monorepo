// schema.org Review items for a title page's Movie or TVSeries (Talk spec, section 7, Q102): up to five from the guest
// preview. Only live, uncovered reviews go in (the preview holds nothing else); comments never do. No aggregateRating:
// there's no member average behind it.
import type { Card } from "~/domain/talk-stream"

export function reviewJsonLd(cards: readonly Card[], origin = "https://goodwatch.app") {
	return cards
		.filter(
			(c) =>
				c.kind === "review" &&
				c.text &&
				c.score != null &&
				!c.cover &&
				!c.deleted &&
				c.author.handle,
		)
		.slice(0, 5)
		.map((c) => ({
			"@type": "Review",
			author: {
				"@type": "Person",
				name: `@${c.author.handle}`,
				url: `${origin}/u/${c.author.handle}`,
			},
			reviewRating: { "@type": "Rating", ratingValue: c.score, bestRating: 10, worstRating: 1 },
			reviewBody: c.text,
			datePublished: new Date(c.at).toISOString().slice(0, 10),
		}))
}
