// PROTOTYPE - throwaway. Invented members and words for the community talk prototype. Every handle here is made up:
// no follow, comment, reaction or report tables exist yet. Only titles, posters and episode names are real.

export type AvatarColor = "amber" | "rose" | "violet" | "sky" | "emerald" | "slate"

export interface Member {
	handle: string
	color: AvatarColor
	/** You follow them. */
	following?: boolean
	/** They follow you back (friends). */
	friend?: boolean
}

export const YOU: Member = { handle: "you", color: "amber" }

const COLORS: AvatarColor[] = ["rose", "violet", "sky", "emerald", "slate", "amber"]
const HANDLES = [
	"mara_reels",
	"jun_frames",
	"lena.k",
	"nightowl_kai",
	"tobi.watches",
	"quietcinema",
	"sofi_sees",
	"rhea_m",
	"okonkwo",
	"pip",
	"dmitri_b",
	"ana.lu",
	"felix_on_sofa",
	"yuki",
	"hannah.r",
	"marco_p",
	"theo",
	"zara_w",
	"ines",
	"kwame",
	"lou",
	"noor",
	"esme",
	"ravi_v",
	"greta",
	"ollie",
	"maya_t",
	"sam_k",
	"ida",
	"beto",
]

export const MEMBERS: Member[] = HANDLES.map((handle, i) => ({
	handle,
	color: COLORS[i % COLORS.length],
	following: i < 3,
	friend: i === 0,
}))

export type ReactionKey = "agree" | "love" | "funny" | "hmm"
export const REACTIONS: { key: ReactionKey; emoji: string; label: string }[] = [
	{ key: "agree", emoji: "👍", label: "Agree" },
	{ key: "love", emoji: "❤️", label: "Love this" },
	{ key: "funny", emoji: "😂", label: "Funny" },
	{ key: "hmm", emoji: "🤔", label: "Not sure" },
]

export interface Post {
	id: string
	author: Member
	text: string
	/** Reviews carry the member's own 1-10 score. */
	score?: number
	when: string
	spoiler?: boolean
	/** Who reacted with what (handles). */
	reactions: Partial<Record<ReactionKey, string[]>>
	replies?: Post[]
	/** Only the author sees it until the second automatic check passes. */
	held?: boolean
}

const who = (n: number, from = 3) => HANDLES.slice(from, from + n)

// What members wrote with their score on Severance (a review is the optional text on a rating).
const REVIEW_WORDS: Omit<Post, "id" | "author" | "reactions">[] = [
	{
		score: 9,
		when: "2 days ago",
		text: "The office is the creepiest set on TV and somehow also the funniest. I watched season 2 in three nights and still want more.",
	},
	{
		score: 8,
		when: "last week",
		text: "Slow in places, but the slowness is the point. Every hallway feels like it hides something. Britt Lower carries it.",
	},
	{
		score: 10,
		when: "3 weeks ago",
		text: "Best thing Apple has made. The music alone makes me nervous in a good way.",
	},
	{
		score: 7,
		when: "last month",
		text: "Loved season 1. Season 2 asks a lot of patience before it pays off, but it does pay off.",
	},
	{
		score: 9,
		when: "Nov 2",
		text: "Rare show where the mystery and the people both work. I care about the innies more than the outies.",
		spoiler: false,
	},
	{
		score: 6,
		when: "Oct 28",
		text: "Beautiful to look at, but I wanted answers faster. I'll finish it for the cast.",
	},
	{
		score: 9,
		when: "Oct 14",
		text: "The episode in the woods is one of the best single hours of TV I have seen in years.",
		spoiler: true,
	},
	{
		score: 8,
		when: "Oct 3",
		text: "Funny, sad and tense at the same time. Great pick if you liked Black Mirror but want characters you keep.",
	},
	{
		score: 10,
		when: "Sep 30",
		text: "Rewatched season 1 before season 2 and caught so many little things in the background. Worth it.",
	},
	{
		score: 7,
		when: "Sep 12",
		text: "Strong premise and a great look. Some side plots drag, but the ending of each season is a gut punch.",
	},
	{
		score: 9,
		when: "Aug 21",
		text: "Dark comedy about work that gets under your skin. I think about the break room scenes way too often.",
	},
	{
		score: 8,
		when: "Aug 2",
		text: "Stylish, odd, and smarter than it first seems. Give it three episodes before deciding.",
	},
]

