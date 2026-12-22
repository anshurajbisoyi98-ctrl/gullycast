# Architecture

## The path of one ball

```mermaid
flowchart LR
  subgraph Instances["Identical instances"]
    A["Instance A: API, hub, simulator (leader)"]
    B["Instance B: API, hub, simulator (standby)"]
  end
  Fan1[Fans] <-->|WebSocket, HTTP| A
  Fan2[Fans] <-->|WebSocket, HTTP| B
  A <-->|"ball, chat, leaderboard"| R[(Redis pub/sub, rate limits)]
  B <--> R
  A --> P[(Postgres: balls, users, predictions, chat)]
  B --> P
  A -.->|"never in the ball's way"| L[Groq, Gemini]
```

1. One instance leads the simulator. If it dies, another takes over.
2. It works out the next ball and saves it in one transaction. That transaction locks the match row, gives the ball the next `seq`, and moves the over that is open for predictions.
3. Only a saved ball is published, through Redis, to every instance. Each hub sends it to its own fans.
4. Everything slow comes after: scoring predictions, wicket alerts, fresh AI lines, summaries. None of it can delay a ball.

One scoring engine, [`src/shared/scoring.ts`](src/shared/scoring.ts), turns balls into a scorecard on the server and in the browser, so they cannot disagree.

## Replay

A fan reconnects with the last `seq` they saw. The hub sends the missed balls from memory, or from Postgres if they were away longer, and holds live balls back until the fan has caught up. The last replayed ball and the switch to live happen in one turn of the event loop, so nothing can slip in between. More in [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md).

## The crowd

Each instance counts its own connected fans and their sides, and writes the count to Redis every second. Every instance adds those up, so all fans see the same totals. An instance that goes quiet for ten seconds is dropped from the sum. Emoji taps are collected and sent out as one message every 0.4 seconds, so a thousand fans cheering a six does not mean a thousand messages to everyone. Neither is stored in Postgres: if Redis restarts, the counts are right again a second later and only today's emoji totals are lost.

## Fan rooms

The score is for everyone; talk is not. Fans sit in rooms of up to 1,000 (`ROOM_SIZE`), and chat and cheers are sent only to the room they came from.

- **Seating.** Newcomers go to the first room that is under nine tenths full. The last tenth is kept for friends who arrive by an invite link. Finding a room and taking the seat is one Redis script, so two instances can never give away the same last seat.
- **Counting.** Each instance keeps its own seat tally in Redis, refreshed every second. If the instance dies, its tally expires after ten seconds and those seats are free again.
- **Sending.** An event that carries a room number goes only to that room's sockets on each instance. Every instance still hears every message from Redis; past a few dozen instances, one Redis channel per room would fix that.
- **Without Redis**, each instance seats its own fans, so a room could hold more than its limit.

## Win chance

[`src/shared/chance.ts`](src/shared/chance.ts) works backwards from the end of the innings through every combination of balls left, wickets left and runs, using the same odds the demo bowls with. So it is exact for the demo match. Those odds are set to play like a T20: the top order loses a wicket about every 23 balls, the tail scores slower and gets out faster once five are down, and everyone swings harder in the last five overs. From every position the batters can also go after the bowling, for more runs and more wickets, and they do whenever that gives them the better chance. So a side that is well behind with wickets in hand attacks, and a hard chase is never written off just because steady batting could not win it: 39/0 after 7.5 overs chasing 186 is about 8%, not 2%. The demo match bats the same way, so the chance stays true. That gives about 167 runs and 7 wickets an innings, with chases won about half the time. A real match would need odds measured from real matches. A test plays out matches and checks that a 70% chance wins about 70% of the time.

## Numbers from the balls

[`src/shared/stats.ts`](src/shared/stats.ts) works out stands, phases, dot balls, milestones and fielding from the list of balls the page already holds. Nothing extra is sent or stored, so a fan who joins late sees the same numbers as one who was there.

Form and past meetings come from `GET /api/matches/:id/history`, which reads the earlier matches still in `balls`. Each server works it out once per match and keeps the answer, because past matches do not change. A match that has lost its first balls to the daily clean-up is left out.

## Data model

```mermaid
erDiagram
  matches ||--o{ balls : has
  matches ||--o{ overs : has
  matches ||--o{ summaries : has
  matches ||--o{ predictions : has
  matches ||--o{ chat : has
  matches ||--o{ push_subscriptions : has
  users ||--o{ predictions : makes
  users ||--o{ chat : writes
  users ||--o{ push_subscriptions : turns_on
```

| Table | Key | What it guarantees |
|---|---|---|
| `matches` | `id` | Holds the last `seq` and the one over open for predictions. Its row lock puts balls and predictions in a single order |
| `balls` | `match_id, seq` | No two balls share a `seq`. The full event is stored as it was sent |
| `overs` | `match_id, cycle, innings, over` | Final runs of a finished over, which predictions are scored against |
| `predictions` | unique on `match_id, cycle, innings, over, user_id` | One prediction per fan per over, even if two arrive together |
| `chat` | `id` | Messages, with a `removed` mark for late moderation |
| `users` | unique `email` | `role` is `fan` or `admin`, read from here on every request |
| `summaries`, `push_subscriptions`, `enquiries`, `settings` | | Innings summaries, wicket alerts, league enquiries, generated keys |

`cycle` counts how many times the demo match has started again. `seq` never resets.

## The AI boundary

The model never supplies a number a fan sees without a check.

- **Ask:** the model only picks one of 22 fixed queries, or "unsupported". Our code runs it on the stored balls and writes the answer.
- **Commentary and summaries:** the model sees only stored facts. A line with a name, number or event that is not in them is dropped, and a template stands.
- **Moderation:** a word list first, then the model.
- Every call has a time limit, a second provider and an answer that needs no model.

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| Save before publishing | A ball that fans saw is never lost | A slow database slows the match |
| Row lock per match | Simple, provable order | Predictions for one match queue behind each other |
| Redis pub/sub, not a stream | Fast and simple | It can drop a message, so hubs spot gaps and refill from Postgres |
| Fixed queries for Ask | It cannot invent a number | It cannot answer a question we did not plan for |
| AI lines written ahead | A line on every ball, with no wait | Lines for ordinary balls repeat over a match |
| One process for API, hub and simulator | One thing to deploy | They cannot be scaled separately yet |
| Bearer token in local storage | Matches the contract, works across addresses | Script injection would expose it, so the page allows only its own scripts |

What breaks first at 100,000 fans is in [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md). Other decisions and known limits are in [docs/DECISIONS.md](docs/DECISIONS.md).
