# Gullycast

[![CI](https://github.com/anshurajbisoyi98-ctrl/gullycast/actions/workflows/ci.yml/badge.svg)](https://github.com/anshurajbisoyi98-ctrl/gullycast/actions/workflows/ci.yml)

**Live: [gullycast.16-178-76-147.sslip.io](https://gullycast.16-178-76-147.sslip.io)**

A live cricket match centre. Every ball appears the moment it is bowled, the ones you missed come back when your network does, and answers about the match are counted, never guessed. The demo match never stops.

![The landing page: the question "What's the score?" beside a red cricket ball, with the live score under it](docs/images/landing.webp)

## What it looks like

![The match centre on a computer: the scoreboard on the left, win chance and the ball-by-ball list in the middle, and the fan room with emoji floating up on the right](docs/images/match.webp)

These pictures are from a local copy with test fans.

Pick your side and see how the room is split. Tap an emoji and it floats up on every fan's screen. A wicket turns the board cherry and a six turns it green, until the next ball.

<p align="center">
  <img alt="The match on a phone: the scoreboard, and a bar at the bottom with Home, Chat, Scorecard and Analysis" src="docs/images/phone.webp" width="24%">
  <img alt="Graphs on a phone: run rate against the rate needed, runs in each over, and both innings compared" src="docs/images/graphs.webp" width="24%">
  <img alt="The scorecard on a phone: one innings, with every batter, how they got out, and the total" src="docs/images/scorecard.webp" width="24%">
  <img alt="The fan room on a phone: messages tagged with each fan's team, with wickets and sixes among them" src="docs/images/room.webp" width="24%">
</p>

## What it does

- **Keeps up.** Every ball reaches every fan over a WebSocket. Drop out and come back, and you get what you missed, in order, before anything new.
- **Lets you play along.** Call the runs in the next over: 10 points for the right box, 3 for the one beside it. It locks at the first ball.
- **Fan rooms, not one giant chat.** Up to 1,000 fans share a room, with its own talk and cheers. Send friends a link to sit together, start an empty room, or see which room is loudest today.
- **Feels like a full ground.** Pick a side, see how many fans are watching and who they support, cheer with emoji, and send a message in one tap. Every count is real people connected right now.
- **Shows the match, not just the score.** Win chance after every ball, run rate against the rate needed, runs and wickets in each over, both innings compared, where the runs came from, and each phase of the innings.
- **Knows the history.** Last five results between the teams, each player's last five scores, and how the batter has done against the bowler. It all comes from matches already played here.
- **Celebrates.** A four or six bursts across the screen for under two seconds. Sound and buzz are there if you want them, and a wicket, a milestone or the worm can be shared as a picture.
- **Talks cricket.** An AI writes the commentary, but only from what happened. A line with a name or number that is not in the ball's data is thrown away and a plain one stands in.
- **Answers questions**, typed or spoken, in English, Hindi or Hinglish. If the match data cannot answer, it says so.
- **Keeps chat friendly.** Abuse is blocked in English, Hindi and Hinglish, and nobody can flood the room.
- **Goes with you.** Wicket alerts on your phone, and a scorecard that opens with no network.

## Run it

Needs Node 24+, pnpm, and local Postgres and Redis binaries. The script keeps its own data in `.local/` and leaves any other Postgres or Redis on your machine alone.

```bash
pnpm install && pnpm build
bash scripts/services.sh
REDIS_URL=redis://127.0.0.1:6399 pnpm start
```

Open http://localhost:3000. Settings are listed in [.env.example](.env.example); everything works without an LLM key, using templates and rules.

## Test logins

| Role | Login |
|---|---|
| Fan | `fan@gullycast.demo` / `cover-drive`, or sign up with any email address. It is not checked |
| Admin | `demo-admin@gullycast.demo` / `third-umpire`. It can bowl up to 60 extra balls a minute with `POST /api/matches/demo/simulate`. Only on the live site, or where `DEMO_ADMIN=on` |

The shared fan login has shared limits: one prediction an over and 5 messages per 10 seconds. To test those, sign up.

## Feature status

| Feature | Status |
|---|---|
| M1 Accounts and roles | Done |
| M2 Live feed and scorecard | Done |
| M3 Fan-out and reconnect replay | Done |
| M4 Predictions and leaderboard | Done |
| M5 Chat, rate limit, moderation | Done |
| M6 AI commentary and Ask the match | Done |
| M7 Phone layout, loading, empty and error states, accessibility | Done |
| G1 Two instances over Redis | Done. The live site runs two copies of the server |
| G2 Innings summary | Done |
| Extra: win chance and graphs | Done |
| Extra: each player's previous matches, past results, the next match, batter against bowler, phases, stands, fielding | Done |
| Extra: feed filters, boundary bursts, sound, pictures to share | Done |
| Extra: team support, viewer count, emoji cheers | Done |
| Extra: fan rooms with invite links | Done |
| Bonus: wicket alerts | Works in Chrome on a Mac and on Android. Not yet tried on an iPhone |
| Bonus: offline scorecard | Works in Chrome on Android. Not yet tried on an iPhone |
| Bonus: voice questions | Works in Chrome on a Mac and on Android. Not yet tried on an iPhone |

## How it fits together

[ARCHITECTURE.md](ARCHITECTURE.md) has the diagram, data model and trade-offs. [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) explains reconnecting, keeping the AI honest, and what breaks first at 100,000 fans. The original brief is in [docs/BRIEF.md](docs/BRIEF.md).

| Where | What |
|---|---|
| `src/shared` | Types and the scoring engine |
| `src/server/simulator.ts` | The match, leader election, bowling one ball |
| `src/server/hub.ts` | WebSocket fan-out, replay, gap repair, viewer counts, cheers |
| `src/shared/chance.ts` | Win chance |
| `src/shared/stats.ts` | Stands, phases, milestones, fielding, form and match-ups, all worked out from the balls |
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
| `GET /api/matches/:id/history` | Past results, player form and batter against bowler, from the matches still stored |
| `GET /api/matches/:id/balls?since=` | Every ball after `since` |
| `WS /ws?matchId=&since=&side=&room=` | Missed balls first, then live. Without `since`, live only. `side` is `a` or `b`, the team you support. `room` asks for a fan room, and 0 means none. Fans can send `side a`, `cheer 0` to `cheer 4`, or `room 3` to move |
| `POST /api/matches/:id/predictions` | `{ innings, over, bucket }`. Overs count from 1. Only the next over is open; `GET /api/matches` shows it as `openOver` |
| `GET /api/matches/:id/leaderboard` | |
| `POST /api/matches/:id/chat` | `{ text, side, room }`. Only `text` is needed; without `room` it goes to room 1. 5 messages per 10 s |
| `POST /api/matches/:id/ask` | `{ answer, answered, query, asOfSeq }` |
| `POST /api/speak` | Reads out an answer this server wrote |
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

One AWS server runs everything with Docker Compose, two copies of the app included: [docs/DEPLOY.md](docs/DEPLOY.md).

## AI usage log

| Where | Tool | What for |
|---|---|---|
| Building it | Claude Code (Claude Opus) | Wrote the code, tests and docs from the brief and my direction. The starting prompt is [MASTER_PROMPT.md](MASTER_PROMPT.md) |
| Research | AI-assisted research report | Market and technical background in [docs/RESEARCH.md](docs/RESEARCH.md), with its sources in `docs/research` |
| In the product | Groq (`gpt-oss-120b`, `qwen3.8-27b`) | Understanding questions, chat moderation, innings summaries |
| In the product | Gemini (`gemini-3.5-flash-lite`) | Ball commentary, and backup for the above |
| In the product | Gemini speech (`gemini-3.8-flash-tts` and its lite version) | Reading answers aloud |

Mistakes the AI made that testing caught:

- Real models kept inventing shots and field positions ("over mid-wicket"). Such lines are now dropped.
- "How many sixes?" was refused until the query list was reworded.
- One provider was dropped after most of its commentary failed the fact check.

## Known limits

See [docs/DECISIONS.md](docs/DECISIONS.md).
