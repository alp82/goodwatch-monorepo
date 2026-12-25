# Streaming hints

Our streaming offers list a new show one to three days after its premiere. Until then a title page could only say "No
streaming info yet". A **streaming hint** fills that gap: where another source says the show streams, such as "On HBO
Max", or "On HBO Max from December 25" before the premiere.

A hint is a claim. It looks like an offer, with the tag "Premiere", and it leads to the service's front page
("hbomax.com") instead of the show's own page. It never counts as an offer: it is stored apart from the offers, and has
no effect on filters (such as "on my services"), Newly available, streaming changes, notifications, the title questions
or the data for search engines.

## The rules

`streamingHint` in `goodwatch-webapp/app/domain/streaming-hint.ts` is the one place that decides whether a title has a
hint in a country. Every page asks it; `withStreamingHint` in `app/server/streaming-hints.server.ts` asks it for a title.

- **Countries.** A hint holds only where the service already carries another show of the same network in our own offers.
  An HBO show gets "On HBO Max" in Germany and nothing in Canada, where Crave has HBO's shows. That HBO Max operates in a
  country isn't enough.
- **End.** A hint ends in a country when the same service has an offer to stream there, or 30 days after the premiere.
  Once the service has an offer in any country, the hint ends in the others 4 days after that first offer: a service
  that starts a show in one country often doesn't have it in all. An offer that was withdrawn by the premiere doesn't
  count, and one listed ahead of the premiere counts from the premiere on.
- **Other services.** Their offers stand beside the hint. An Amazon channel of the service is another service, and keeps
  its full name beside it.
- **Day.** Our premiere day and the source's can differ. The later one counts, so a page never promises a show that
  isn't there yet. Until that day a hint names it and has no link.
- **Link.** `app/domain/service-sites.json` holds the front pages by service id. A service that isn't in it gets no link.

## Where a member sees one

A list only shows a hint for one of the member's own services, and only while none of their services carries the title.
`streamingHintsFor(country, keys)` in `app/server/streaming-hints.server.ts` asks the rule for a list's titles, with the
services that carry them.

| Place | What it shows |
| --- | --- |
| Posters, rows, share lists | The service's logo and the tag; before the premiere "from Dec 25" |
| Quick view | Under your services, in place of "Not on your services" |
| Up next | "on HBO Max" in a show to start; before the premiere the line reads "On HBO Max from December 25" |
| Want to See, filtered to My services | The filter still hides the show. One row above the list names it (`ownPremieres`), if it passes every other filter |
| The TV | Tonight, Popular, My shows and the title. Its Watch key is the site it opens: "hbomax.com ↗" |
| Weekly email | "Harry Potter is on HBO Max now." with the tag, in the week of the premiere |

The TV's title and Tonight also name a hint for a service the person doesn't have, when nothing else streams the title.

The Weekly email tells of a premiere once. `doc.user_weekly_premiere` notes the title and the service before the email
goes out, and the arrival of the same service's offer is then left out of later emails. The arrival still stands in the
Inbox and in Newly available. If the note can't be written or read, the email goes out without the premiere.

Members' emails have no premieres while `PREMIERES_IN_WEEKLY_EMAIL` in `app/server/inbox/weekly.server.ts` is `false`:
the owner approves a test email first. The preview and "Send it to me" on `/admin/weekly-email` always have them, and
note nothing. To switch premieres on, set it to `true` and deploy.

## Where hints come from

`f/sync/streaming_hints` (Windmill, daily at 05:00 UTC) takes every show that premieres between 30 days ago and 30 days
from now and has an IMDb or TheTVDB id. It looks each one up at TVmaze and writes the table `streaming_hint`.

- The service is TVmaze's web channel, or its network for a show without one. It is matched to our catalog by name.
- The countries come from our own offers of the last two years: where the service streams another show of one of the
  show's TMDB networks. If TVmaze names one country for the service, only that one can count.
- Whether the row says "Subscription" or "Free" follows how the service mostly offers those other shows.
- A lookup that fails keeps its row until the next run. A run with more than a tenth of its lookups failed raises.
- TVmaze allows 20 calls in 10 seconds. The flow sends about one a second, so a run of 400 shows takes about 10 minutes.

`streaming_hint` has one row per title and source. A second source, such as manual corrections, writes rows with its own
`source`, and `streamingHint` takes the first claim that holds, in the order it is given.

The servers read the table every 10 minutes into memory. A page never waits for it, and shows no hint until it is there.

### Known limits

- One other show is enough to open a country, so a single stray offer of the service can open one too.
- A service can hold a show in some countries and not in others where it has the network's other shows. The hint is
  wrong there until 4 days after the service's first offer.
- The first offer's day comes from `availability_history` and covers stays that have ended. It is the day we first saw
  the offer, so it can be a day or two after the service started the show.
- The country rule needs another show of the network, so a network's first show gets no hint.

## License

The TVmaze API is licensed under [CC BY-SA](https://www.tvmaze.com/api). It asks for a credit with a link, which is in
the footer of every page and in the credits of the About page, and for share-alike of adapted data. The table keeps the
source and its page address with every row, so TVmaze's data stays separable from ours.

## Deploy

Two tables are new. `streaming_hint` must exist before the title deletion job next runs, because that job deletes from
it. `user_weekly_premiere` must exist **before the webapp deploys**: deleting an account and the Inbox's yearly clean-up
delete from it, and fail without it.

1. Push the changes in `goodwatch-flows` to main, without the webapp's. The Windmill sync adds the script and its
   schedule.
2. Run `f/sync/init/cratedb` with `dry_run: true`, check that it adds only `streaming_hint` and
   `user_weekly_premiere`, then run it for real.
3. Run `f/sync/streaming_hints` once.
4. Push the webapp.

A webapp server that starts before `streaming_hint` exists logs a failed refresh, shows no hints, and tries again.

To turn hints off, disable the schedule and delete the rows of `streaming_hint`. The pages follow within 10 minutes.
