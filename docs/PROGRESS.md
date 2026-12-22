# Progress

| Item | State |
|---|---|
| M1 to M7, G1, G2 | Built and tested on one machine |
| Offline scorecard | Tested in Chromium with the network off, in both layouts |
| Wicket alerts | A real wicket alert was received and shown in Google Chrome on a Mac and on an Android phone |
| Voice Ask | Answers read aloud in Chrome on a Mac. Tried by hand on an Android phone, where the free limit on the natural voice had run out |
| AI with real models | Groq and Gemini tested on questions, moderation (English, Hindi, Hinglish), commentary and summaries: `pnpm test:ai` |
| On a real phone | Tested over USB on a Samsung Galaxy A36, Android 16, Chrome 159: ball, predictions, chat, Ask, tabs, and the saved scorecard with no connection. No iPhone yet |
| Win chance, graphs, teams, emoji cheers | Tested with two server copies, and in Chromium at phone and computer sizes |
| Previous matches by player, next match, phases, stands, milestones, fielding | Checked against the scorecard over 40 simulated matches, and in Chromium at phone and computer sizes |
| Boundary bursts, filters, pictures to share | Tested in Chromium at phone and computer sizes |
| Fan rooms | Tested with two server copies, including two fans racing for the last seat and a server crash, and with 3,000 connected test fans on one laptop |
| Live site | https://gullycast.doorsteproas.dev, on AWS in Sydney (the first sslip.io address redirects there). The 50-fan test passes: see [DEPLOY.md](DEPLOY.md) |

**Next:** try voice and alerts on an iPhone.
