# Shared personal scoring

## The score strip — 2026-12-16

Owner decisions Q233, Q244 and Q248 (December 2026) replaced the four words over ten numbers with one strip of ten exact scores, the same in every web location and on the TV. The source audit is `~/.cache/gw-community/score-input/inventory.md` (local).

- `ui/scoring/ScoreStrip.tsx` is the only score input. Ten square keys in the score colors, each with its color as a bottom edge; the chosen key takes its full color, grows a little, gets a white ring and is the only key with round (5 px) corners. No word row. `size="compact"` is for rows of a long list and selection bars.
- Where a host can take a score back it passes `onClear`: pressing the chosen key clears, as do Delete and Backspace with the focus in the strip. `ScoreStripClear` goes at the end of the host's own heading line (never its own row): nothing without a score; with one, a ghost "× Clear", and with `pill` the score as `ScorePill` size M and a hairline before it. Leave `pill` out where the score already shows right above (title page, quick view, explorer, posters, library, Quick list).
- Keyboard, with the focus in the strip: 1 to 9 and 0 (10) score; arrows, Home and End only move the focus, because every score is a save. The rules are pure and tested in `ui/scoring/score-strip-keys.ts`.
- Hosts own saving, guest limits, analytics, confirmation, watch effects and what follows a score. Clear is offered in the score dialog (title page, quick view, explorer, poster cards, library, Watch next, episodes and seasons), Quick list and the Talk review composer. The rating flow (onboarding, taste quiz, Rate more), Your scores, selection bars, the taste invite and the TV never clear.
- The TV's `RatingStrip` draws the same ten keys as remote `Item`s (`score:1` to `score:10`); the remote starts on 7 and walks 1 to 10.
- Discord keeps its native select. The YepWatch app has no personal score input yet; a React Native strip could reuse `scoreKeyStyle`, the key rules and the colors from `utils/ratings.ts`.

## Before: words over numbers — 2026-10-18

The October design put four word choices (Bad 3, Mediocre 5, Good 7, Excellent 9) above all ten exact scores, captured on branch `prototype/scoring-20261018`, commit `f4c407b3f1e6c7e41057c04676170beda0699b4f`; audit in [the scoring inventory](../../research/scoring/inventory.md). What still holds from it:

- The shared `ScoreDialog` opens as a phone sheet, a 36rem tablet panel and a 42.5rem desktop panel. It limits height to the viewport, scrolls when needed, restores focus and preserves contextual headers, footers and follow-up steps. `TitleScoreDialog` connects ordinary title editors to existing guest/member persistence.
- Watch semantics, guest limits, quiz progression and the details page's first-show-rating question stay with their existing controllers. Interaction-only dialogs remain lazy-loaded.
- My library discards its temporary optimistic score after refresh, including failure, rather than masking the mutation's rollback indefinitely.
