// Every card about a title shows its poster and its GoodWatch score with the emoji and word ("83 · Great"), in the
// private card and its channel copy, within Discord's limits.
import "../title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { test } from "node:test"
import { type Component, componentCount, EPHEMERAL, type GuestTitle, personCard } from "./cards.ts"

const { frameCard, randomGemCard, randomTropeCard, RANDOM_TROPES } =
	await import("./random-cards.ts")
const { scorecard } = await import("./addition-cards.ts")
const { nextCard } = await import("./watch-cards.ts")
const { ratePicker, writeConfirmation } = await import("./member-cards.ts")
const { titleStep } = await import("./trope-trail.ts")

const emojis = { GoodWatchScore8: "8008", GoodWatchScore9: "9009", Netflix: "1001" }
const all = (parts: Component[]): Component[] =>
	parts.flatMap((p) => [p, ...all(p.components ?? []), ...(p.accessory ? [p.accessory] : [])])
const film = (n: number, extra: Partial<GuestTitle> = {}): GuestTitle => ({
	id: "movie:" + n,
	name: "Film " + n,
	year: 2000 + n,
	runtime_minutes: 100,
	poster_url: `https://image.tmdb.org/t/p/w342/p${n}.jpg`,
	backdrop_url: `https://image.tmdb.org/t/p/w780/b${n}.jpg`,
	goodwatch_score: 83,
	availability: {
		offers: [
			{
				service_id: 8,
				name: "Netflix",
				offer_type: "flatrate",
				stream_link: "",
				url: "https://n.test",
			},
		],
	},
	...extra,
})
type Card = { flags: number; components: Component[] }
/** Discord's limits on the whole message, and the poster and score the owner asked for on every title card. */
function check(card: Card, options: { posters?: string[]; hero?: string; score?: RegExp } = {}) {
	const parts = all(card.components)
	assert.ok(componentCount(card.components) <= 40)
	for (const p of parts) {
		if (typeof p.custom_id === "string") assert.ok(p.custom_id.length <= 100, p.custom_id)
		if (p.type === 12) assert.ok((p.items as unknown[]).length <= 10)
	}
	const pictures = parts.flatMap((p) =>
		p.type === 11
			? [(p.media as { url: string }).url]
			: p.type === 12
				? (p.items as { media: { url: string } }[]).map((i) => i.media.url)
				: [],
	)
	for (const picture of pictures) assert.equal(new URL(picture).protocol, "https:")
	for (const poster of options.posters ?? []) assert.ok(pictures.includes(poster), poster)
	if (options.hero) assert.equal(parts.find((p) => p.type === 12) && pictures[0], options.hero)
	assert.match(JSON.stringify(card), options.score ?? /<:GoodWatchScore8:8008> \*\*83 · Great\*\*/)
}

test("A person's credits show each title's poster beside it and its full score, within 40 components", () => {
	const known = Array.from({ length: 10 }, (_, i) => film(i + 1))
	const person = {
		person_id: 5,
		name: "Someone",
		url: "https://goodwatch.app/person/5",
		profile_url: "https://image.tmdb.org/t/p/w185/face.jpg",
		known_for_department: "Acting",
		known_for: known,
	}
	for (const share of [false, true]) {
		const card = personCard(person, share, { emojis, note: "Also a director" })
		check(card, { posters: known.slice(0, 3).map((t) => t.poster_url!) })
		const rows = card.components[0].components!.filter(
			(c) => c.type === 9 && c.accessory?.type === 11,
		)
		// The portrait, then a row per credit while 40 components allow.
		assert.ok(rows.length >= 9)
		assert.match(
			String(rows[1].components![0].content),
			/^### 1 · Film 1 \(2001\)\n<:GoodWatchScore8:8008> \*\*83 · Great\*\*/,
		)
		assert.equal(Boolean(card.flags & EPHEMERAL), !share)
		assert.equal(JSON.stringify(card).includes("Share to channel"), !share)
	}
})

