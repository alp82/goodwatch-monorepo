// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant p: the titles of "Loved one of these?".
// Fourteen lanes, four famous titles each: a row takes one title from every lane, so any one row spans science
// fiction, sitcoms, love stories, the big dramas, animation, action, comedy, fantasy, thrillers, horror, the canon
// and animated series, movies and shows, 1943 to 2023. "Others" moves every lane on by one. Resolved from the catalog
// on 2026-12-03 through the kit's read (`/prototype/start-recs?loved=…` answers the loved titles as cards).
import type { SparkTitle } from "~/prototype/start/kit"

const t = (
	media_type: SparkTitle["media_type"],
	tmdb_id: number,
	title: string,
	release_year: number,
	score: number,
	poster_path: string,
	href: string,
): SparkTitle => ({ media_type, tmdb_id, title, release_year, poster_path, backdrop_path: null, score, href })

/** A lane's four titles, the best known first. The lanes stand in the row's order. */
export const LANES: readonly (readonly SparkTitle[])[] = [
	// Big-idea science fiction and time travel
	[
		t("movie", 27205, "Inception", 2010, 84, "/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg", "/movie/27205-inception"),
		t("movie", 603, "The Matrix", 1999, 82, "/dXNAPwY7VrqMAo51EKhhCJfaGb5.jpg", "/movie/603-the-matrix"),
		t("movie", 157336, "Interstellar", 2014, 80, "/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg", "/movie/157336-interstellar"),
		t("movie", 105, "Back to the Future", 1985, 89, "/vN5B5WgYscRGcQpVhHl6p9DDTP0.jpg", "/movie/105-back-to-the-future"),
	],
	// Comfort comedies in half hours
	[
		t("show", 1668, "Friends", 1994, 80, "/2koX1xLkpTQM4IZebYvKysFW1Nh.jpg", "/show/1668-friends"),
		t("show", 2316, "The Office", 2005, 80, "/7DJKHzAi83BmQrWLrYYOqcoKfhR.jpg", "/show/2316-the-office"),
		t("show", 48891, "Brooklyn Nine-Nine", 2013, 84, "/mpjlDzVjp7oyHUe2LaF9ltKe6f1.jpg", "/show/48891-brooklyn-nine-nine"),
		t("show", 97546, "Ted Lasso", 2020, 82, "/uRHsiw1wLxPHFXkkv4Ix1s0O6f4.jpg", "/show/97546-ted-lasso"),
	],
	// Love stories
	[
		t("movie", 597, "Titanic", 1997, 79, "/9xjZS2rlVxm8SFx8kPC3aIGCOYQ.jpg", "/movie/597-titanic"),
		t("movie", 4348, "Pride & Prejudice", 2005, 85, "/o8UhmEbWPHmTUxP0lMuCoqNkbB3.jpg", "/movie/4348-pride-prejudice"),
		t("movie", 313369, "La La Land", 2016, 87, "/uDO8zWDhfWwoFdKS4fzkUJt0Rf0.jpg", "/movie/313369-la-la-land"),
		t("movie", 639, "When Harry Met Sally...", 1989, 82, "/rFOiFUhTMtDetqCGClC9PIgnC1P.jpg", "/movie/639-when-harry-met-sally"),
	],
	// The big dramas everyone talked about
	[
		t("show", 1396, "Breaking Bad", 2008, 93, "/anFx9aTOOYqgS3v7x3R84Kz67ly.jpg", "/show/1396-breaking-bad"),
		t("show", 1399, "Game of Thrones", 2011, 87, "/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg", "/show/1399-game-of-thrones"),
		t("show", 1398, "The Sopranos", 1999, 92, "/rTc7ZXdroqjkKivFPvCPX0Ru7uw.jpg", "/show/1398-the-sopranos"),
		t("show", 76331, "Succession", 2018, 88, "/z0XiwdrCQ9yVIr4O0pxzaAYRxdW.jpg", "/show/76331-succession"),
	],
	// Animated films for every age
	[
		t("movie", 129, "Spirited Away", 2001, 93, "/jUo8cNmU400WtZiJss45HNXlQ2e.jpg", "/movie/129-spirited-away"),
		t("movie", 862, "Toy Story", 1995, 92, "/uXDfjJbdP4ijW5hWSBrPrlKpxab.jpg", "/movie/862-toy-story"),
		t("movie", 808, "Shrek", 2001, 85, "/zscUsmzDJFZjUY8f8BQqMSWlmNQ.jpg", "/movie/808-shrek"),
		t("movie", 354912, "Coco", 2017, 87, "/6Ryitt95xrO8KXuqRGm1fUuNwqF.jpg", "/movie/354912-coco"),
	],
	// Action with weight
	[
		t("movie", 155, "The Dark Knight", 2008, 90, "/qJ2tW6WMUDux911r6m7haRef0WH.jpg", "/movie/155-the-dark-knight"),
		t("movie", 76341, "Mad Max: Fury Road", 2015, 88, "/ulcAi4dKpAjHwYGS08vNyx9H6I9.jpg", "/movie/76341-mad-max-fury-road"),
		t("movie", 562, "Die Hard", 1988, 84, "/7Bjd8kfmDSOzpmhySpEhkUyK2oH.jpg", "/movie/562-die-hard"),
		t("movie", 98, "Gladiator", 2000, 79, "/aDb548BOkFfI4nFm0kx8A3Ezh7H.jpg", "/movie/98-gladiator"),
	],
	// Shows with a hook
	[
		t("show", 66732, "Stranger Things", 2016, 83, "/uOOtwVbSr4QDjAGIifLDwpb2Pdl.jpg", "/show/66732-stranger-things"),
		t("show", 42009, "Black Mirror", 2011, 80, "/seN6rRfN0I6n8iDXjlSMk1QjNcq.jpg", "/show/42009-black-mirror"),
		t("show", 100088, "The Last of Us", 2023, 80, "/dmo6TYuuJgaYinXBPjrgG9mB5od.jpg", "/show/100088-the-last-of-us"),
		t("show", 93405, "Squid Game", 2021, 74, "/1QdXdRYfktUSONkl1oD5gc6Be0s.jpg", "/show/93405-squid-game"),
	],
	// Films that leave you lighter
	[
		t("movie", 13, "Forrest Gump", 1994, 83, "/Cw4hIUIAmSYfK9QfaUW5igp9La.jpg", "/movie/13-forrest-gump"),
		t("movie", 278, "The Shawshank Redemption", 1994, 89, "/9cqNxx0GxF0bflZmeSMuL5tnGzr.jpg", "/movie/278-the-shawshank-redemption"),
		t("movie", 489, "Good Will Hunting", 1997, 85, "/z2FnLKpFi1HPO7BEJxdkv6hpJSU.jpg", "/movie/489-good-will-hunting"),
		t("movie", 37165, "The Truman Show", 1998, 88, "/vuza0WqY239yBXOadKlGwJsZJFE.jpg", "/movie/37165-the-truman-show"),
	],
	// Comedies
	[
		t("movie", 8363, "Superbad", 2007, 80, "/ek8e8txUyUwd2BNqj6lFEerJfbq.jpg", "/movie/8363-superbad"),
		t("movie", 10625, "Mean Girls", 2004, 74, "/2ZkuQXvVhh45uSvkBej4S7Ix1NJ.jpg", "/movie/10625-mean-girls"),
		t("movie", 18785, "The Hangover", 2009, 77, "/A0uS9rHR56FeBtpjVki16M5xxSW.jpg", "/movie/18785-the-hangover"),
		t("movie", 120467, "The Grand Budapest Hotel", 2014, 87, "/eWdyYQreja6JGCzqHWXpWHDrrPo.jpg", "/movie/120467-the-grand-budapest-hotel"),
	],
	// Other worlds
	[
		t("movie", 120, "The Lord of the Rings: The Fellowship of the Ring", 2001, 91, "/6oom5QYQ2yQTMJIbnvbkBL9cHo6.jpg", "/movie/120-the-lord-of-the-rings-the-fellowship-of-the-ring"),
		t("movie", 671, "Harry Potter and the Philosopher's Stone", 2001, 76, "/wuMc08IPKEatf9rnMNXvIDxqP4W.jpg", "/movie/671-harry-potter-and-the-philosophers-stone"),
		t("movie", 22, "Pirates of the Caribbean: The Curse of the Black Pearl", 2003, 76, "/poHwCZeWzJCShH7tOjg8RIoyjcw.jpg", "/movie/22-pirates-of-the-caribbean-the-curse-of-the-black-pearl"),
		t("movie", 11, "Star Wars", 1977, 89, "/fai0rspsNeJCS69wHNjOdWxcI7P.jpg", "/movie/11-star-wars"),
	],
	// Twists and tension
	[
		t("movie", 496243, "Parasite", 2019, 93, "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg", "/movie/496243-parasite"),
		t("movie", 550, "Fight Club", 1999, 81, "/jSziioSwPVrOy9Yow3XhWIBDjq1.jpg", "/movie/550-fight-club"),
		t("movie", 210577, "Gone Girl", 2014, 83, "/ts996lKsxvjkO2yiYG0ht4qAicO.jpg", "/movie/210577-gone-girl"),
		t("movie", 546554, "Knives Out", 2019, 85, "/pThyQovXQrw2m0s9x82twj48Jq4.jpg", "/movie/546554-knives-out"),
	],
	// Scares
	[
		t("movie", 419430, "Get Out", 2017, 85, "/tFXcEccSQMf3lfhfXKSU9iRBpa3.jpg", "/movie/419430-get-out"),
		t("movie", 694, "The Shining", 1980, 78, "/uAR0AWqhQL1hQa69UDEbb2rE5Wx.jpg", "/movie/694-the-shining"),
		t("movie", 348, "Alien", 1979, 89, "/vfrQk5IPloGg1v9Rzbh2Eg3VGyM.jpg", "/movie/348-alien"),
		t("movie", 447332, "A Quiet Place", 2018, 82, "/nAU74GmpUk7t5iklEp3bufwDq4n.jpg", "/movie/447332-a-quiet-place"),
	],
	// The canon
	[
		t("movie", 238, "The Godfather", 1972, 95, "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg", "/movie/238-the-godfather"),
		t("movie", 680, "Pulp Fiction", 1994, 91, "/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg", "/movie/680-pulp-fiction"),
		t("movie", 769, "GoodFellas", 1990, 91, "/9OkCLM73MIU2CrKZbqiT8Ln1wY2.jpg", "/movie/769-goodfellas"),
		t("movie", 289, "Casablanca", 1943, 93, "/lGCEKlJo2CnWydQj7aamY7s1S7Q.jpg", "/movie/289-casablanca"),
	],
	// Animated series
	[
		t("show", 246, "Avatar: The Last Airbender", 2005, 97, "/yaGt4GIutpbXHsv48tWceWg6s56.jpg", "/show/246-avatar-the-last-airbender"),
		t("show", 1429, "Attack on Titan", 2013, 93, "/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg", "/show/1429-attack-on-titan"),
		t("show", 13916, "Death Note", 2006, 95, "/tCZFfYTIwrR7n94J6G14Y4hAFU6.jpg", "/show/13916-death-note"),
		t("show", 94605, "Arcane", 2021, 91, "/87C0wecB8bHb1PsrKBI4kJiEkgV.jpg", "/show/94605-arcane"),
	],
]

/** How many rows the lanes make before the page's own titles take a turn. */
export const LANE_DEALS = 4
