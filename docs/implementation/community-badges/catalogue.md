# Badge catalogue

The owner's picks from the badge ideas lab (2026-12-12): 188 picked plus 1 added, 189 badges in 11 families.
Names and conditions are the owner's, as written. Generated once from the lab files (2026-12-12) with the rarity ladder of the
[spec](README.md#rarity). [catalogue.json](catalogue.json) holds the same data and is the source for `domain/badges.ts`.

Columns: **Steps** with each step's rarity (C Common, U Uncommon, R Rare, E Epic, L Legendary). **Needs** is
what earning reads (codes in the spec's [tracking plan](README.md#tracking-plan)). **Check** is when earning
is checked. **Backfill** is how much history can be credited at launch. **Note** flags a condition that can't be
met with what exists today. Secret badges are marked 🔒.

## Feature adoption (39)

Badges for trying GoodWatch's own features: the ones a catalog site or a tracker doesn't have.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| Ready to stream | Set your country and choose your streaming services. | 1 C | SET | on write | full |  |
| Every angle | Find a title you go on to score through each Discover tab. | 1 U | OPEN, ACT, S/WL | on write | none |  |
| Found it | Score titles you found using the Find field in Discover. | 1 C, 10 U, 50 R, 200 E titles | OPEN, ACT, S/WL | on write | none |  |
| In plain words | Log a watch for titles you found by describing what you wanted in a search. | 1 U, 5 R, 25 R, 100 E titles | OPEN, ACT, S/WL | on write | none |  |
| An idea first | Score titles you discovered by searching for a concept. | 1 U, 10 R, 50 R, 150 E titles | OPEN, ACT, S/WL | on write | none |  |
| In the mood | Log a watch for titles you picked with the Mood filter. | 1 C, 10 U, 50 R, 250 E titles | OPEN, ACT, S/WL | on write | none |  |
| Common threads | Score titles you found using the Theme filter. | 1 U, 10 R, 50 R, 200 E titles | OPEN, ACT, S/WL | on write | none |  |
| Your style | Score titles you found using the Style filter. | 1 U, 10 R, 50 R, 200 E titles | OPEN, ACT, S/WL | on write | none |  |
| Trope finder | Log a watch for titles you found using the trope filter. | 1 U, 5 R, 25 R, 100 E titles | OPEN, ACT, S/WL | on write | none |  |
| Something like this | Score titles you found using the Like filter in Discover. | 1 C, 10 U, 50 R, 250 E titles | OPEN, ACT, S/WL | on write | none |  |
| Taste dial | Score titles you found after choosing a taste match range in Discover. | 1 U, 10 R, 50 R, 200 E titles | OPEN, ACT, S/WL | on write | none |  |
| Feels like home | Log a watch for titles you found with Close to your taste. | 1 C, 10 U, 50 R, 250 E titles | OPEN, ACT, S/WL | on write | none |  |
| Fresh eyes | Log your first watch of titles you found with Not seen yet. | 1 C, 10 U, 50 R, 250 E titles | OPEN, ACT, S/WL | on write | none |  |
| Part of the deal | Log a watch for titles you found with On my services. | 1 C, 10 U, 50 R, 250 E, 500 L titles | OPEN, ACT, S/WL | on write | none |  |
| Just enough time | Log a watch for movies you found by setting a runtime limit. | 1 U, 5 R, 25 R, 100 E movies | OPEN, ACT, S/WL | on write | none |  |
| The right place at the right time | Score titles you found by combining a country and a decade in Discover. | 1 U, 5 R, 20 R, 75 E titles | OPEN, ACT, S/WL | on write | none |  |
| Award search | Score titles you found with the awards filter in Discover. | 1 U, 5 R, 25 R, 100 E titles | OPEN, ACT, S/WL | on write | none |  |
| Island explorer | Score titles you found on different Combination islands. | 1 U, 5 R, 25 R, 100 E combinations | OPEN, ACT, S/WL | on write | none |  |
| Recipe book | Find and score a different title with each of several For you recipes. | 1 U, 3 R, 5 R, 8 E recipes | OPEN, ACT, S/WL | on write | none |  |
| That sounds familiar | Score titles you discovered through For you tropes. | 1 U, 5 R, 25 R, 100 E titles | OPEN, ACT, S/WL | on write | none |  |
| Handpicked | Log a watch for a Next pick from Watch next. | 1 C, 5 U, 25 R, 100 E, 365 L titles | OPEN, ACT, S/WL | on write | none |  |
| Wish granted | Log your first watch of titles you previously marked Want to See. | 1 C, 10 U, 50 R, 250 E, 500 L titles | ACT (marks), WL | on write | partial |  |
| Once more | Log another watch of titles you marked Want to rewatch. | 1 U, 5 R, 25 R, 100 E titles | ACT (marks), WL | on write | partial |  |
| A better fit | Use Not interested to refine your choices and then log a watch for another recommendation. | 1 C | ACT (marks), ACT, WL | on write | none |  |
| Another time | Come back and log a watch for titles you previously marked Not now. | 1 U, 5 R, 25 R, 100 E titles | ACT (marks), ACT, WL | on write | none |  |
| Worth the wait | Log a watch for Wishlist titles you found in Newly available. | 1 U, 5 R, 25 R, 100 E titles | ACT (marks), AV, OPEN, WL | on write | none |  |
| It's here now | Log a watch for titles you discovered in Recently landed. | 1 U, 10 R, 50 R, 200 E titles | OPEN, ACT, S/WL | on write | none |  |
| Just arrived | Score titles you found on a New on page for one of your services. | 1 U, 10 R, 50 R, 200 E titles | OPEN, ACT, S/WL | on write | none |  |
| Hit play | Open a title on a streaming service through GoodWatch and later log a watch. | 1 C, 10 U, 50 R, 250 E, 500 L titles | ACT (stream link), WL | on write | none |  |
| I'm different | Explore a title's fingerprint before logging your first watch of it. | 1 U, 10 R, 50 R, 200 E titles | ACT (feature), WL | on write | none |  |
| Follow the white rabbit | Follow a trope from one title to its Browse page and score another title you find there. | 1 U, 5 R, 25 R, 100 E titles | OPEN, ACT, S/WL | on write | none |  |
| And the badge goes to | Score titles you discovered through an award program, ceremony or category page. | 1 U, 10 R, 50 R, 200 E titles | OPEN, ACT, S/WL | on write | none |  |
| Best of the best | Score titles you found on the Best-of lists, from both the movies and the shows list. | 2 U, 10 R, 50 R, 200 E titles | OPEN, ACT, S/WL | on write | none |  |
| I know this guy | Follow a cast member from one title to another and log a watch of the new title. | 1 U, 5 R, 25 R, 100 E titles | OPEN, ACT, S/WL | on write | none |  |
| More to love | Find a title you love through More like this on another title. | 1 U, 5 R, 25 R, 100 E titles | OPEN, ACT, S/WL | on write | none |  |
| See the pattern | Open the Episode grid's Consistency view for a show you're Watching, then watch its Next episode. | 1 U, 5 R, 25 R, 100 E shows | ACT (feature), WL | on write | none | The Episode grid has no Consistency view yet. |
| Untangled | Discover and score new titles through the tropes on your profile. | 1 U, 5 R, 25 R, 100 E titles | OPEN, ACT, S/WL | on write | none |  |
| Inspired | Log a watch for a different title you found through In members' share lists. | 1 U, 5 R, 25 R, 100 E titles | OPEN, ACT, S/WL | on write | none |  |
| What's up | Score titles you discovered on Hot while they were trending. | 1 C, 10 U, 50 R, 250 E titles | OPEN, ACT, S/WL | on write | none |  |

## Scoring (7)

Careful scoring that teaches GoodWatch your taste, never raw volume.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| Taste ready | Score 5 titles you like to unlock your taste match. | 1 C | S | on write | full |  |
| On a scale between zero and hype | Score different titles to build your taste. | 10 C, 50 C, 100 U, 250 U, 500 R, 1,000 R, 2,000 R, 5,000 E, 10,000 E, 20,000 L, 50,000 L titles | S | on write | full |  |
| Full range | Use 8 different scores across the titles you score. | 1 U | S | on write | full |  |
| Season by season | Score a show and at least two of its seasons after seeing them. | 1 U, 5 R, 25 R, 100 E shows | S, ES, WL, EP | on write | full |  |
| Pilot to Final | Score the opening and closing episodes of a season you have seen. | 1 U, 5 R, 25 R, 100 E shows | S, ES, WL, EP | on write | full |  |
| Changed my mind | Score a title after logging a second watch on a different date. | 1 U, 5 R, 25 R, 100 E titles | S, WL | on write | partial |  |
| Filling the gaps | Return to My library to score Seen titles you had left without a score. | 5 U, 25 R, 100 R, 500 E titles | ACT (surface), WS | on write | none |  |

## Taste and exploring (21)

Going outside your usual: decades, countries, moods, tropes, hidden gems.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| Risky click | Score titles that had a <50% taste match for you when you scored them. | 5 U, 25 R, 100 E titles | ACT (match at scoring) | on write | partial | Match runs 50 to 99, so under 50% can't happen (open question). |
| Happy surprise | Give an 8 or higher to titles that had a <50% taste match for you. | 1 R, 5 E, 10 L titles | ACT (match at scoring) | on write | partial | Match runs 50 to 99, so under 50% can't happen (open question). |
| Time traveler | Score titles from different decades. | 4 U, 6 R, 8 R, 10 E decades | S, TF | on write | full |  |
| All you can fly | Score titles from different production countries. | 5 U, 10 R, 20 E countries | S, TF | on write | full |  |
| Genre hopper | Find titles you like across different genres. | 6 U, 10 R, 15 E genres | S, TF | on write | full |  |
| Like onions, I have layers | Find a new title you like through different taste groups on your Taste page. | 2 U, 4 R, 6 R, 8 E taste groups | OPEN (taste group), S | on write | none |  |
| Know your taste | Explore your taste portrait and taste fingerprint, then score a title you discovered through your taste. | 1 U | ACT (feature), OPEN, S | on write | none |  |
| Just my thing | Give an 8 or higher to titles that had a taste match of at least 90% for you. | 1 U, 10 R, 50 R, 200 E titles | ACT (match at scoring) | on write | partial |  |
| Why is everyone hating | Score titles at least 3 points above their GoodWatch score, as You vs everyone shows them. | 1 R, 5 E, 25 E, 100 L titles | ACT (GoodWatch score at scoring) | on write | partial |  |
| Hidden gem | Give an 8 or higher to titles with fewer than 10,000 votes on every source. | 1 R, 5 E, 25 E, 100 L, 500 L titles | ACT (largest source vote count) | on write | partial |  |
| Every feeling | Find a different title you like for each of several moods. | 5 U, 10 R, 15 R, 20 E moods | S, TF, TA | on write | full | 16 moods exist; the 20 step can't be reached. |
| Big ideas | Find a different title you like for each of several themes. | 5 U, 15 R, 30 R, 50 E themes | S, TF, TA | on write | full | 14 themes exist; steps above 14 can't be reached. |
| Different approaches | Find a different title you like for each of several styles. | 5 U, 10 R, 20 R, 30 E styles | S, TF, TA | on write | full | 10 styles exist; steps above 10 can't be reached. |
| Story explorer | Find a different title you like for each of many different tropes. | 10 R, 25 E, 100 E, 250 L, 500 L tropes | S, TF, TA | on write | full |  |
| Many voices | Score titles in different original languages. | 3 U, 10 R, 20 E, 40 E, 75 L languages | S, TF | on write | full |  |
| Length doesn't matter | Score both a movie under 75 minutes and a movie at least three hours long. | 1 U | S, TF | on write | full |  |
| True stories | Find documentaries you like from different production countries. | 3 R, 5 E, 10 E, 25 L countries | S, TF, TA | on write | full |  |
| Sound of Silence | Score silent movies released before 1930. | 1 R, 5 E, 20 E, 50 L movies | S, TF (needs a silent flag) | on write | full | Needs a silent-film flag in the catalog. |
| Winners circle | Score a different winning title from each of several award programs. | 3 R, 5 E, 10 E, 20 L award programs | S, TF (awards) | on write | full |  |
| Through the years | Score titles from at least five different decades within the same production country. | 1 R, 3 E, 5 E, 10 L countries | S, TF | on write | full |  |
| Two faces | Find both a movie and a show you like in each of several genres. | 3 R, 6 E, 10 E, 15 L genres | S, TF | on write | full |  |

## Shows (11)

Episode tracking, seeing shows through, season and episode scores.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| Saw it through | Bring a show to Seen by watching its last aired episode. | 1 C, 5 U, 25 R, 50 E shows | WL, WS, EP | on write | partial |  |
| The long haul | Bring a show with at least 100 aired episodes to Seen by watching its last aired episode. | 1 R | WL, WS, EP | on write | partial |  |
| Back on track | Bring a show that was On hold to Seen. | 1 U | ACT (show states), WL | on write | none |  |
| One by one | Track every regular episode of a season individually as you go. | 1 U, 5 R, 25 R, 100 E shows | WL, EP | on write | full |  |
| Caught up | Reach Caught up on shows that still have more episodes to come. | 1 C, 5 U, 20 R, 50 E shows | ACT (show states), WL | on write | partial |  |
| Comfort watch | Use Watch again and bring a second pass of a show to Seen. | 1 R, 3 E, 10 E, 25 L shows | WL, EP | on write | full |  |
| Picking up | Return to a show through Pick up in My shows and track a new episode. | 1 U, 5 R, 20 R, 50 E shows | OPEN (Pick up), WL | on write | none |  |
| Welcome back | Track a new season of a show that was in Waiting for episodes. | 1 U, 5 R, 15 R, 40 E shows | ACT (show states), WL | on write | none |  |
| Priorities, priorities | Set a show you started to Dropped and continue tracking another show you want to see. | 1 C | ACT (show states), WL | on write | partial |  |
| Quick and intense | Bring a miniseries to Seen by tracking all its regular episodes. | 1 U, 5 R, 25 R, 100 E shows | WL, TF (needs a miniseries flag) | on write | full | Needs a miniseries flag in the catalog. |
| Through every season | Track every regular episode of a show with at least eight seasons in a single pass. | 1 L, 3 L, 10 L, 25 L shows | WL, EP | on write | full |  |

## Words and reviews (7)

Reviews on scores, titles and episodes.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| In your words | Write reviews of at least 60 characters on different titles you score. | 1 C, 10 U, 50 R, 100 R, 200 E, 500 L reviews | S (review) | on write | full |  |
| Compared tastes | Open a Compare tastes page with another member. | 1 C | ACT (feature) | on write | none | Q37 dropped it; picked again (open question). |
| Safe to read | Write reviews with a spoiler-free introduction and keep the spoilers covered. | 1 U, 5 R, 25 R, 100 E reviews | TALK | on write | none |  |
| Episode notes | Write a review with your score for an episode you have seen. | 1 U, 5 R, 25 E, 100 E, 500 L episodes | TALK | on write | none |  |
| Helpful words | Write reviews that receive helpful reactions from different members. | 1 R, 5 E, 20 E, 50 L, 100 L reviews | TALK (reactions), ACT | on event | none |  |
| Worth discovering | Write reviews of lesser-known titles you love that receive helpful reactions. | 1 R, 5 E, 15 E, 50 L reviews | TALK (reactions), ACT | on event | none |  |
| Trendsetter | Write the first public review on a title and receive a helpful reaction from another member. | 1 R, 5 R, 25 E, 100 E, 200 E, 500 L, 1,000 L titles | TALK, S (review) | on event | partial |  |

## Share lists and cards (6)

Share lists, list prompts, Remix and share cards.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| My top 5 | Make share lists with five titles each and keep them available. | 1 C share lists | L | on write | full |  |
| My own take | Remix another member's share list and make at least two different picks. | 1 U, 5 R, 20 E share lists | L | on write | full |  |
| Card designer | Make share cards for different share lists using different card designs. | 2 U, 3 R, 5 E card designs | ACT (card shared) | on write | none |  |
| In color | Use different color themes when sharing cards for different lists. | 3 U, 5 R, 10 E color themes | ACT (card shared) | on write | none | 7 card themes exist; the 10 step can't be reached. |
| Lots to talk about | Make share lists about different topics with at least three fresh picks in each list. | 3 R, 10 E, 25 E, 50 L topics | L (prompt) | on write | partial | 8 suggested topics exist; own titles need a topic grouping. |
| Good one | Have different members discover a title through your share lists and later log a watch. | 1 L, 3 L, 10 L, 25 L, 50 L members | OPEN (others), WL | on event | none |  |

## Community and social (24)

Follows, taste neighbors, comments, reactions and helping the catalog.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| Following along | Follow members whose picks you later watch and score. | 1 C, 5 U, 15 R, 50 E members | OPEN, FOL, S/WL | on write | none |  |
| Worth following | Have members with a verified email and 10 scored titles follow you for at least a month. | 1 U, 5 R, 15 E, 50 E, 150 L members | FOL | nightly | none |  |
| Good company | Become friends with members and stay friends for a month. | 1 C, 5 U, 15 R, 30 E, 75 L friends | FOL | nightly | none |  |
| Blind date | Become friends with taste neighbors who share at least 15 scored titles with you. | 1 U, 5 R, 15 R, 40 E neighbors | FOL, taste comparison | on event | none |  |
| Taste twins | Become friends with a Taste twin who shares at least 50 scored titles with you. | 1 R, 3 E, 10 E, 25 L friends | FOL, taste comparison | on event | none |  |
| Different worlds | Score a title you found through a friend whose taste is Different worlds from yours. | 1 U, 5 R, 15 R, 40 E titles | OPEN, FOL, S/WL | on write | none |  |
| Good call | Score a title 8 or higher and have a member who follows you later give it 6 or higher. | 1 U, 5 R, 20 E, 75 E, 250 L titles | S, FOL | on event | none |  |
| Trusted taste | Make a good call for different members who follow you. | 3 R, 10 E, 25 E, 75 L, 200 L members | S, FOL | on event | none |  |
| Trading picks | Make a good call for a friend who makes a good call for you on a different title. | 1 U, 5 R, 15 R, 40 E friends | S, FOL | on event | none |  |
| Multiplicator | Make a good call on a hidden gem with fewer than 10,000 votes on every source. | 1 R, 5 E, 20 E, 50 L, 150 L titles | S, FOL, ACT | on event | none |  |
| From the pulse | Watch and score titles you discovered through the member pulse. | 1 C, 5 U, 25 R, 100 E titles | OPEN, FOL, S/WL | on write | none |  |
| First thoughts | Start an episode's first conversation and receive a reply from another member. | 1 U, 5 R, 20 R, 75 E shows | TALK | on event | none |  |
| Conversation starter | Start a title conversation that draws replies from at least two different members. | 1 U, 5 R, 20 R, 50 E titles | TALK | on event | none |  |
| Thanks for the fish | Have members react to your replies in title or episode conversations. | 1 C, 5 U, 20 R, 50 E, 150 L members | TALK | on event | none |  |
| Back and forth | Have a conversation where you and another member each reply twice and both receive a reaction. | 1 U, 5 R, 15 R, 40 E conversations | TALK | on event | none |  |
| Warm welcome | Reply to a new member's first comment and have them reply or react to you. | 1 U, 5 R, 20 E, 50 E, 150 L members | TALK | on event | none |  |
| Made a friend | Become friends with a member you first met through a title or episode conversation. | 1 U, 5 R, 15 R, 40 E friends | TALK, FOL | on event | none |  |
| Good to hear | Receive reactions from different members on your reviews, comments and activity. | 3 U, 10 R, 30 E, 100 E, 300 L members | TALK | on event | none |  |
| New perspective | Receive a reaction from a member whose score on that title differs from yours by at least four points. | 1 U, 5 R, 15 R, 40 E members | TALK | on event | none |  |
| Good catch | Report incorrect title information that the GoodWatch team fixes. | 1 U, 5 R, 20 E, 75 E, 200 L titles | FB (needs an outcome) | on event | partial |  |
| Streaming scout | Help the GoodWatch team correct where a title is available to stream. | 1 U, 5 R, 15 R, 50 E titles | FB (needs an outcome) | on event | partial |  |
| Episode expert | Help the GoodWatch team correct episode information for different shows. | 1 R, 5 E, 15 E, 40 L shows | FB (needs an outcome) | on event | partial |  |
| Fixed it together | Report a problem that the GoodWatch team confirms and fixes in the app. | 1 R, 3 E, 10 E, 25 L fixes | FB (needs an outcome) | on event | partial | Needs a shipped-fix receipt linked to the report. |
| Coming for you *(added)* | First reviewer for a title, includes a score | 1 R | S (review), TALK | on event | partial |  |

## Growth and inviting (16)

Bringing new members: taste links, invites and cards that get opened.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| Bring a friend | Have a friend join GoodWatch through your taste link and score 10 titles. | 1 C, 3 U, 10 R, 25 E, 75 L members | VIS, AU, S | on event | none |  |
| Curious friends | Have new visitors use your taste link to score enough titles to see how your tastes compare. | 3 U, 10 R, 30 E, 100 E, 300 L visitors | VIS, AU, S | on event | none |  |
| Here to stay | Invite members who return to score or log a watch in four different weeks after joining. | 1 R, 3 E, 10 E, 25 L, 50 L members | VIS, S/WL | nightly | none |  |
| Best buddies | Become friends with someone who joined through your taste link and stay friends for three months. | 1 U, 3 R, 10 R, 25 E friends | VIS, FOL | nightly | none |  |
| Pass it on | Invite members who go on to bring another member to GoodWatch. | 1 R, 3 E, 10 E, 25 L members | VIS, AU, S | on event | none |  |
| Shared picks | Have new visitors open your shared list card and explore one of its titles. | 3 U, 10 R, 50 E, 200 E, 1,000 L visitors | VIS, AU, S | on event | none |  |
| Inspired to join | Have visitors join through one of your share lists and score 10 titles. | 1 U, 3 R, 10 E, 25 E, 75 L members | VIS, AU, S | on event | none |  |
| Made their own | Have new members join through your share list and publish a Remix of it. | 1 R, 3 E, 10 E, 25 L members | VIS, L | on event | none |  |
| In the spotlight | Have new visitors open your badge card and explore your public profile. | 3 U, 10 R, 30 E, 100 E, 500 L visitors | VIS, AU, S | on event | none |  |
| Look mum no TV | Have someone join through your badge card and score 10 titles. | 1 R, 3 E, 10 E, 25 L members | VIS, AU, S | on event | none |  |
| Shared memories | Have new visitors open your Recap card and explore a title from your Recap. | 3 U, 10 R, 50 E, 200 E, 1,000 L visitors | VIS, AU, S | on event | none |  |
| Next year's company | Have new members join through your Recap card and score 10 titles. | 1 R, 3 E, 10 E, 25 L, 75 L members | VIS, AU, S | on event | none |  |
| Found through you | Have visitors discover GoodWatch through your public profile and join with 10 scored titles. | 1 U, 5 R, 15 E, 50 E, 150 L members | VIS, AU, S | on event | none |  |
| Good influence | Have someone join through your shared picks and later log a watch of one of those titles. | 1 U, 5 R, 15 R, 50 E members | VIS, WL | on event | none |  |
| New voice | Invite members who go on to write a review that another member reacts to. | 1 R, 3 E, 10 E, 25 L, 50 L members | VIS, TALK | on event | none |  |
| Growing circle | Invite members who each become friends with at least three other members besides you. | 1 R, 3 E, 10 E, 25 L members | VIS, FOL | nightly | none |  |

## Other apps (26)

YepWatch, the Discord bot, AI apps through MCP, and imports.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| I'm your host tonight | Host a YepWatch room where at least two other people vote and reach a decision with you. | 1 C, 5 U, 20 R, 75 E, 200 L decisions | YW | on event | partial |  |
| Count me in | Give a Yep to a title that becomes your room's watch pick. | 1 C, 5 U, 25 R, 100 E titles | YW | on event | partial |  |
| Roll with it | Reach a decision with the YepWatch dice roll and log a watch of the pick. | 1 U, 5 R, 15 R, 50 E titles | YW (dice flag), WL | on event | partial |  |
| Couch friends | Become friends on GoodWatch with members you first shared a YepWatch decision with. | 1 U, 5 R, 15 R, 40 E friends | YW, FOL | on event | none |  |
| Converted | Host a YepWatch guest who joins GoodWatch and scores 10 titles. | 1 U, 3 R, 10 E, 25 E, 75 L members | YW, VIS, AU, S | on event | none |  |
| Yep | Return to YepWatch decision history and log a watch of a past pick. | 1 C, 5 U, 20 R, 75 E titles | OPEN (YepWatch history), WL | on write | none |  |
| All in | Reach a YepWatch decision where all people gave the watch pick a Yep. | 2 R, 4 E, 6 E, 8 L, 10 L people | YW | on event | partial |  |
| Discord connected | Link Discord with /link and use /score or /seen for a title. | 1 C | DC, ACT (surface) | on write | partial | The Discord bot has /rate, not /score. |
| Together on Discord | Use /together to reach a watch pick with other Discord members. | 1 U, 5 R, 20 R, 75 E titles | DC (needs outcomes) | on event | none |  |
| Card on Discord | Share a /card that another linked Discord member uses to explore the title. | 1 U, 5 R, 20 R, 50 E members | DC, OPEN | on event | none | The Discord bot has no /card command. |
| Server host | Use /setup in a Discord server where three other members go on to use GoodWatch. | 1 R, 3 E, 10 E, 25 L servers | DC (needs outcomes) | on event | none |  |
| Across servers | Find a different title to watch through GoodWatch in each of several active Discord servers. | 2 R, 3 E, 5 E, 10 L servers | DC, OPEN | on event | none |  |
| Discord picks | Log a watch of a title suggested to you by /next, /discover or /similar. | 1 C, 5 U, 25 R, 100 E titles | DC, OPEN | on event | none | /next answers with episodes, not titles. |
| Server neighbors | Find a taste neighbor in Discord and become friends on GoodWatch. | 1 U, 3 R, 10 R, 25 E friends | DC, FOL | on event | none |  |
| AI connected | Connect GoodWatch to an AI app and use it to explore your taste or find a title. | 1 C | MCP, ACT | on write | partial |  |
| In conversation | Score titles through a connected AI app. | 1 C, 10 U, 50 R, 200 E titles | MCP, ACT (surface) | on write | partial |  |
| AI picked it | Log a watch of a title an AI app found for you through GoodWatch. | 1 U, 5 R, 25 R, 100 E titles | MCP, OPEN | on write | none |  |
| Across AI apps | Use different connected AI apps to find titles you later watch and score. | 2 R, 3 E, 5 L AI apps | MCP, OPEN | on write | none |  |
| GoodWatch everywhere | With one account, score a title on the web, reach a YepWatch decision on your phone, use the Discord bot and log a watch through an AI app. | 1 R | ACT (surface), YW, DC, MCP | on write | partial |  |
| Movie memories | Bring scores or watches for at least 10 titles into GoodWatch from IMDb, Letterboxd or any other platform. | 1 C | IMP | on event | full |  |
| Show memories | Bring episode history for at least 5 shows into GoodWatch from Trakt, TV Time or any other platform. | 1 C | IMP | on event | full |  |
| Home library | Bring watches for at least 10 titles into GoodWatch from Plex. | 1 U | IMP | on event | full |  |
| Anime memories | Bring scores or watch history for at least 10 titles into GoodWatch from MyAnimeList, AniList or AniDB. | 1 U | IMP | on event | full | AniList and AniDB aren't import sources; MyAnimeList and Kitsu are. |
| Join the club | Transfer your guest progress when you join and later score a new title with your account. | 1 C | ACT (guest transfer), S | on write | none |  |
| Yours to keep | Export your GoodWatch data after building a history of at least 10 titles. | 1 C | ACT (export) | on write | none | Export isn't built: Settings, Export is a placeholder. |
| All together | Bring useful history from different apps into one GoodWatch account. | 2 U, 3 R, 5 R, 8 E apps | IMP | on event | full |  |

## Time and streaks (12)

Weekly streaks, anniversaries and the seasons of the year.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| Week by week | Score or log a watch of a different title each week for consecutive weeks. | 4 U, 8 U, 12 R, 16 R, 20 R, 24 E, 28 E, 32 E, 36 L, 40 L weeks | S, WL, AU (time zone) | nightly | full |  |
| Every month | Score a different title in every month of a calendar year. | 1 R, 2 E, 3 E, 4 L, 5 L years | S, WL, AU (time zone) | nightly | full |  |
| Thanks for being here | Stay a GoodWatch member and use your account in at least two months of each membership year. | every year (C → L) | S, WL, AU (time zone) | nightly | full |  |
| As it airs | Keep up with a show's new episodes in at least six different weeks while it airs. | 1 U, 5 R, 15 E, 40 E, 100 L shows | WL, EP | nightly | full |  |
| Premiere week | Watch a show's first episode within seven days of its premiere. | 1 U, 5 R, 20 E, 50 E, 150 L shows | WL, EP | nightly | full |  |
| Finale week | Watch a show's series finale within seven days of airing after keeping up with at least three earlier episodes. | 1 R, 5 E, 15 E, 40 L shows | WL, EP | nightly | full | Needs a series-finale flag in the catalog. |
| Day one | Watch a title on the day it becomes available on one of your services. | 1 U, 5 R, 20 E, 50 E, 150 L titles | AV, ACT (services changed), WL | nightly | partial |  |
| Cozy winter | Watch three different titles with the Cozy mood during one winter. | 1 U, 3 R, 5 R, 10 E winters | WL, TF, TA, SET (country) | nightly | full |  |
| Scary October | Watch five different horror titles during October. | 1 U, 3 R, 5 R, 10 E Octobers | WL, TF, TA, SET (country) | nightly | full |  |
| Summer romance | Watch three different titles with the Romantic mood during one summer. | 1 U, 3 R, 5 R, 10 E summers | WL, TF, TA, SET (country) | nightly | full |  |
| Four seasons | Watch a different title with a different mood in each season of the same year. | 1 R, 2 E, 3 E, 4 L, 5 L years | WL, TF, TA, SET (country) | nightly | full |  |
| Year after year | Return to the same show for new episodes in at least 3 different calendar years. | 1 R, 3 E, 10 E, 25 L shows | WL, EP | nightly | full |  |

## Rare and secret (20)

Long-term badges few members will ever earn, and secret ones.

| Badge | Condition | Steps | Needs | Check | Backfill | Note |
|---|---|---|---|---|---|---|
| World of stories | Score 2,000 different titles spanning at least 20 production countries. | 1 L | S, TF | on write | full |  |
| Thousands and thousands | Track different episodes across at least 25 shows. | 1,000 L, 2,500 L, 5,000 L, 10,000 L episodes | WL, EP | on write | full |  |
| Many times | Bring a show with 20+ episodes to Seen across five separate passes with every aired episode tracked in each pass. | 1 L, 3 L, 10 L, 25 L shows | WL, EP | on write | full |  |
| Widely appreciated | Write a review that receives reactions from many different members. | 25 L, 50 L, 100 L, 250 L members | TALK | on event | none |  |
| Early adopter | Be one of the first 1000 GoodWatch members. | 1 L | AU | nightly | full | Deleted accounts lose their creation date: freeze the cohort once. |
| Remix favorite | Create a share list that different members Remix and publish. | 10 L, 25 L, 50 L, 100 L members | L | on event | partial |  |
| Community favorite | Make a good call on one title for many different followers. | 25 L, 50 L, 100 L, 250 L followers | S, FOL | on event | none |  |
| Hidden treasure | Make good calls on 100 different hidden gems for at least 25 different followers. | 1 L | S, FOL, ACT | on event | none |  |
| A decade together | Use GoodWatch in every month of 10 consecutive calendar years. | 1 L | S, WL, AU (time zone) | nightly | full |  |
| Friends | Stay friends with 100 different active members for at least a year. | 1 L | FOL | nightly | none |  |
| Catalog champion | Help the GoodWatch team fix information for 250 different titles across at least five years. | 1 L | FB (needs an outcome) | on event | partial |  |
| Perfect circle | Invite 25 members who each stay active on GoodWatch for at least a year. | 1 L | VIS, S/WL | nightly | none |  |
| 🔒 Full circle | Watch a title you discovered through a Remix of your own share list. | 1 R | L, OPEN, WL | on write | none |  |
| 🔒 A welcome surprise | Become Taste twins with someone who first joined GoodWatch through your taste link after you share 50 scored titles. | 1 R | VIS, taste comparison | on event | none |  |
| 🔒 Do you remember when | Reach a YepWatch decision with a friend you met through a GoodWatch title conversation. | 1 R | TALK, FOL, YW | on event | none |  |
| 🔒 Against the odds | Reach a unanimous YepWatch decision with two friends who are both in Different worlds with you. | 1 R | YW, FOL, taste comparison | on event | none |  |
| 🔒 Unlikely coincidence | Find a title through an AI app, choose it in a YepWatch room and score it, all on the same day. | 1 L | OPEN (MCP), YW, ACT (surface) | on write | none |  |
| 🔒 Big leap | Log a watch dated February 29. | 1 R | WL, EP | on write | full |  |
| 🔒 Exactly a year | Log another watch of a title exactly one calendar year after your first watch of it. | 1 R | WL, EP | on write | full |  |
| 🔒 On the pulse of time | Track a show's premiere in its first week and its series finale in its final week at least five years later. | 1 L | WL, EP | nightly | full | Needs a series-finale flag in the catalog. |
