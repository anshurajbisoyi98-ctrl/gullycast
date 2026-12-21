# Gullycast

A live cricket match centre: every ball the moment it is bowled, the ones you missed when your network dropped, and answers that are counted, never guessed. The demo match at `/match/demo` never stops.

The brief is in [docs/BRIEF.md](docs/BRIEF.md). The three walkthrough questions are answered in [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md).

## Run it

Needs Node 24+, pnpm, and local Postgres and Redis binaries. The script keeps its own data in `.local/` and leaves any other Postgres or Redis on your machine alone.

```bash
pnpm install && pnpm build
bash scripts/services.sh
REDIS_URL=redis://127.0.0.1:6399 pnpm start
```

Open http://localhost:3000. Settings are listed in [.env.example](.env.example); everything works without an LLM key, using templates and rules.

## How it fits together

```mermaid
flowchart LR
  subgraph Instances["Two identical instances"]
    A["Instance A: API, hub, simulator (leader)"]
    B["Instance B: API, hub, simulator (standby)"]
  end
  Fan1[Fans] <-->|WebSocket, HTTP| A
  Fan2[Fans] <-->|WebSocket, HTTP| B
  A <-->|"ball, chat, leaderboard"| R[(Redis pub/sub, rate limits)]
  B <--> R
  A --> P[(Postgres: every ball, users, predictions, chat)]
  B --> P
  A -.->|"after the ball is out"| L[LLM]
```

A ball is written to Postgres, which gives it the next `seq` and locks the over in the same transaction. Only then is it published. Commentary, scoring of predictions and alerts happen afterwards and cannot delay it. One scoring engine, [`src/shared/scoring.ts`](src/shared/scoring.ts), runs on the server and in the browser, so the two cannot disagree.

| Where | What |
|---|---|
| `src/shared` | Types and the scoring engine |
| `src/server/simulator.ts` | The match, leader election, bowling one ball |
| `src/server/hub.ts` | WebSocket fan-out, replay, gap repair |
| `src/server/predictions.ts` | Locking, scoring, leaderboard |
| `src/server/ask.ts`, `commentary.ts`, `grounding.ts`, `moderation.ts` | The AI features and their guards |
| `src/client` | Landing page, match centre, offline worker |

## API

Errors are `{ "error": "..." }`: 400 bad input, 401 not logged in, 403 not allowed, 404 no such match, 409 conflict, 422 abusive, 429 too fast.

| Route | Notes |
|---|---|
| `GET /api/health` | `{ "status": "ok" }` |
| `POST /api/auth/signup`, `/login` | `{ token, user }`. Send `Authorization: Bearer <token>` |
| `GET /api/matches`, `/api/matches/:id`, `/:id/scorecard` | List, full snapshot, scorecard |
| `GET /api/matches/:id/balls?since=` | Every ball after `since` |
| `WS /ws?matchId=&since=` | Missed balls first, then live. Without `since`, live only |
| `POST /api/matches/:id/predictions` | `{ innings, over, bucket }`. Overs count from 1. Only the next over is open; `GET /api/matches` shows it as `openOver` |
| `GET /api/matches/:id/leaderboard` | |
| `POST /api/matches/:id/chat` | 5 messages per 10 s |
| `POST /api/matches/:id/ask` | `{ answer, answered, query, asOfSeq }` |
| `POST /api/matches/:id/simulate` | Admin only. `{ balls }`, 1 to 30 |

## Check it

```bash
pnpm typecheck && pnpm test
```
```bash
pnpm test:e2e
```
```bash
pnpm test:load http://localhost:3000
```

`pnpm test` starts real pairs of servers and covers the contract, replay with drops timed against publishing, simultaneous predictions, a model that lies or hangs, and killing the instance that is bowling. `test:e2e` acts out every feature in a browser, with the site and server together and on separate addresses. `test:ai` tries the AI features with the real model in `.env`. `test:load` runs 50 fans against any address, including the live one.

## Deploy

Server on Render, site on Vercel: [docs/DEPLOY.md](docs/DEPLOY.md).

## Known limits

See [docs/DECISIONS.md](docs/DECISIONS.md).
