# YepWatch launch brief · 11 December 2026

## Launch the next movie night

Start with the person who organizes movie night. One host can bring a whole group through an invitation link. Send public traffic to the [web app](https://yepwatch.com/) so friends on different phones can join as guests. Offer the [iPhone app](https://apps.apple.com/app/id6826403019) as a second choice. Apple’s US storefront lists version 1.0.0. The [Android enrollment guide](https://yepwatch.com/android-test.html) is live. A signed-out US Play listing check returned 404. The last documented Alpha release was build 20.

## Release sequence

| When | Who | Action and evidence |
| --- | --- | --- |
| Before the first public post | Release owner | Ship the App Store link and QR change. From the live homepage tap the iPhone button and scan the desktop QR. On two phones, have a guest open a fresh invite, vote, reach a shared pick and open the provider. Record device, build and result. Resolve a broken invite or decision before driving traffic. |
| Android closed test extended | Play account owner | Google reviewed the 11 December application at 20:32 that Friday and requested 14 more days of closed testing with real testers. The dashboard shared on 13 December shows 12 testers opted in for one day of the new period. Check for eligibility around 25 December after 20:32 and reapply when Play enables the button. |
| Once Google grants production access | Release owner | Verify the tested Android build, countries, store gallery and current Data safety answers. Submit the production release and follow its status through public availability. |
| First evening after the live check | Founder | Activate the GoodWatch website link and publish the founder post from @alperortac. Attach the first vertical clip. Ask five willing hosts to try it with someone they already watch with. Record the post URL and ask each host what they picked and where anyone got stuck. |
| 48 hours later | Founder | Read host replies and aggregate app activity. If guests cannot join or finish, fix that step and repeat the five-host run. If at least three hosts independently confirm a shared pick, approach one film-club organizer with the pitch below. Three of five is a proposed threshold for expanding outreach. |
| After Play approval and public availability | Release owner | Open the store signed out in a released country, then verify install and invitation on a device with no tester enrollment. Switch Android home buttons and QR from the enrollment guide to the public listing. Announce Android to existing testers and on the channel that produced confirmed movie nights. |
| End of week one | Founder | Compare confirmed movie nights, recurring friction and interested hosts by channel. Repeat the best-performing placement. Defer paid promotion until groups can consistently finish the journey. |

## Additional Android closed test

Keep at least 12 testers continuously opted in. The release and enrollment boxes are already checked. Google lists engagement and feedback practices as possible reasons for the decision. Its notice gives no app-specific finding. [Google Play testing guidance](https://support.google.com/googleplay/android-developer/answer/14151465)

**Message for existing testers on Discord or in private messages**

> Could you use the Android Play version of YepWatch to pick something with someone you actually watch with over the next two weeks? Please stay opted in. Your friend can join in their browser. Afterward, tell me where you got to, what you picked if you found a match, and anything that felt confusing. A quick reply here is perfect. If I change something you flagged, I’d love for you to try that step again.

**First week.** Ask existing testers to use the app on their next movie night. Include people hosting from Android and people joining an invitation on Android. Record the date, build or update, step reached, and feedback in an anonymized log. A group that stopped before finding a match is worth recording too.

**Second week.** Address reproducible blockers, deliver relevant fixes to the closed track or a compatible update, and invite the people who reported them to retry. Record what changed, which version they tried, and whether it helped. If no change was warranted, record that outcome.

**Reapplication.** Check the dashboard counter. Summarize actual tester participation, completed and interrupted sessions, feedback channels, and one concrete feedback-to-retest example if one occurred. The earlier application copy below is background for the new answers.

## Google Play production-access application

**How did you recruit testers?**

I invited friends and fellow builders who enjoy movies and TV shows to join the closed test.

**How did testers engage?**

Testers mainly tried the matching flow to see which titles they agreed on. Finding a shared pick is the main reason people use YepWatch on movie night, so their testing focused on the core experience.

**What feedback did you receive, and how?**

Testers shared feedback mainly on Discord and in private messages. They liked the idea and enjoyed finding matches. Their suggestions focused on making the experience easier to use.

**What changes did you make during testing?**

I added Your Yeps so people can revisit their own picks during voting and on the final screen. I also made the next step on Matches clearer: watch one shared pick, or choose favorites and break a tie when several titles match.

The founder’s session request to see their own Yeps during and after voting maps to the [Your Yeps implementation](https://github.com/alp82/goodwatch-monorepo/commit/579cf6506c888aec5b4f68d2ba18ff3d4455533f). The [Matches actions](https://github.com/alp82/goodwatch-monorepo/commit/ec838990d25545ec92da18d0d490f72cebdd11c3) and [multiplayer tiebreak check](https://github.com/alp82/goodwatch-monorepo/commit/431e0dddd84b9a5b1cf70dc6d94c01988a97a996) document the group decision flow. These are implementation examples. The available records identify tester feedback at the theme level.

**How easy was it to recruit testers?** Easy.

## Copy ready to publish

### GoodWatch website and personal X · launch evening

The Explore column in the GoodWatch footer links **Pick together with YepWatch** directly to the web app. Verify it from a signed-out page after deployment.

**@alperortac post** · “I’ll watch anything.” Four vetoes later, you’re still scrolling. I built YepWatch for that part of movie night. Send a friend a link, each vote Yep or Nope on your own phone, and see what you both want to watch. Try it tonight: https://yepwatch.com

Attach [the ten-second movie-night clip](yepwatch-media/tiktok-anything.mp4). Reply to hosts who try it with “What did you end up watching?”

### Reddit · after the first host replies

Start in [r/goodwatchapp](https://www.reddit.com/r/goodwatchapp/), the community linked from GoodWatch. Proposed title: **What did your couch pick this weekend?** Body: “I built YepWatch so everyone gets a private vote on movie night. You can try it with one friend in a browser at https://yepwatch.com. I’d love to hear what won, or where you got stuck if you never reached a pick.”

For a second, maker-focused audience, propose [r/SideProject](https://www.reddit.com/r/SideProject/). Title: **I built a movie picker where everyone gets a private veto**. Body: “I kept running into the same problem with group recommendations: a good recommendation for one person can be a hard pass for their friend. In YepWatch, each person votes privately and the group only sees overlap. Here’s the short walkthrough. If you try it with someone, was it clear how to go from a match to a final pick?” Attach the demo. Check the current submission instructions and pinned posts before choosing flair or including a link. The [public rules view](https://www.reddit.com/r/SideProject/about/rules/) did not expose detailed rules during preparation. Both communities are suggestions pending the founder’s selection.

### YouTube · first weekend

**Title:** How to pick a movie together with YepWatch

**Video:** [24-second landscape walkthrough](yepwatch-media/youtube-movie-night.mp4). Captioned gallery sequence showing the invitation, vote, match and streaming destination.

**Description:** Open a couch, send a friend the link, and find a movie you both want to watch. You can vote from separate phones and join as a guest in a browser. Start your movie night at https://yepwatch.com.

### TikTok · two separate evenings

1. [“I’ll watch anything” · 10 seconds](yepwatch-media/tiktok-anything.mp4). Caption: “Send this to the person who says they’ll watch anything. What was their last veto? #MovieNight”
2. [Two favorites and a tie · 11 seconds](yepwatch-media/tiktok-tiebreak.mp4). Caption: “Two movies left and you each want a different one. Would your couch accept the spin? #MovieNight”

Both exports use vertical frames, on-screen captions and the web address. Record watch-through and replies per clip, then compare how often viewers report trying a couch.

**Follow-up for existing Android testers**

Thanks for trying YepWatch. Which parts did you use with someone else, and how far did you get? If anything was confusing or stopped you from picking a title, which step was it? A sentence or two is plenty.

**Creative assets** · [Start a couch](../../yepwatch-app/store/assets/android/gallery-02-couch.png) · [Say Yep](../../yepwatch-app/store/assets/android/gallery-03-yep.png) · [Find a match](../../yepwatch-app/store/assets/android/gallery-05-match.png). Use captions describing each pictured step.

## Measure the group outcome

Before posting, record the previous seven days of web and mobile room_created, room_joined and match_confirmation_submitted in Rybbit. Record the same counts after 48 hours and seven days. These are aggregate client actions. A confirmed movie night for the pilot requires a host reporting that the group picked a title. Track outreach using channel, post URL, platform-reported clicks, hosts responding, confirmed picks and the most frequent blocker. Campaign query strings are discarded by the app. Use channel clicks and voluntary replies for attribution. [Analytics definitions](../../yepwatch-app/docs/analytics.md)
