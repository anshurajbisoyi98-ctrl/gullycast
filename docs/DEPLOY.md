# Putting it online: one AWS server

The live site is a single machine (`t4g.small`, 2 GB, Sydney) running [`deploy/compose.yaml`](../deploy/compose.yaml): Caddy for https, two copies of the server, Postgres and Redis. Only ports 80 and 443 are open to everyone. If one copy dies, the other takes over the match and Caddy sends visitors there.

## Set it up

1. **A machine.** Ubuntu 24.04, 2 GB of memory, 20 GB of disk, a fixed address, ports 80 and 443 open, and 22 open only to you.
2. **An address.** `gullycast.<ip with dashes>.sslip.io` points at that IP without buying a domain. Caddy gets the certificate by itself. A real domain works the same way: point it at the machine, set `SITE` in `deploy/.env` to it, and set `OLD_SITE` to the old address so its links redirect. The live site is on `gullycast.doorsteproas.dev`; the first sslip.io address now redirects there.
3. **Install.** Copy [`deploy/setup.sh`](../deploy/setup.sh) to the machine and run `bash setup.sh <address>`. It installs Docker, clones this repository, makes the database password and `JWT_SECRET`, and starts everything.
4. **Secrets.** On the machine, `~/gullycast/deploy/keys.sh` asks for the AI keys and the admin login. They stay in `deploy/.env` there. The live site also has `DEMO_ADMIN=on` in that file.
5. **Check.** `pnpm test:load https://<address>`, then ask one question.

**A new version:** `cd ~/gullycast && git pull && deploy/update.sh`. The two copies are replaced one at a time, so the match keeps going.

## What it gives up

- One machine is one point of failure. Two copies protect against a crash or a bad deploy, not against losing the machine. The next step is a managed Postgres and Redis with the copies on separate machines.
- There are no database backups. The data is a demo match.
- From India to Sydney and back takes about 0.3 seconds, because the account is tied to that region. Every ball still arrives in about a quarter of a second.

## Cost

Read on 21 December 2026: about $0.026 an hour for the server and its address, and at most $4 a month for the disk. That is about $20 a month, paid from AWS free plan credit.

## Railway instead

One project with three parts: Postgres, Redis, and this repository, built from the [`Dockerfile`](../Dockerfile).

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

A new account gets $5 of credit for 30 days without a card. After that it needs a plan.

## Render instead

[`render.yaml`](../render.yaml) sets up the same three parts there: New, Blueprint, choose the repository. The free server sleeps after 15 minutes without visitors and allows one instance, and the free database is deleted some weeks after day 30. Always-on is $7 a month. To host the site separately, on Vercel for example, build it with `VITE_API_URL` set to the server's address.
