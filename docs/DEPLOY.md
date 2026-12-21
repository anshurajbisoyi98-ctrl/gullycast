# Putting it online: Render for the server, Vercel for the site

1. **GitHub.** Push this repository.
2. **Render.** New, Blueprint, choose the repository. It reads [`render.yaml`](../render.yaml) and creates the server, Postgres and Redis. Fill in `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GROQ_API_KEY` and `GEMINI_API_KEY` when asked. Note the address, such as `https://gullycast-api.onrender.com`.
3. **Vercel.** Import the same repository. Add one environment variable, `VITE_API_URL`, set to the Render address with nothing after it. Deploy. Change it later and you must redeploy, because it is built into the page.
4. **Check.** `pnpm test:load https://<render address>`, then try voice and wicket alerts on a phone.

## Which link to submit

The brief's tests call `/api/...` and `/ws` on one address. **Give them the Render address**: it serves the API, the live connection and the site. The Vercel address serves only the site.

## Render's free plan

- The server sleeps after 15 minutes without incoming traffic, takes about a minute to wake, and the demo match stops meanwhile. The brief asks for an always-live match.
- One instance only, so two-instance scaling cannot be shown live.
- The free database is deleted some weeks after it is 30 days old.

An always-on server is $7 a month (`plan: 0.5c-512mb`) on the price list read on 21 December 2026.