const TITLE_COMMENTS: Omit<Post, "id" | "author" | "reactions">[] = [
	{
		when: "1 hour ago",
		text: "Anyone else start a rewatch right after finishing season 2? The first episode hits different now.",
	},
	{
		when: "5 hours ago",
		text: "Is it worth starting if I only have weekends? Asking because everyone keeps telling me to watch it.",
	},
	{
		when: "yesterday",
		text: "So Cobel was part of the plan the whole time. That changes how I see every scene she is in.",
		spoiler: true,
	},
	{
		when: "yesterday",
		text: "The waffle party scene still lives in my head. Strangest five minutes of the whole year.",
	},
	{
		when: "2 days ago",
		text: "The soundtrack by Theodore Shapiro is on repeat at my place. Perfect working music, ironically.",
	},
	{
		when: "3 days ago",
		text: "Watching with my partner and we pause every ten minutes to argue about theories. Highly recommend.",
	},
	{
		when: "last week",
		text: "Mark choosing his innie at the end broke me. Did not see that coming.",
		spoiler: true,
	},
	{
		when: "last week",
		text: "Good to see so many people here talking about it. Took me a while to start but I am hooked now.",
	},
	{
		when: "Nov 30",
		text: "If you liked this, try Station Eleven next. Different story, same quiet dread.",
	},
	{
		when: "Nov 21",
		text: "I keep noticing new details in the hallway shots. The set design team deserves every award.",
	},
	{
		when: "Nov 12",
		text: "Three episodes in and I finally get why people love it. The tone is unlike anything else.",
	},
	{
		when: "Nov 3",
		text: "Season 2 started slow for me but the last four episodes are fantastic. Stick with it.",
	},
]

const EPISODE_COMMENTS: Omit<Post, "id" | "author" | "reactions">[] = [
	{
		when: "40 min ago",
		text: "The team outing in the snow felt like a horror movie and a company retreat at the same time. Perfect episode.",
	},
	{
		when: "2 hours ago",
		text: "Irving painting that black hallway again. The show is telling us he knows more than he thinks.",
		spoiler: true,
	},
	{
		when: "yesterday",
		text: "That reveal at the end of the episode made me sit up. I had to rewind it twice to be sure.",
		spoiler: true,
	},
	{
		when: "yesterday",
		text: "Best episode of the season so far for me. The quiet scenes by the fire were lovely.",
	},
	{
		when: "2 days ago",
		text: "Dylan finally getting a moment of his own. Zach Cherry is so good in this one.",
	},
	{
		when: "3 days ago",
		text: "I did not expect a Severance episode to make me laugh this hard and then feel this sad.",
	},
	{
		when: "last week",
		text: "The fog, the music and those cards. Whoever directed this one should do the whole season.",
		spoiler: true,
	},
	{
		when: "last week",
		text: "Rewatched it right away. The tiny glances between the four of them are doing so much work.",
	},
	{
		when: "Nov 28",
		text: "Shortest episode of the season but it feels like a whole movie. Loved every minute of it.",
	},
	{
		when: "Nov 26",
		text: "This is the episode I show friends now when they ask why I keep talking about this show.",
	},
]

const LIST_COMMENTS: Omit<Post, "id" | "author" | "reactions">[] = [
	{
		when: "3 hours ago",
		text: "Dark at number two is a bold call and I respect it. Would have put it first myself.",
	},
	{
		when: "yesterday",
		text: "Saving this whole list. I only know two of these so my next month is sorted.",
	},
	{
		when: "2 days ago",
		text: "Mr. Robot is such a good pick. Nobody talks about that show enough anymore.",
	},
	{
		when: "last week",
		text: "Where is The Leftovers? Kidding, it is right there. Great list, you have good taste.",
	},
	{
		when: "Nov 30",
		text: "Twin Peaks next to Severance makes so much sense once you think about it for a bit.",
	},
	{
		when: "Nov 22",
		text: "Started Dark because of this list. Three episodes in and completely lost, in a good way.",
	},
	{
		when: "Nov 15",
		text: "Love that these are all shows that make you work a little. Exactly my kind of evening.",
	},
	{
		when: "Nov 9",
		text: "Would add Station Eleven, but honestly this list is already perfect as it is.",
	},
]