test("/random trope shows its defining titles as posters with their scores, private and shared", () => {
	const trope = RANDOM_TROPES[0]
	const titles = [film(1), film(2), film(3)]
	for (const share of [false, true]) {
		const card = randomTropeCard(trope, "A paragraph.", titles, {
			only: false,
			url: "https://goodwatch.app/all/tropes/x",
			share,
			emojis,
		})
		check(card, { posters: titles.map((t) => t.poster_url!) })
		assert.match(
			JSON.stringify(card),
			/\*\*1\*\*  \[Film 1 \(2001\)\]\(https:\/\/goodwatch\.app\/movie\/1-film-1\)  ·  <:GoodWatchScore8/,
		)
		assert.equal(/"label":"Random"|Share to channel/.test(JSON.stringify(card)), !share)
	}
})

test("/random gem leads with the backdrop, then the poster and score", () => {
	const t = film(4)
	const card = randomGemCard(t, {
		where: "Netflix · United States",
		ratings: 4000,
		country: "US",
		only: false,
		emojis,
	})
	check(card, { posters: [t.poster_url!], hero: t.backdrop_url! })
})

test("/random frame shows the poster and score once revealed, and never before", () => {
	const t = film(155)
	const image = "/dqK9Hag1054tghRQSqLSfrkvQnA.jpg"
	for (const share of [false, true]) {
		const revealed = frameCard(t, image, {
			country: "US",
			share,
			revealed: true,
			only: false,
			emojis,
		})
		check(revealed, { posters: [t.poster_url!] })
		const guess = JSON.stringify(
			frameCard(t, image, { country: "US", share, revealed: false, only: false, emojis }),
		)
		assert.doesNotMatch(guess, /Film 155|p155\.jpg|83 · Great/)
	}
})

test("Season scores lead with the show's backdrop, poster and score", () => {
	const show = film(1396, { id: "show:1396" })
	const card = scorecard(
		show,
		[{ number: 1, score: 8.7 }],
		0,
		undefined,
		undefined,
		0,
		"US",
		emojis,
	)
	check(card, { posters: [show.poster_url!], hero: show.backdrop_url! })
	assert.match(JSON.stringify(card), /Season 1   ·   \*\*8\.7\*\*/)
})

test("The trope trail's title step names the title's score beside its poster", () => {
	const t = film(7, { tags: [] })
	check(titleStep({ steps: [{ kind: "title", id: t.id }] }, t, new Map(), emojis), {
		posters: [t.poster_url!],
	})
})

test("Rate shows the poster and score; the reply after a rating shows both scores with their emojis", () => {
	const t = film(8)
	check(ratePicker(t, null, undefined, emojis), { posters: [t.poster_url!] })
	const done = writeConfirmation(
		t,
		"00000000-0000-4000-8000-000000000000",
		"rate",
		9,
		true,
		undefined,
		emojis,
	)
	check(done, { posters: [t.poster_url!], hero: t.backdrop_url! })
	assert.match(JSON.stringify(done), /Rated <:GoodWatchScore9:9009> \*\*9 · /)
})

test("/next shows each show's poster, score and episode; its channel copy keeps them without member parts", () => {
	const rows = [1, 2].map((n) => ({
		title: film(n, { id: "show:" + n }),
		episode: { season: 2, number: n, name: "Episode " + n },
	}))
	const mine = nextCard(rows, "US", false, emojis)
	check(mine, { posters: rows.map((r) => r.title.poster_url!) })
	assert.match(JSON.stringify(mine), /S2 E1 · Episode 1.*Where to watch/)
	assert.match(JSON.stringify(mine), /Share to channel/)
	const shared = nextCard(rows, "US", true, emojis, true)
	check(shared, { posters: rows.map((r) => r.title.poster_url!) })
	assert.equal(shared.flags & EPHEMERAL, 0)
	assert.match(JSON.stringify(shared), /S2 E1 · Episode 1/)
	assert.doesNotMatch(JSON.stringify(shared), /Share to channel|Where to watch|gw1:open:n/)
})

test("/new shows its service's logo with its posters and full scores", async () => {
	const { newCard, localBrands } = await import("./addition-cards.ts")
	const titles = [film(1), film(2), film(3)]
	for (const share of [false, true]) {
		const card = newCard("US", localBrands([8])[0], titles, emojis, share)
		check(card, { posters: titles.map((t) => t.poster_url!) })
		assert.match(JSON.stringify(card), /-# <:Netflix:1001> United States · Best scores/)
	}
})
