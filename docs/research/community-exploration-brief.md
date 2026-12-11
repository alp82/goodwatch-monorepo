# Community exploration brief (2026-12-11)

Owner decisions from the community grilling session, plus facts that shape them. This is the shared brief for the community prototype threads. Roadmap context: [#52](https://github.com/alp82/goodwatch-monorepo/issues/52) ranks "comments, member activity, discovering and exploring other members, and taste neighbors" as priority #1; gamification is #2; share-list social proof is in [#163](https://github.com/alp82/goodwatch-monorepo/issues/163).

Evidence:
- Competitor research: [community-features-competitors.md](community-features-competitors.md)
- Size and activity: [community-size-activity-2026-12.md](community-size-activity-2026-12.md)

## Decisions

| # | Topic | Decision |
|---|---|---|
| Q1 | Goals | Primary: retention, growth (shareable artifacts that bring new members), identity and fun. Secondary: better recommendations, SEO from member content. |
| Q2 | Who | Both strangers matched by taste and people you already know. |
| Q3 | Visibility | Public by default (already true for profiles). Members can opt out. |
| Q4 | Member text | Short text with automatic filters now (spoiler handling, spam/abuse classification at write time). Full reviews and comments with reporting is the long-term goal if short text gets used. |
| Q5 | Surfaces | All: web, YepWatch, Discord bot, MCP, email. |
| Q6 | Off the table | DMs/chat and real-time watch parties. |
| Q7 | Scale | Must work at today's size (~68 members active in 30 days). Design for a larger crowd only where it doesn't feel forced. |
| Q8 | Follow model | One-way follow. Following each other counts as friends. |
| Q9 | Opting out | Minimal: an opt-out only stops your scores, your Wishlist (Want to See) and your seen titles from showing to others. No separate big "community mode". Ratings still count in anonymous totals that meet the minimum group sizes already used by `/stats`. |
| Q10 | Activity | Prototype: events (ratings, finished shows, share lists, reviews, achievements), a "people you follow" block on title pages, a site-wide member pulse that works with zero follows, a Following feed, combined bursts of activity. Needs extensive or multiple prototypes. |
| Q11 | Finding members | Prototype all of: taste neighbors list, "members who loved this" on title pages, search by handle, share-list creators, leaderboards, YepWatch/Discord co-players. NOT suggestions based on who your follows follow (needs far more members). |
| Q12 | Comments | Prototype: comments on episodes and titles, comments on share lists, reactions on activity and reviews, spoilers blurred until you've marked the episode or title watched, owner controls (off / people I follow). |
| Q13 | Reviews | A review is the optional text on your rating (`user_score.review`): one per title, shown on your profile and the title page. Only 4 exist today. |
| Q14 | Gamification | Prototype: badges that reward taste-useful actions (rating, exploring outside your usual taste, finishing shows), a yearly recap, leaderboards among people you follow, later challenges. Also from TODO/#52: levels, rating-count milestones. |
| Q15 | Notifications | Stop avoiding notifications. Prototype an in-app inbox (new follower, reactions, replies, achievements) and an email digest. Note: `CONTEXT.md` lists "Notification" under Avoid for the arrivals features; a new glossary entry is needed when this lands. |
| Q16 | Growth artifacts | Prototype all: a compatibility link and card ("We're Taste twins") that makes the other person sign up to see theirs, a yearly recap card, achievement cards, share-list social proof ("In 23 top-5 lists"), invite links. |

## Facts that constrain the prototypes

- Public profiles live at `/u/:handle` (spec `docs/implementation/member-profile/README.md`). There are 8 visibility parts, each everyone/members/me (`goodwatch-webapp/app/domain/profile.ts`). Only 12 members ever changed visibility.
- Compare tastes exists one-to-one (`goodwatch-webapp/app/server/profile/compare.server.ts`, `goodwatch-webapp/app/server/taste/member-match.server.ts`), with tiers Taste twins / Like-minded / Common ground / Some overlap / Different worlds (`goodwatch-webapp/app/domain/profile-taste.ts`). Nobody opened a Compare page in 90 days.
- 187 members have at least one neighbor with 10+ shared scored titles, and 67 have one with 50+. Research says to down-weight similarity below about 30–50 shared titles, and to show neighbor opinion as an aggregate ("your neighbors rated it" chart) rather than one neighbor's percentage.
- Profiles got 941 views from 106 people in 90 days, 97% from signed-in members, even though there is no in-app way to find members.
- No follow, comment, notification or achievement tables exist yet. Share lists: `doc.user_list`. Reviews: `user_score.review`.
- Terminology (`CONTEXT.md`): Wishlist, Want to See, Share list, Handle, Public profile. "Everyone" means the GoodWatch score, not other members.
- `PRODUCT.md`: no feature switches (ship to everyone), "data points feed taste", "one member, many apps", never invent user counts or testimonials.
- Watch-state spoiler gating is the strongest pattern in the research (TV Time, Trakt 2026-11, Simkl). TV Time shut down 2026-07-15, and its switchers miss episode discussion.
- Plex's 2023 backlash came from sharing pre-set during onboarding plus a default-on friends-activity email. Tell existing members before activity becomes visible.

## Round 3 decisions (2026-12-11)

| # | Topic | Decision |
|---|---|---|
| R3.1 | Reports | Reported comments and reviews go to the private staff Discord forum (like `feedback_report`); the owner decides. |
| R3.2 | Automatic check | A Jev/TypeSafe check at write time flags spam, abuse and spoilers. Flagged text is held or blurred, never silently deleted. |
| R3.3 | Blocking | Members can block each other from day one. A block hides both from each other and removes follows. |
| R3.4 | Gate | Commenting and following need a verified email plus 10 scored titles. |
| R3.5 | Other apps | MCP: read taste neighbors and what people I follow rated (no MCP writes for community). Discord: `/compare` and taste neighbors in a server. YepWatch: follow people you shared a room with. Email digest not picked here (the inbox prototype covers the weekly email). |
| R3.6 | Google | Reviews render on title pages and are indexable now. Profiles join the sitemap once members can be found inside the app. |
| R3.7 | Languages | Comments and reviews may be in any language. |

## Prototypes (live 2026-12-11, `noindex`)

- Finding members: `/prototype/community-members` (3cbd5c4cb)
- Member activity: `/prototype/community-activity` (3006d203f, 8eac5e102)
- Comments and reviews: `/prototype/community-talk` (27a7720ae)
- Achievements and recap: `/prototype/community-achievements` (aee8fda7e)
- Notifications inbox: `/prototype/community-inbox` (9383f1fd6). It reuses the activity prototype's invented members.
- Shareable growth cards: `/prototype/community-share` (a3fe26f76)

## Prototype picks

- Finding members:
  - Build first: neighbors on the Taste page.
  - The Follow button in rows of people is quiet grey.
  - People with few titles in common are shown apart. The owner finds "Too early to tell" too vague and says 5 shared matches are already a good measure. The label and the cutoff need a clearer round 2.
  - Round 2 live 2026-12-11 (250183062, 550d559ba):
    - A match shows from 5 shared titles, always with the exact count and a four-step bar (5/15/30/50).
    - Under 15 shared titles the tier reads "so far".
    - The Taste page has a "How a match firms up" panel.
    - Q27, a match from fewer than 15 shared titles: bar only, without the "so far" words.
- Member activity:
  - Lives first as a start page section plus a top-level nav page. The top level is called **Community**.
  - On title pages: the people you follow sit beside the score.
  - The Following feed is ordered by time.
  - What counts as activity stays as built (Wishlist adds and single episodes off).
- Comments and reviews:
  - Build on the **One conversation** layout: one stream where a review is a comment with a score, sorted Best, Newest or Following.
  - The automatic check's strictness stays as shown: links and digs at a person are refused, likely spoilers are covered, shouting is briefly held.
  - The 5-word minimum applies to comments only, so replies can be short.
  - A whole episode discussion stays covered until you've watched the episode.
- Achievements and recap:
  - Badges only, no levels or XP. The badge design needs work: amber loses its effect when everything is amber.
  - Recap as tap-through cards, more like Spotify Wrapped.
  - Earning a badge shows a toast plus the taste bar.
  - Leaderboards both among people you follow and for everyone. The categories still need refining, and boards cover a date range rather than all time, to keep them moving.
  - Round 2 live 2026-12-11 (7c5050233):
    - Calm badges; amber is kept for a badge step reached this week.
    - Two badge pages: Calm marks and Earned with titles.
    - A 10-card story recap.
    - Boards with a week, month or season range, and three category sets: Discovery, Shows, Words and taste.
    - Owner answers:
      - Q24, badge page: Calm marks. Grey reads as disabled, so give each badge its own duotone colour; a badge not yet acknowledged gets extra highlight or full saturation.
      - Q25, board categories: Words and taste, plus shows finished, seasons finished and hidden gems.
      - Q26, boards open on This month.
    - Round 3 (84b037a09):
      - Each badge has its own duotone colour pair.
      - A badge not opened yet shows full colour with a "New" pulse; one not earned yet is an outlined disc.
      - One merged board set.
    - Q29: the toast and bar when you earn a badge use the badge's own colour, not amber.
    - Q30: next, write a spec for the real badge build.
- Build order (Q28, 2026-12-11): **Follow and neighbors first**:
  - Follow, block, opt-out, the gate, and neighbors on the Taste page.
  - Activity, the inbox and leaderboards among people you follow come next.
- Notifications:
  - Bell with a short list.
  - The weekly email starts Off until the member turns it on.
  - Newly available titles show in the inbox but don't add to the unread number.
  - Glossary words: **Inbox** and **Weekly email**, with Notification staying under Avoid.
- Shareable growth cards:
  - A friend who opens your taste link scores first. Lists of score inputs use plain numbers.
  - The invite link is the taste link.
  - "In 23 top-5 lists" gets its own section on the title page. Lists can be about anything, even the worst movies, so the proof must not read as praise; show what the lists are.
  - The taste link's preview card asks a question.
  - Round 2 live 2026-12-11 (5d2a821fb, merged as 04609d797):
    - The friend's score list uses plain numbers from 1 to 10.
    - The title page section is called "In members' share lists". It groups lists by list title and uses neutral wording.
    - A real build should group lists by the suggested title they started from, or by titles that read alike.
