// PROTOTYPE (start page, round 4) - throwaway, never merge. Browser-safe.
// Ready tastes to try on (README.md, "Round 4"): nine trios of loved titles everybody knows, each with a short human
// name. Resolved from the catalog on 2026-12-03 (`/prototype/start-recs?demo=1` answers the same list live, from
// recs.server.ts DEMO_SEEDS); pass `taste.loved` to `useRecs`.
import type { DemoTaste } from "./types"

export const DEMO_TASTES: readonly DemoTaste[] = [
	{
		"key": "space",
		"name": "Big ideas in space",
		"line": "Slow, vast, and it leaves you thinking.",
		"loved": [
			{
				"media_type": "movie",
				"tmdb_id": 157336,
				"title": "Interstellar",
				"release_year": 2014,
				"poster_path": "/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg",
				"backdrop_path": "/8sNiAPPYU14PUepFNeSNGUTiHW.jpg",
				"score": 80,
				"href": "/movie/157336-interstellar"
			},
			{
				"media_type": "movie",
				"tmdb_id": 329865,
				"title": "Arrival",
				"release_year": 2016,
				"poster_path": "/pEzNVQfdzYDzVK0XqxERIw2x2se.jpg",
				"backdrop_path": "/8MUZz7oPXQftFTslZpRP3CVMOoq.jpg",
				"score": 84,
				"href": "/movie/329865-arrival"
			},
			{
				"media_type": "movie",
				"tmdb_id": 335984,
				"title": "Blade Runner 2049",
				"release_year": 2017,
				"poster_path": "/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg",
				"backdrop_path": "/gNdLJU9TxrpGx4dkZidjys3fyy0.jpg",
				"score": 83,
				"href": "/movie/335984-blade-runner-2049"
			}
		]
	},
	{
		"key": "warm",
		"name": "Warm and a little odd",
		"line": "Kind people, bright colors, a good ending.",
		"loved": [
			{
				"media_type": "movie",
				"tmdb_id": 346648,
				"title": "Paddington 2",
				"release_year": 2017,
				"poster_path": "/1OJ9vkD5xPt3skC6KguyXAgagRZ.jpg",
				"backdrop_path": "/iJgNOTSBNrC90U2xyYq9ln0b35o.jpg",
				"score": 87,
				"href": "/movie/346648-paddington-2"
			},
			{
				"media_type": "movie",
				"tmdb_id": 194,
				"title": "Amélie",
				"release_year": 2001,
				"poster_path": "/nSxDa3M9aMvGVLoItzWTepQ5h5d.jpg",
				"backdrop_path": "/6n53UI4mX9QMfe2S0Pgt8mGebY1.jpg",
				"score": 82,
				"href": "/movie/194-amlie"
			},
			{
				"media_type": "movie",
				"tmdb_id": 773,
				"title": "Little Miss Sunshine",
				"release_year": 2006,
				"poster_path": "/niNdhTpPHSgw22tK0PLjQMV640v.jpg",
				"backdrop_path": "/twdtjJm31AExNx73DXaD4KRNU9c.jpg",
				"score": 84,
				"href": "/movie/773-little-miss-sunshine"
			}
		]
	},
	{
		"key": "crime",
		"name": "Crime, done properly",
		"line": "Long nights, bad men, great dialogue.",
		"loved": [
			{
				"media_type": "movie",
				"tmdb_id": 238,
				"title": "The Godfather",
				"release_year": 1972,
				"poster_path": "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",
				"backdrop_path": "/ejdD20cdHNFAYAN2DlqPToXKyzx.jpg",
				"score": 95,
				"href": "/movie/238-the-godfather"
			},
			{
				"media_type": "movie",
				"tmdb_id": 769,
				"title": "GoodFellas",
				"release_year": 1990,
				"poster_path": "/9OkCLM73MIU2CrKZbqiT8Ln1wY2.jpg",
				"backdrop_path": "/6qgSKYgkHLL0vAVbsqRfo8KmZgL.jpg",
				"score": 91,
				"href": "/movie/769-goodfellas"
			},
			{
				"media_type": "movie",
				"tmdb_id": 949,
				"title": "Heat",
				"release_year": 1995,
				"poster_path": "/umSVjVdbVwtx5ryCA2QXL44Durm.jpg",
				"backdrop_path": "/uI22JkEMediWyiRqhllNqeeGtW0.jpg",
				"score": 83,
				"href": "/movie/949-heat"
			}
		]
	},
	{
		"key": "dread",
		"name": "Scares that stay",
		"line": "Dread first, screams later.",
		"loved": [
			{
				"media_type": "movie",
				"tmdb_id": 493922,
				"title": "Hereditary",
				"release_year": 2018,
				"poster_path": "/4GFPuL14eXi66V96xBWY73Y9PfR.jpg",
				"backdrop_path": "/pS9Aub8MPyQbENblGD8mHeaqMuv.jpg",
				"score": 81,
				"href": "/movie/493922-hereditary"
			},
			{
				"media_type": "movie",
				"tmdb_id": 694,
				"title": "The Shining",
				"release_year": 1980,
				"poster_path": "/uAR0AWqhQL1hQa69UDEbb2rE5Wx.jpg",
				"backdrop_path": "/AdKA2F1SzYPhSZdEbjH1Zh75UVQ.jpg",
				"score": 78,
				"href": "/movie/694-the-shining"
			},
			{
				"media_type": "movie",
				"tmdb_id": 419430,
				"title": "Get Out",
				"release_year": 2017,
				"poster_path": "/tFXcEccSQMf3lfhfXKSU9iRBpa3.jpg",
				"backdrop_path": "/bBQHALHRAaaORlPNXv7fNcRXYdx.jpg",
				"score": 85,
				"href": "/movie/419430-get-out"
			}
		]
	},
	{
		"key": "laughs",
		"name": "Friends being idiots",
		"line": "Loud, rude, and funnier with company.",
		"loved": [
			{
				"media_type": "movie",
				"tmdb_id": 8363,
				"title": "Superbad",
				"release_year": 2007,
				"poster_path": "/ek8e8txUyUwd2BNqj6lFEerJfbq.jpg",
				"backdrop_path": "/coru98UcFBzJIU7bxZguxaePgu0.jpg",
				"score": 80,
				"href": "/movie/8363-superbad"
			},
			{
				"media_type": "movie",
				"tmdb_id": 18785,
				"title": "The Hangover",
				"release_year": 2009,
				"poster_path": "/A0uS9rHR56FeBtpjVki16M5xxSW.jpg",
				"backdrop_path": "/iuRVt8tFiXDPGgzavhuSa3QHRxD.jpg",
				"score": 77,
				"href": "/movie/18785-the-hangover"
			},
			{
				"media_type": "movie",
				"tmdb_id": 55721,
				"title": "Bridesmaids",
				"release_year": 2011,
				"poster_path": "/gJtA7hYsBMQ7EM3sPBMUdBfU7a0.jpg",
				"backdrop_path": "/1pkpV7a02phSfAPeGVmpHaQd99J.jpg",
				"score": 76,
				"href": "/movie/55721-bridesmaids"
			}
		]
	},
	{
		"key": "love",
		"name": "Love, the hard way",
		"line": "Two people, a lot of talking, some heartbreak.",
		"loved": [
			{
				"media_type": "movie",
				"tmdb_id": 76,
				"title": "Before Sunrise",
				"release_year": 1995,
				"poster_path": "/kf1Jb1c2JAOqjuzA3H4oDM263uB.jpg",
				"backdrop_path": "/qA2TyqPldTtoTVY3LKrNIG5g6bH.jpg",
				"score": 87,
				"href": "/movie/76-before-sunrise"
			},
			{
				"media_type": "movie",
				"tmdb_id": 38,
				"title": "Eternal Sunshine of the Spotless Mind",
				"release_year": 2004,
				"poster_path": "/5MwkWH9tYHv3mV9OdYTMR5qreIz.jpg",
				"backdrop_path": "/95qi5TJMIBI5VzWHia88Pbrye7Z.jpg",
				"score": 89,
				"href": "/movie/38-eternal-sunshine-of-the-spotless-mind"
			},
			{
				"media_type": "movie",
				"tmdb_id": 313369,
				"title": "La La Land",
				"release_year": 2016,
				"poster_path": "/uDO8zWDhfWwoFdKS4fzkUJt0Rf0.jpg",
				"backdrop_path": "/nlPCdZlHtRNcF6C9hzUH4ebmV1w.jpg",
				"score": 87,
				"href": "/movie/313369-la-la-land"
			}
		]
	},
	{
		"key": "twists",
		"name": "Nothing is what it seems",
		"line": "You'll want to watch it again right away.",
		"loved": [
			{
				"media_type": "movie",
				"tmdb_id": 550,
				"title": "Fight Club",
				"release_year": 1999,
				"poster_path": "/jSziioSwPVrOy9Yow3XhWIBDjq1.jpg",
				"backdrop_path": "/c6OLXfKAk5BKeR6broC8pYiCquX.jpg",
				"score": 81,
				"href": "/movie/550-fight-club"
			},
			{
				"media_type": "movie",
				"tmdb_id": 210577,
				"title": "Gone Girl",
				"release_year": 2014,
				"poster_path": "/ts996lKsxvjkO2yiYG0ht4qAicO.jpg",
				"backdrop_path": "/iWak7wT0j6ycCc8lKr4NBz9c7n5.jpg",
				"score": 83,
				"href": "/movie/210577-gone-girl"
			},
			{
				"media_type": "movie",
				"tmdb_id": 1124,
				"title": "The Prestige",
				"release_year": 2006,
				"poster_path": "/Ag2B2KHKQPukjH7WutmgnnSNurZ.jpg",
				"backdrop_path": "/yaExZh6qE2cfyK3o4kAMEq0mkgy.jpg",
				"score": 79,
				"href": "/movie/1124-the-prestige"
			}
		]
	},
	{
		"key": "ghibli",
		"name": "Hand-drawn wonder",
		"line": "Spirits, forests, and brave kids.",
		"loved": [
			{
				"media_type": "movie",
				"tmdb_id": 129,
				"title": "Spirited Away",
				"release_year": 2001,
				"poster_path": "/jUo8cNmU400WtZiJss45HNXlQ2e.jpg",
				"backdrop_path": "/dyJvKsNs2KP8qQnAXbRwDjblViy.jpg",
				"score": 93,
				"href": "/movie/129-spirited-away"
			},
			{
				"media_type": "movie",
				"tmdb_id": 128,
				"title": "Princess Mononoke",
				"release_year": 1997,
				"poster_path": "/cMYCDADoLKLbB83g4WnJegaZimC.jpg",
				"backdrop_path": "/gl0jzn4BupSbL2qMVeqrjKkF9Js.jpg",
				"score": 87,
				"href": "/movie/128-princess-mononoke"
			},
			{
				"media_type": "movie",
				"tmdb_id": 4935,
				"title": "Howl's Moving Castle",
				"release_year": 2004,
				"poster_path": "/13kOl2v0nD2OLbVSHnHk8GUFEhO.jpg",
				"backdrop_path": "/nv5wwZou159v5OC61i4ElR7OqyY.jpg",
				"score": 86,
				"href": "/movie/4935-howls-moving-castle"
			}
		]
	},
	{
		"key": "prestige",
		"name": "One more episode",
		"line": "Slow-burn dramas that take over your week.",
		"loved": [
			{
				"media_type": "show",
				"tmdb_id": 1396,
				"title": "Breaking Bad",
				"release_year": 2008,
				"poster_path": "/anFx9aTOOYqgS3v7x3R84Kz67ly.jpg",
				"backdrop_path": "/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg",
				"score": 93,
				"href": "/show/1396-breaking-bad"
			},
			{
				"media_type": "show",
				"tmdb_id": 1398,
				"title": "The Sopranos",
				"release_year": 1999,
				"poster_path": "/rTc7ZXdroqjkKivFPvCPX0Ru7uw.jpg",
				"backdrop_path": "/lNpkvX2s8LGB0mjGODMT4o6Up7j.jpg",
				"score": 92,
				"href": "/show/1398-the-sopranos"
			},
			{
				"media_type": "show",
				"tmdb_id": 1438,
				"title": "The Wire",
				"release_year": 2002,
				"poster_path": "/4lbclFySvugI51fwsyxBTOm4DqK.jpg",
				"backdrop_path": "/aQTtua5pG490fMfeKgtYg5B853e.jpg",
				"score": 92,
				"href": "/show/1438-the-wire"
			}
		]
	}
]