const REPLIES: Omit<Post, "id" | "author" | "reactions">[] = [
	{
		when: "40 min ago",
		text: "Same here, the first episode is full of clues I missed completely the first time.",
	},
	{
		when: "3 hours ago",
		text: "Yes, the episodes are short enough. One evening per two episodes works well.",
	},
	{
		when: "yesterday",
		text: "Agreed, and the second watch is even better once you know where it is going.",
	},
]

/** Spread reactions so the busiest posts sit first and small crowds stay small. */
function reactionsFor(i: number, crowd: number, kind: "review" | "comment"): Post["reactions"] {
	if (crowd <= 1) return {}
	const base = Math.max(0, Math.round((crowd / 3) * (1 - i / 8)))
	const agree = who(Math.min(base, crowd - 1), 0).filter((h) => h !== HANDLES[i])
	const out: Post["reactions"] = {}
	if (agree.length) out.agree = agree
	if (kind === "review" && i === 0 && crowd >= 3) out.love = who(Math.min(2, crowd - 1), 4)
	if (kind === "comment" && i === 3 && crowd >= 3) out.funny = who(Math.min(4, crowd - 1), 6)
	if (i === 5 && crowd >= 30) out.hmm = who(2, 10)
	return out
}

function build(
	words: typeof REVIEW_WORDS,
	prefix: string,
	crowd: number,
	kind: "review" | "comment",
	offset = 0,
): Post[] {
	const posts: Post[] = []
	for (let i = 0; i < Math.min(crowd, words.length); i++) {
		const author = MEMBERS[(i + offset) % MEMBERS.length]
		posts.push({
			...words[i],
			id: `${prefix}-${i}`,
			author,
			reactions: reactionsFor(i, crowd, kind),
		})
	}
	return posts
}

export type Crowd = 0 | 1 | 3 | 30
export const CROWDS: Crowd[] = [0, 1, 3, 30]

/** Talk on Severance for a community of this size: how many exist in total and the ones written out. */
export function talkFor(crowd: Crowd) {
	const reviews = build(REVIEW_WORDS, "r", crowd, "review")
	// Comments come from other members than the reviewers, so small crowds don't repeat one person everywhere.
	const comments = build(TITLE_COMMENTS, "c", crowd, "comment", 2)
	if (comments[0] && crowd >= 3)
		comments[0].replies = [{ ...REPLIES[0], id: "c-0-r", author: MEMBERS[0], reactions: {} }]
	if (comments[1] && crowd >= 30)
		comments[1].replies = [
			{ ...REPLIES[1], id: "c-1-r", author: MEMBERS[5], reactions: { agree: who(2, 0) } },
			{ ...REPLIES[2], id: "c-1-r2", author: MEMBERS[9], reactions: {} },
		]
	const episode = build(EPISODE_COMMENTS, "e", crowd, "comment", 1)
	const list = build(LIST_COMMENTS, "l", crowd, "comment", 4)
	return {
		reviews,
		comments,
		episode,
		list,
		/** What a real page would count: at 30 people the words above are only the first ones written out. */
		totals: { reviews: crowd, comments: crowd, episode: crowd, list: crowd },
	}
}

/** Members whose activity gets reactions in the activity strip. */
export function activityFor(crowd: Crowd) {
	const people = MEMBERS.slice(0, Math.min(3, crowd))
	const items = [
		{ id: "a-0", kind: "rated" as const, score: 9 },
		{ id: "a-1", kind: "finished" as const },
		{ id: "a-2", kind: "list" as const },
	]
	return people.map((author, i) => ({
		...items[i],
		author,
		reactions: crowd >= 3 ? reactionsFor(i, crowd, "comment") : {},
	}))
}

/** TMDB ids: Severance, then the share list's shows (Dark, Mr. Robot, The Leftovers, Twin Peaks). */
export const SHOW_ID = 95396
export const LIST_IDS = [95396, 70523, 62560, 54344, 1920]
export const LIST_TITLE = "Shows that rewired my brain"
