# Progress

| Item | State |
|---|---|
| M1 to M7, G1, G2 | Built and tested on one machine |
| Offline scorecard | Tested in Chromium with the network off, in both layouts |
| Wicket alerts | A real wicket alert was received and shown in Google Chrome on a Mac and on an Android phone |
| Voice Ask | Answers read aloud in Chrome on a Mac. Tried by hand on an Android phone, where the free limit on the natural voice had run out |
| AI with real models | Groq and Gemini tested on questions, moderation (English, Hindi, Hinglish), commentary and summaries: `pnpm test:ai` |
| On a real phone | Tested over USB on a Samsung Galaxy A36, Android 16, Chrome 159: ball, predictions, chat, Ask, tabs, and the saved scorecard with no connection. No iPhone yet |
| Live site | Not deployed. Render and Vercel setup is ready: see [DEPLOY.md](DEPLOY.md) |

**Next:** deploy, set the keys, then run `pnpm test:load https://<site>` and try voice and alerts on an iPhone.
