# Progress

| Item | State |
|---|---|
| M1 to M7, G1, G2 | Built and tested on one machine |
| Offline scorecard | Tested in Chromium with the network off, in both layouts |
| Wicket alerts | A real wicket alert was received and shown in Google Chrome on a Mac. Not yet seen on a phone |
| Voice Ask | Tested with a stand-in for the recogniser. Real Chrome opened the microphone and noticed speech, but an automated browser got no words back. Needs a person to try it |
| AI with real models | Groq and Gemini tested on questions, moderation (English, Hindi, Hinglish), commentary and summaries: `pnpm test:ai` |
| Live site | Not deployed. Render and Vercel setup is ready: see [DEPLOY.md](DEPLOY.md) |

**Next:** deploy, set the keys, then run `pnpm test:load https://<site>` and try voice and alerts on a phone.
