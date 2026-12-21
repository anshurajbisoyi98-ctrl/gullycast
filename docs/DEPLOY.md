# Putting it online: Railway

One project with three parts: Postgres, Redis, and this repository, built from the [`Dockerfile`](../Dockerfile). The server also serves the site, so there is one address to share and test.

1. **Account.** Sign up at railway.com with GitHub. An account not linked to GitHub has restricted outbound access, which could stop the AI.
2. **Create it**, from this folder. `railway add` prints the names it gives the databases; use those below if they differ.
   ```bash
   railway login
   railway init --name gullycast
   railway add --database postgres
   railway add --database redis
   railway add --service gullycast --repo anshurajbisoyi98-ctrl/gullycast --branch main \
     --variables 'DATABASE_URL=${{Postgres.DATABASE_URL}}' --variables 'REDIS_URL=${{Redis.REDIS_URL}}'
   railway scale --service gullycast southeast-asia=2
   railway domain --service gullycast
   ```
3. **Secrets.** On the service's Variables page add `GROQ_API_KEY`, `GEMINI_API_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and a long random `JWT_SECRET`. Use keys made only for this site, with no billing attached: Railway had a [breach of stored variables](https://blog.railway.com/p/preliminary-report-october-security-incident) in October 2026.
4. **Health check.** In the service's settings set the path to `/api/health`, so a new version takes over only once it answers.
5. **Check.** `pnpm test:load https://<address>`, then ask one question.

Put Postgres and Redis in the same region as the server (Southeast Asia), or every ball waits on a slow round trip.

## Cost

Read on 21 December 2026: a new account gets $5 of credit for 30 days without a card, and services stay awake. When it runs out they stop, so move to Hobby ($5 a month, including $5 of usage) if the site must stay up longer.

## Render instead

[`render.yaml`](../render.yaml) sets up the same three parts there: New, Blueprint, choose the repository. The free server sleeps after 15 minutes without visitors and allows one instance, and the free database is deleted some weeks after day 30. Always-on is $7 a month. To host the site separately, on Vercel for example, build it with `VITE_API_URL` set to the server's address.
