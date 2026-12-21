# Krikbuzz Live: Discovery Report

Research-only discovery report on a real-time cricket match centre for Indian mobile fans. Prepared 21 December 2026. Inline tags like [S12] map to the Source Appendix (section 18). Evidence rows E1 to E73 are in `evidence-log.csv`.

Labels used: **Source says** (what a source states), **Pattern** (inferred across sources), **Opinion** (my judgment). Confidence is High, Med or Low.

Not legal advice: every legal note in this report is a research note.

---

## 1. Executive Summary

- **The audience is real and huge.** JioHotstar peaked at 65.2M concurrent viewers for the India v England T20 World Cup semi-final on 5 March 2026 [S12]. Cricbuzz reports 53M unique visitors and 25M daily users during IPL 2025 [S17]. Confidence: High.
- **Live scores are already well served.** Cricbuzz and CREX each have 10Cr+ installs and 4.5-star ratings [S61][S62]. The top fan complaint is ads, not score delay [S61][S63][S64][S65]. Confidence: Med-High.
- **Score delay is a secondary pain.** It shows up as slow commentary refresh in big IPL games and commentary out of sync with the score [S60][S63][S61], not as a general "apps are slow" complaint. Confidence: Med.
- **Nobody combines all four pieces** (live score, per-over predictions, rate-limited moderated chat, grounded "Ask the match") in one score-first app. The nearest are CREX (scores plus social discussions) [S62], Dream11's watch-along app (chat, polls, ball-by-ball, AI trivia) [S9], and Google AI Mode for IPL questions [S58]. Dream11 relaunches as an AI platform in mid-January 2027 [S8]. Confidence: Med.
- **Fan-out to 100k sockets is a solved problem.** Redis-backed Socket.IO, Centrifugo and managed services all do it [S21][S23][S35]. The hard parts are elsewhere. Confidence: High.
- **The hardest technical parts are:** (1) correct reconnect catch-up without hitting the database during a wicket-time reconnect storm [S20][S23][S34]; (2) a scoring engine that gets wides, no-balls, free hits and super overs right [S41][S43][S44]; (3) chat broadcast cost, which grows with messages times fans, not with fans alone (Pattern, from [S25][S26]). Confidence: Med-High.
- **"Under 1 second" is only true from your server onward.** Affordable data feeds update minute by minute or every 2 to 4 seconds, and cheap ones run minutes behind [S37][S38][S39]. Confidence: High.
- **Predictions are legal only if prize-free or with no redeemable value.** Real-money games are banned with criminal penalties since 1 May 2026; redeemable rewards weigh toward money-game status [S1][S2][S4]. Confidence: Med (law is new and under Supreme Court challenge [S6]).
- **Grounded AI is feasible and cheap if data is structured.** Structured JSON input cut LLM sports-summary errors by about two thirds [S53]. Commentary costs cents per match at Flash-Lite prices (Pattern, computed from [S56]). Confidence: Med.
- **Biggest opportunity:** a trustworthy, low-data, Hinglish-aware "second screen" where answers are provably grounded in ball data. As a consumer business it faces strong incumbents; as a hackathon or portfolio build it is a strong, well-scoped project. Confidence: Med.

## 2. Problem Definition

Krikbuzz Live is a mobile match centre where very large numbers of Indian fans watch the same match state at the same moment. It needs a live scoreboard that updates for every fan within a second of the server receiving a ball. Every ball carries an increasing sequence number, so a fan who drops off can ask for "everything after N" and catch up in order. On top sit per-over predictions with a leaderboard, rate-limited fan chat with AI moderation, one line of AI commentary per ball, and a Q&A box that answers only from stored match data.

Sub-problems researched:
1. Realtime fan-out at scale and what breaks first at 100k connections.
2. Reliable delivery and catch-up: sequence numbers, replay, ordering, dedupe, transport choice on flaky networks.
3. Cricket data and rules: delivery model, extras, overs, super overs, data providers.
4. Prediction mechanics and Indian law on prediction and gaming.
5. Live chat: rate limiting, abuse, Hinglish moderation.
6. Grounded AI: commentary and Q&A without invented numbers.
7. Fan product experience: complaints, low-end phones, network, PWA, push, accessibility.
8. Testing and operations: load, reconnect and chaos testing, observability, degradation.

## 3. Who Uses This and What Frustrates Them

### Personas (Opinion, built from the evidence)

| Persona | What they want | Evidence |
|---|---|---|
| Casual fan | Glance at the score between tasks; wicket alerts | Score apps used because streams cost data, carry ads and lag [S67] |
| Die-hard fan | Ball-by-ball speed, commentary, debate with others | CREX Social and Discussions exist and get praised [S62]; slow IPL refresh complaint [S60] |
| Former fantasy player | Something to "play" during the match without money | Dream11 moved to free-to-play and watch-alongs after the ban [S7][S9] |
| Low-end phone / low-data user | Light app, works on patchy 4G | Airtel users spend only 28% of time on 5G despite 66.6% availability [S18]; cheap phones are disappearing from new sales, so older handsets stay in use (Pattern from [S19]) |
| Accessibility user | Screen-reader friendly score and audio | 2020 petition said Hotstar was unusable with screen readers [S74] (old; current state not verified) |

### Pain themes

**P1. Too many ads, even for paying users.** Four independent sources. Severity: High. Recent Play Store reviews (Nov and Dec 2026) say ads have ruined the Cricbuzz experience, one even after paying [S61]. CREX iOS reviews call ads too frequent [S63]. Trustpilot's most common Cricbuzz complaint is ads (small sample of 20) [S64]. ESPNcricinfo reviewers report pop-ups during live scorecards [S65]. Workaround: pay for ad-free tiers, switch apps, or use Google's score card [S61].

**P2. Slow or out-of-sync updates during big matches.** Four sources, mostly anecdotal. Severity: Med. Cricbuzz iOS review says IPL commentary refresh is very slow [S60]. CREX review says commentary sometimes does not match the displayed score [S63], and another reports slow loading (Nov 2026) [S62]. A Cricbuzz review reports repeated commentary and wrong details (Jun 2026) [S61]. Counter-evidence: older Quora answers say the big apps are at most a ball behind [S67], and some reviewers praise Cricbuzz speed [S64]. Workaround: switch apps, refresh, or follow TV.

**P3. Streaming apps crash at peak moments.** Two sources. Severity: High when it happens. JioHotstar froze and crashed as Kohli walked out on 24 April 2025, with #HotstarDown trending [S16]. A broadcaster's scorecard vanished for over an over in IPL 2025 [S46]. Workaround: score apps as backup [S67].

**P4. Clutter and feature creep.** Two sources. Severity: Med. A CREX reviewer moved from Cricbuzz because updates added too many options [S62]; ESPNcricinfo feels heavier on older devices per a vendor blog [S66] (low weight).

**P5. Notifications that are noisy or promotional.** Two sources. Severity: Low-Med. ESPNcricinfo users get alerts for games they did not choose [S65]; a vendor blog says Cricbuzz mixes promo alerts with match alerts [S66] (low weight).

**P6. Accessibility gaps.** One old source. Severity: High for the group, unknown today [S74].

**P7. Data cost and bandwidth.** One community source, old. Severity: Med for low-data users. Fans pick score apps over streams to save data [S67].

## 4. Pain Theme Table

| Theme | Evidence count | Severity | Sources | Existing fix |
|---|---|---|---|---|
| P1 Ads, even after paying | 4 independent | High | S61, S63, S64, S65 | Paid ad-free tiers (Cricbuzz Plus, CREX Premium) [S60][S62] |
| P2 Slow / out-of-sync updates in big games | 4, anecdotal | Med | S60, S61, S62, S63 | None specific; users switch apps |
| P3 Peak-time crashes (streaming) | 2 | High when hit | S16, S46 | Score apps as backup |
| P4 Clutter, feature creep | 2 (1 low weight) | Med | S62, S66 | Simpler apps (CREX) |
| P5 Noisy notifications | 2 (1 low weight) | Low-Med | S65, S66 | Per-team alert settings (partial) |
| P6 Accessibility | 1 (2020) | High for group | S74 | Unknown |
| P7 Data cost | 1 (old) | Med | S67 | Text score apps |

Pattern: ads and reliability dominate. "AI features" and "predictions" are not things fans complain are missing; they are opportunities, not proven pains. Confidence: Med.

## 5. Industry & News Context

- **Audience and concurrency.** 65.2M concurrent on JioHotstar, 5 March 2026 [S12]. Hotstar engineered for 50 to 60M concurrent streams in 2023 [S13]. JioCinema's 2023 IPL final peaked at 32M [S14].
- **Score-app scale.** Cricbuzz: 53M unique visitors (Comscore 2025) and 25M DAU in IPL 2025 [S17]. Cricbuzz Play listing shows about 32 lakh reviews and 10Cr+ installs; CREX shows 10Cr+ installs [S61][S62].
- **Networks.** Jio 68.1% 5G availability; Airtel 66.6% availability but 28% time on 5G, because its non-standalone 5G hands users back to 4G [S18]. Pattern: many fans are effectively on 4G during a match. Confidence: Med.
- **Devices.** Sub-USD 100 phones fell from 18% to 8% of shipments in Q1 2026; total shipments fell 11.1% in Q2 2026 [S19]. Pattern: existing low-end phones will be kept longer, so low-memory devices remain common. Confidence: Low-Med (installed base not measured).
- **Outages.** JioHotstar glitch, 24 April 2025 [S16]. Broadcaster scorecard gap, 5 April 2025 [S46].
- **AI in cricket.** FanCode and CAMB.AI launched AI multilingual commentary voices in September 2025 [S57]. Google AI Mode answers IPL questions in Search (March 2026) [S58]. ESPNcricinfo's AskCricinfo answers stats questions in plain English (2021) [S59]. Dream11's watch-along app has AI trivia [S9] and a new AI platform, D11, is due mid-January 2027 [S8].
- **Gaming regulation.** The Promotion and Regulation of Online Gaming Act 2025 passed in August 2025; Rules notified 22 April 2026; both in force 1 May 2026 [S1][S3][S4]. Dream11 shut real-money fantasy in August 2025 [S7]. Probo halted operations around the same time (headline only) [S11]. A constitutional challenge is pending in the Supreme Court [S6].

## 6. Existing Products Landscape

Prices were read from vendor pages in late 2026 unless marked otherwise.

### Consumer apps and platforms

| Tool | Category | What it does | What it does NOT do | Pricing | User-reported strengths / complaints | Source |
|---|---|---|---|---|---|---|
| Cricbuzz | Score app | Live scores, ball-by-ball commentary, win probability, ball map, polls, news | No fan chat or AI Q&A listed | Free with ads; Cricbuzz Plus INR 199 | Strength: speed, commentary. Complaints: ads, slow IPL refresh | S60, S61, S64 |
| CREX | Score app + community | Scores, commentary, CREX Social and Discussions, polls, quizzes, FanCode streams, Hindi/Bengali | No predictions game or AI Q&A listed | Free with ads; premium ad-free | Strength: simple UI, animations. Complaints: ads, occasional sync issues | S62, S63 |
| ESPNcricinfo | Score app + stats | Scores, deep stats; AskCricinfo NL stats search | Not live-chat oriented | Free with ads | Complaints: ads, pop-ups, crashes, notifications | S59, S65 |
| JioHotstar | Streaming | Live video; free contests like Jeeto Dhan Dhana Dhan | Not a lightweight score app | Subscription tiers | Peak-time glitches | S10, S12, S16 |
| Dream11 Watch Along | Second-screen app | Creator streams with chat and polls, FanCode ball-by-ball, free fantasy, AI trivia | No grounded match Q&A shown | Free; ads/sponsors | 4.4 from ~147k (iOS); recent reviews not visible | S7, S9 |
| D11 (Dream11) | AI sports platform | Due mid-Jan 2027; features unconfirmed | Unknown | Unknown | Not launched | S8 |
| Google AI Mode for IPL | AI Q&A | Answers questions about IPL action in Search | Not a dedicated match centre | Free | Capabilities vague | S58 |
| FanCode + CAMB.AI | AI commentary | AI multilingual live commentary voices | Source of commentary text not stated | Bundled | No user data | S57 |

### Data, infrastructure, moderation and AI services

| Tool | Category | What it does | What it does NOT do | Pricing (public?) | Notes | Source |
|---|---|---|---|---|---|---|
| Sportmonks | Cricket data API | Live scores and ball-by-ball on all plans | No latency figure; "minute by minute" | EUR 29 / 75 / 129+ per month; 2,000 calls/hr/endpoint | 14-day trial | S37 |
| CricketData.org | Cricket data API | Cheap scores API | Data "a few minutes behind" | Free 100 hits/day; USD 5.99 to 64.99 | Fine for demos, not live | S38 |
| Goalserve | Sports data API | Scores update every 2 to 4 s | Tier prices not on page | Not shown; 30-day trial | | S39 |
| Sportradar | Premium data | Ball-by-ball, pitch coordinates, simulations | Latency not quantified | Not public | Enterprise | S40 |
| Cricsheet | Open data | Historical ball-by-ball JSON | Not live | Free (license not stated on format page) | Good for simulator and tests | S41 |
| Socket.IO + Redis / Redis Streams adapter | OSS realtime | Multi-server broadcast; Streams adapter supports recovery | Pub/sub adapter cannot recover missed events | Free (self-host) | | S21, S22 |
| Centrifugo | OSS realtime server | Channels with history, offset/epoch recovery | Partial replay not offered (all or nothing) | Free OSS | Closest match to "replay by seq" | S23 |
| Ably | Managed realtime | Pub/sub, history, presence, chat | | MAU pricing: free to 500; Pro USD 29, Business USD 349 at 1K MAU; USD 0.05 per extra MAU | | S35 |
| Pusher Channels | Managed realtime | Pub/sub | No built-in replay | USD 49 (500 conns) to USD 1,199 (30k conns); enterprise custom | | S24, S36 |
| AWS API Gateway WebSockets | Managed sockets | Serverless WS | No broadcast; 500 new conns/s default | Usage-based | | S32 |
| Cloudflare Durable Objects | Edge sockets | Hibernating sockets | "Thousands" of clients per object | Usage-based | | S33 |
| OpenAI omni-moderation | Moderation API | Free multilingual moderation | Hindi not named in launch evals | Free | | S49 |
| Perspective API | Moderation API | Toxicity scores | Shuts down 31 Dec 2026 | n/a | Do not build on it | S50 |
| Gemini Flash-Lite / Flash | LLM | Commentary, Q&A | | USD 0.25/1.50 and 1.50/9.00 per 1M tokens | Free tier exists | S56 |

**Does anyone combine live scores + predictions + chat + grounded AI Q&A?** Not that I found. CREX has scores plus community; Dream11's app has chat, polls and ball-by-ball but no grounded Q&A; Google AI Mode has Q&A without the match centre [S9][S58][S62]. Confidence: Med (Play Store search and a few listings only; feature sets change fast, and D11 launches in January 2027 [S8]).

## 7. Technical State of the Art, by Sub-problem

### 7.1 Fan-out
- **Source says:** Run stateless gateway nodes that only hold sockets; publish each score update once to a bus channel per match; each gateway fans out to its own clients [S27][S28]. Socket.IO needs a distributed adapter for this [S21].
- **Source says:** Large-scale systems batch sends per node to avoid per-recipient cost (Discord's Manifold) [S26], and shard the broadcast work (Phoenix: >5 s at 1.3M subscribers down to about 1 s at 2M) [S25].
- **Source says:** Send small deltas, not full scorecards. One practitioner reports 4 KB snapshots vs 200-byte deltas cut gateway bandwidth about 20x at 120k connections [S27] (unverified, promotional).
- **Pattern:** For a single match, the bus fan-out is to N gateways, not to 100k fans. The per-fan cost sits inside each gateway. Confidence: High.

### 7.2 Catch-up and ordering

| Option | Delivery | Replay | Notes | Source |
|---|---|---|---|---|
| Redis pub/sub | At-most-once | None; disconnected subscribers lose messages | Fine for live push, not for catch-up | S29 |
| Redis Streams | Persisted | Read after an ID | Pair with seq numbers | S29, S22 |
| Kafka | Persisted, ordered per partition | Yes | Heavier ops; one practitioner uses it for trading events [S28] | S28 |
| Socket.IO recovery | Offsets per event | Yes, with in-memory, Redis Streams or MongoDB adapters | "Will not always be successful" | S22 |
| Centrifugo history | Offset + epoch | Yes, in order, no duplicates; else recovered:false | Default cap 300 publications | S23 |
| Pusher / roll-your-own | None built in | App fetches after last ID | Client dedupes and reorders | S24 |

- **Source says:** Clients should send their last sequence number on reconnect; servers keep a bounded replay buffer, detect gaps that are too large, and fall back to a full state reload; at-least-once plus idempotency keys is the practical target [S20][S23].
- **Pattern:** "Exactly-once" is achieved on the client: at-least-once delivery plus "ignore seq <= last seen". Confidence: High.

### 7.3 Transport: WebSocket vs SSE vs polling vs push
- **Source says:** API Gateway closes idle sockets after 10 minutes and caps connections at 2 hours [S32]; so long-lived mobile sockets need heartbeats and planned reconnects.
- **Source says:** Web Push on iPhone works only for Home Screen web apps after a user tap [S68]; FCM allows 600k messages/minute per project by default, and big planned events need a quota request 15 days ahead [S69].
- **Pattern (not directly sourced):** For a one-way score feed, SSE with resume by last event ID is simpler than WebSockets; chat and predictions need upstream messages, which favours WebSockets. Fallback: short polling of a CDN-cached scorecard. Hotstar treated scorecards as cacheable APIs and served them from a separate CDN domain [S13]; using that as a polling fallback is my inference. Confidence: Med.

### 7.4 Scaling the bus
- Redis 7 sharded pub/sub spreads channels across shards [S29]. A single match channel still lands on one shard (Pattern; fine at 100k because subscribers are gateways). Confidence: Med.
- Avoid Postgres LISTEN/NOTIFY as a high-write fan-out bus: it serialised commits under load in March 2025 (since fixed in core, per the author's update) [S31].

### 7.5 Grounded generation (see section 9)
Structured JSON input gives far fewer factual errors than raw text [S53]. Tool calling with fixed, typed queries is safer than open text-to-SQL, because text-to-SQL can produce runnable SQL for questions the data cannot answer [S55]. Pattern; Confidence: Med.

### 7.6 Moderation
- Free general-purpose moderation (OpenAI) improved multilingual coverage but names no Hindi results [S49]. Perspective ends 31 December 2026 [S50].
- On Hinglish hate speech, a small LoRA-tuned Llama 3.1 8B beat Perspective and zero-shot GPT-4o-mini [S52]. English toxicity tools over-flag benign Hinglish slang and miss most Romanized slurs [S51].
- **Pattern:** A layered approach (cheap rules + Indic classifier for every message, LLM only for borderline cases, humans for appeals) matches what the research recommends [S51]. Confidence: Med.

## 8. "What Breaks First at 100,000 Fans"

Ranked by likelihood of hurting a 100k-fan match. Items marked Inference are my reasoning from the cited sources.

1. **Chat broadcast volume (Inference).** If 10% of fans chat at the 5-per-10s limit, that is up to 5,000 messages/second; broadcast to all 100k fans it becomes up to 500M deliveries/second. Fan-out per message is what hurt Discord's large guilds [S26]. Mitigation: shard chat into rooms of a few hundred to a few thousand, sample or "top messages" for the global view, batch every 50 to 100 ms [S33]. Confidence: High that a single global room fails.
2. **Reconnect storm at a wicket or app restart.** Clients that retry on the same schedule hit servers in waves [S20]; Slack's cold-cache first-connect surge cascaded into a full outage [S34]; a practitioner saw restarts trigger reconnects within about 2 s [S27]. AWS API Gateway's default 500 new connections/second would take about 200 seconds to readmit 100k fans (Inference from [S32]). Mitigation: jittered backoff, replay from a cache not the DB [S23], server-signalled back-off ("panic mode") [S15], pre-warm capacity [S15].
3. **Single-process socket limits.** One practitioner's single Node/Socket.IO process dropped heartbeats around 15k sockets and lagged over 3 s at 40k [S27] (unverified). Phoenix needed raised file-descriptor limits and sharded PubSub to pass 1M [S25]. Mitigation: many gateways, raise ulimits, watch event-loop lag.
4. **Prediction lock burst (Inference).** Most predictions arrive in the seconds before an over locks, so 100k writes may land in a short window. Mitigation: accept into Redis with idempotent keys (fan, match, over), flush to DB asynchronously, enforce lock on the server clock.
5. **LLM rate limits and cost for Q&A (Inference).** Commentary is one call per ball for everyone, so cheap: about 260 deliveries in a T20 match at roughly 300 input and 40 output tokens each is about USD 0.035 per match at Flash-Lite list prices [S56]. Q&A is per fan: 10,000 questions at about 2,000 input and 150 output tokens costs roughly USD 7 per match at Flash-Lite list prices [S56]; rate limits, not cost, are the risk. Mitigation: per-user Q&A limits, cache common questions, answer stat lookups without an LLM.
6. **Push burst at a wicket.** 100k pushes fit FCM's default 600k/minute [S69]; millions would need a planned quota increase. Android devices accept at most 240 messages/minute [S69].
7. **Database write rate and LISTEN/NOTIFY (Inference + S31).** Ball writes are tiny; chat persistence and predictions are not. Do not use NOTIFY as the fan-out path under heavy writes [S31].
8. **Upstream data feed (Inference).** The feed itself can lag or stall; affordable feeds update every 2 to 4 s or per minute [S37][S39]. Mitigation: show "last updated" honestly and degrade to "awaiting feed".

## 9. Hallucination and Grounding Risks

**Documented failure modes**
- LLM summaries of play-by-play logs averaged 6 to 7 factual errors per summary from raw text; numeric errors (wrong scores and totals) were the most common for one model [S53].
- Gannett paused its AI high-school sports recaps in 2023 after public ridicule and corrected all posts [S54].
- Text-to-SQL systems can return runnable SQL for unanswerable questions, giving confident wrong answers [S55].

**Guardrails that work (with evidence)**
- Feed structured JSON (one object per ball with explicit fields) rather than prose: errors fell by about 65 to 69% [S53].
- Refuse before generating when the schema cannot answer; a lightweight answerability check reached about 88.5% F1 with 2 ms overhead in research [S55].
- **Pattern (Opinion):** For "Ask the match", prefer a fixed set of typed tools (runs_in_over, batter_stats, partnership, required_rate) over free SQL; after generation, check every number in the answer appears in the tool results, and refuse otherwise. Commentary should be generated off the hot path and attached by sequence number, so a slow LLM never delays the score.

## 10. Cricket Rules Pitfalls

**Source-backed rules**
- Wides and no-balls are extras and the next ball repeats the legal-ball count; Cricsheet records extras by type and keeps `actual_delivery` unchanged after an illegal ball [S41].
- A free hit follows any no ball; if the free-hit ball is a wide or no ball, the free hit carries to the next ball; on a free hit the striker can only be out run out, obstructing the field or hitting the ball twice [S43].
- Super over: one over per side, two wickets end it [S42]; ties now go to further super overs, as in a 2026 T20 World Cup match that needed two (headline only) [S78].
- From 1 October 2026 the MCC Laws make a bouncer over head height a Wide, not a No ball; overthrow definitions and run abandonment also changed [S44]. Competitions may apply their own playing conditions.
- Real errors happen at the source: a 5-ball over and misallocated overthrow runs in a 2022 World Cup match [S45]; a broadcast scorecard gap in IPL 2025 [S46].

**Test cases implied** (checklist)
1. Wide with no runs: +1 extra, over count unchanged, bowler charged.
2. Wide that goes for 4 byes-like runs: +5 wides, no batter runs.
3. No ball hit for six: +1 no ball + 6 to batter; next ball is a free hit.
4. Free-hit ball is a wide: free hit carries to the next ball.
5. Run out on a free hit: wicket counts; bowled on a free hit: no wicket.
6. Byes and leg byes: count as legal balls, runs to extras not batter, not charged to bowler.
7. Penalty runs added to innings total without a delivery.
8. Overs notation: 4.6 is never valid; after 4.5 a legal ball makes 5.0.
9. Run rate uses legal balls only: runs / (legal balls / 6).
10. Wicket on the last ball of an over: strike rotation and bowler change.
11. Innings ends on all out or overs complete, mid-over all out shows e.g. 18.3.
12. Super over as separate innings; repeat super overs; super over balls excluded from main-innings stats.
13. A 5-ball or 7-ball over by umpire error: record what was bowled.
14. Correction event: a ball edited after broadcast (new seq, "correction of seq N").
15. Head-height bouncer as Wide from 1 Oct 2026 under MCC Laws, configurable per competition.

## 11. Legal, Privacy and Compliance Notes (research notes, not legal advice)

- **Prediction game.** The Act bans online money games, whether skill or chance, and bars banks from processing them; offering one can bring up to 3 years in prison and/or INR 1 crore fine, and advertising one up to 2 years and/or INR 50 lakh [S2]. The Rules' determination test looks at fees or stakes, expected winnings, revenue model, and whether rewards can be redeemed outside the game [S1][S4]. Purchased tokens, coupons or goods can push a game toward money-game status [S4][S5]. Free games with no real-world-value rewards look like "online social games", which need registration only if the government notifies their category [S4][S5]. The constitutional challenge is pending before the Supreme Court; no stay is shown [S6]. **Safe pattern (Opinion):** free entry, points only, no prizes redeemable for money or goods, no paid boosts.
- **Score data rights.** The Delhi High Court (Division Bench, 2013) held that broadcasters cannot claim exclusive rights over cricket scores and match facts [S47][S48]. A data provider's own terms still bind you, and copying another app's commentary text is a separate issue (Opinion).
- **Name.** "Krikbuzz" sounds almost identical to "Cricbuzz". Opinion: rename before any public launch to avoid a passing-off or trademark dispute. Not verified with a lawyer.
- **Personal data.** DPDP Rules notified 14 November 2025 with an 18-month phased rollout; verifiable parental consent for children's data; penalties up to INR 250 crore [S72]. Chat and leaderboards collect personal data; cricket apps have many teenage users (Opinion).
- **User content.** The February 2026 IT Rules amendment cut takedown on lawful orders to 3 hours and grievance handling to 7 days; AI-labelling duties cover synthetic audio-visual content, and may not cover AI text [S73].
- **LLM data handling (Opinion).** Send only ball data to the commentary model; strip user identifiers from Q&A and chat before moderation calls; check each provider's data retention terms.

## 12. Similar Benchmarks, Challenges and Open-Source Projects

- **Challenges:** ICC Next In 2.0 (2023) had a Fan Experience track requiring GenAI or similar tech, USD 20k pool [S75]. HackerEarth Cricket Code Champions Hack (November 2023) [S76]. No public challenge matching this exact spec (seq replay, per-over predictions, 5/10s chat limit, grounded Q&A) was found; it may come from a private brief (Unverified).
- **Open data:** Cricsheet ball-by-ball JSON, ideal for the ball simulator and scoring tests [S41].
- **Open-source infra:** Centrifugo (history and recovery) [S23]; Socket.IO with Redis Streams adapter [S22].
- **Load-testing tools:** Socket.IO's own guide (Artillery v3 engine or custom clients) [S70]; k6 WebSockets [S71].
- **GitHub cricket apps:** searches showed many small live-score repos; none stood out as a maintained, well-starred scoring engine (search listings only, not audited).

## 13. Gap Analysis

**Unmet needs with evidence**
| Need | Evidence | Who covers it today |
|---|---|---|
| Ad-light score experience | P1 across 4 sources | Paid tiers only |
| Trustworthy, correct updates in peak games | P2, P3 | Partially |
| Grounded in-match Q&A that refuses rather than guesses | Gannett and research failures [S53][S54][S55]; Google AI Mode exists but vague [S58] | Nobody in a score-first app |
| Free, legal "play along" after the fantasy ban | Dream11 pivot [S7][S9] | Dream11, JioHotstar contests [S10] |
| Hinglish-aware chat safety | [S51][S52] | Unknown in CREX/Dream11 |
| Accessibility | [S74] (old) | Unknown |

**Already solved well; do not rebuild**
- Multi-server fan-out and recovery: Centrifugo or Socket.IO + Redis Streams, or Ably/Pusher [S21][S22][S23][S35][S36].
- Push delivery: FCM / Web Push [S68][S69].
- General moderation: free OpenAI moderation as one layer [S49].
- Historical data: Cricsheet [S41].

**Buy vs build trade-offs (Opinion)**
- Build the scoring engine, seq log and grounding layer: they are the product's core and the source of correctness.
- Buy or reuse realtime transport for anything beyond a demo; at 100k MAU, Ably's MAU model is about USD 5k/month at list overage (Inference from [S35]), so self-hosting is cheaper for a free app.
- Buy live data: it is the one input you cannot simulate in production, and its latency sets your real end-to-end speed [S37][S39].

## 14. Opportunity & Positioning Hypotheses (hypotheses)

1. **"The score you can trust": grounded Ask-the-match plus correct scoreboard.** Evidence: grounding failures are documented [S53][S54][S55]; incumbents do not show grounded in-match Q&A [S60][S62]. Confidence: Med. Disproved if Google AI Mode or D11 already answer live match questions accurately and in-app [S8][S58].
2. **Low-data, ad-light second screen for 4G fans.** Evidence: ads are the top complaint [S61][S63][S64]; much time is on 4G [S18]. Confidence: Med. Disproved if fans will not pay or accept fewer ads, which is how incumbents fund themselves.
3. **Prize-free per-over prediction as the post-fantasy habit.** Evidence: Dream11's free-to-play pivot and JioHotstar contests [S7][S10]. Confidence: Low-Med. Disproved if engagement collapses without prizes (Dream11's own metrics after the pivot would show this; not public).
4. **B2B "match centre kit"** (scoring engine + seq replay + grounded Q&A) for smaller leagues, creators and regional apps. Evidence: data APIs sell data, not correct live UX [S37][S40]. Confidence: Low. Disproved if leagues already get this bundled from data providers.
5. **Hinglish-safe chat moderation as a component.** Evidence: [S51][S52]; Perspective shutting down [S50]. Confidence: Low-Med. Disproved if general LLM moderators prove accurate on Romanized Hindi.

## 15. Requirements Implied by the Research

| Requirement | Why | Source / theme |
|---|---|---|
| Every ball event has a monotonically increasing seq; corrections are new events | Replay and correctness | S20, S23, S45 |
| Reconnect with last seq; replay from cache in order; full reload if gap too large | Catch-up without DB storms | S20, S22, S23 |
| Client dedupes by seq (at-least-once) | Exactly-once view | S20, S24 |
| Overs and run rate count legal balls only; free-hit carry-over; super overs as separate innings | Common scoring bugs | S41, S43, S42, S78 |
| Competition-specific rule config (e.g., head-height bouncer = Wide from Oct 2026) | Law changes | S44 |
| Prediction lock by server clock at over start; one per (fan, match, over); scored after the over | Fairness | Inference |
| Predictions prize-free, no redeemable rewards | Legal | S1, S2, S4 |
| Chat limit: exact sliding-window log, 5 per rolling 10 s, atomic | Spec semantics | S30 |
| Chat rooms sharded; global view sampled | Broadcast cost | S26, Inference |
| AI commentary async, attached by seq; never blocks the feed | Latency | S15, S14 |
| Q&A answers only from typed tool results; numbers verified; refuse otherwise | Hallucination | S53, S55 |
| Graceful degradation: drop chat/AI first, keep score; server-signalled back-off | Peak survival | S15, S14 |
| Low-data mode: deltas not snapshots; CDN-cached scorecard fallback | 4G users, ads/data pain | S27, S13, S18 |
| Accessibility: screen-reader labels, live-region score announcements | Group excluded before | S74 |
| Show data freshness ("updated 3 s ago") | Honest latency | S37, S39 |

## 16. Suggested Test and Evaluation Ideas

- **Load test.** Use Socket.IO's client-based approach or k6 WebSockets to open 100k sockets across many load generators (each client machine tops out at tens of thousands of ports, per [S25]); publish one ball and measure server-receive to client-receive at p50/p95/p99 [S70][S71]. Track event-loop lag and per-gateway connections [S27].
- **Reconnect test.** Kill a gateway or drop 30% of clients for 10 to 120 s; assert every client ends with an unbroken seq run and no duplicates; measure reconnect rate with and without jitter [S20][S23].
- **Storm test.** Simulate a wicket: all clients reconnect within 2 s; confirm the DB sees no replay load [S23][S34].
- **Scoreboard correctness.** Replay Cricsheet matches through the engine and compare final totals, overs and extras to the source; add the 15 edge cases in section 10 [S41].
- **Hallucination test.** 200 questions across answerable, partly answerable and unanswerable; score wrong numbers, invented players and refusals; feed JSON vs text to show the difference [S53][S55].
- **Moderation test.** Build a Hinglish set with Romanized slurs, benign slang, quoted abuse and cricket banter; measure false positives and misses per layer [S51][S52].
- **Chaos and degradation.** Turn off the LLM, the moderation API, or the data feed mid-match; the score must keep flowing and the UI must say what is missing [S15].
- **Observability.** Per-ball trace from ingest to client ack; dashboards and alerting on a separate path from the system they watch (Slack's monitoring failed with its network) [S34].

## 17. Open Questions & Access Limitations

**Open questions**
- Actual end-to-end latency of affordable live feeds in India during IPL (vendors publish none in ms) [S37][S40].
- Whether free prediction games with sponsored, non-redeemable prizes are safe after the 1 May 2026 Rules; depends on case-by-case determination and the pending Supreme Court case [S4][S6].
- What D11 ships in January 2027 [S8].
- Current accessibility of Cricbuzz, CREX and JioHotstar (only a 2020 petition found) [S74].
- Engagement of prize-free prediction games (no public metrics found).

**Access limitations**
- **Reddit:** web fetch returned "site blocked", and the user's Chrome refused the site too. No Reddit thread was read. Effect: first-person developer and fan views from r/Cricket, r/developersIndia and r/IPL are missing; pain themes rely more on app-store reviews. Confidence in P2 lowered to Med.
- **Read through the user's Chrome [via user browser]:** Quora search results [S67], Cricbuzz Play listing [S61], CREX Play listing [S62]. Read-only; no usernames recorded; only the top reviews were visible.
- **X/Twitter, LinkedIn, YouTube talks:** not read (login walls or video). Hotstar talks were covered through secondary write-ups [S13][S15].
- **Snippet only:** S11 (Probo), S78 (super over headline), S71 (k6 docs). Treated as low weight.
- **Medium/paywalled posts:** not read.
- **Volume:** about 73 distinct searches and about 60 pages read.
- **Effect on confidence:** technical and legal sections rest on primary docs (High to Med). Fan-pain sections rest on small review samples (Med).

## If I had to decide today

**Build, but as a hackathon or portfolio product, not a consumer business that takes on Cricbuzz.** Pivot the pitch toward "the scoreboard and answers you can trust", with prize-free predictions and Hinglish-safe chat as supporting features. Confidence: Med.

It hinges on three facts:
1. **Live data sets the real speed and cost.** Affordable feeds update per minute or every 2 to 4 seconds [S37][S39]; your sub-second promise is server-to-fan only.
2. **Predictions must stay prize-free and non-redeemable** under the Online Gaming Act and Rules in force since 1 May 2026 [S1][S2][S4].
3. **Incumbents have the audience and are moving into the same space:** Cricbuzz's 53M visitors [S17], CREX's community features [S62], and Dream11's AI platform due in January 2027 [S8].

## 18. Source Appendix

| ID | Title | Publisher/site | Date | Type | Credibility note | URL |
|---|---|---|---|---|---|---|
| S1 | Online Gaming Rules 2026 notified (MeitY press release) | PIB / Government of India | 2026-04-22 | Government primary | Official; release summary, not full rule text | https://pib.gov.in/PressReleasePage.aspx?PRID=2254606 |
| S2 | PIB Backgrounder on the Promotion and Regulation of Online Gaming Act and Rules | PIB / Government of India | 2026-04-30 | Government primary | Official; gives penalties and ban scope | https://pib.gov.in/PressReleasePage.aspx?PRID=2256973 |
| S3 | Govt notifies online gaming rules, effective May 1 | Business Standard | 2026-04-22 | Tier-1 news | Reliable business press | https://www.business-standard.com/industry/news/govt-notifies-online-gaming-rules-effective-may-1-126042201415_1.html |
| S4 | Setting the rules of the game: India's online gaming law comes into force | Nishith Desai Associates | 2026 (after 22 Apr) | Law firm analysis | Expert legal reading; not a court ruling | https://nishithdesai.com/research-and-articles/hotline/gaming-law-wrap/setting-the-rules-of-the-game-indias-online-gaming-law-comes-into-force-15586 |
| S5 | Trilegal update: PROGA 2025 redrawing India's online gaming landscape | Trilegal | 2025-09-09 | Law firm analysis | Expert; written before Rules were final | https://trilegal.com/knowledge-repository/trilegal-update-the-promotion-and-regulation-of-online-gaming-act-2025-redrawing-indias-online-gaming-landscape/ |
| S6 | Challenge to the Promotion and Regulation of Online Gaming Act, 2025 | Supreme Court Observer | updated 2026-11-27 | Legal case tracker | Good tracker; next-hearing field looked stale | https://www.scobserver.in/cases/challenge-to-the-promotion-and-regulation-of-online-gaming-act-2025/amp/ |
| S7 | Dream11 pivots to free-to-play, banks on ads and sponsorship | Business Standard | 2025-09-23 | Tier-1 news | Reliable; company-supplied user numbers | https://www.business-standard.com/companies/news/dream11-free-to-play-shifts-focus-ads-sponsorships-125092300787_1.html |
| S8 | Dream11 sets January 2027 launch for new AI platform | Outlook Respawn | 2026-12-18 | News | Features not confirmed by company | https://respawn.outlookindia.com/gaming/gaming-news/dream11-sets-january-2027-launch-for-new-ai-platform |
| S9 | Dream11: Sports Watch Along (App Store listing) | Apple App Store | read 2026-12 | App listing | Vendor self-description; visible reviews old | https://apps.apple.com/in/app/id1077286074 |
| S10 | JioCinema unveils TATA IPL contest Jeeto Dhan Dhana Dhan | exchange4media | 2023-04-10 | Trade news | Thin on mechanics | https://www.exchange4media.com/ipl-news/jiocinema-unveils-tata-ipl-contest-jeeto-dhan-dhana-dhan-126546.html |
| S11 | Probo halts operations / begins layoffs (headline only) | Storyboard18 | 2025-08 | News (snippet only) | Headline read in search results only; not read in full | https://www.storyboard18.com/brand-makers/-79357.htm |
| S12 | T20 World Cup 2026 sets global streaming record on JioHotstar (India-England semi-final) | ICC | 2026-03-07 | Official release | Rights-holder claim; not independently audited | https://www.icc-cricket.com/media-releases/icc-men-s-t20-world-cup-2026-sets-new-global-streaming-record-on-jiohotstar-during-india-england-semi-final |
| S13 | How Disney Hotstar (now JioHotstar) scaled its infra for 60 million concurrent users | ByteByteGo | 2025-11-18 | Secondary engineering summary | Summarises Hotstar engineering blog Parts 1 and 2 | https://blog.bytebytego.com/p/how-disney-hotstar-now-jiohotstar |
| S14 | Engineering lessons from live-streaming sports to 32 million people | The New Stack (sponsored by ScyllaDB) | 2026-10-17 | Talk write-up | JioHotstar engineer's P99 CONF talk; sponsored post | https://thenewstack.io/live-streaming-engineering-lessons/ |
| S15 | How Disney+ Hotstar scaled to 25 million concurrent users | System Design Newsletter | 2023-09-17 | Secondary engineering summary | Summarises Hotstar talks and blog posts | https://newsletter.systemdesign.one/p/hotstar-scaling |
| S16 | Hotstar glitch during RCB vs RR (IPL 2025) | MyKhel | 2025-04-24 | Sports news | Based on fan social posts; no official confirmation | https://www.mykhel.com/cricket/rcb-vs-rr-hotstar-glitch-virat-kohli-batting-ipl2025-fans-angry-after-telecast-disrupt-chinnaswamy-357335.html |
| S17 | Cricbuzz stays India's top cricket platform in Comscore report | Indiantelevision.com | ~late 2025 | Trade news | Cites Comscore; DAU figure is Cricbuzz's own | https://indiantelevision.com/mam/cricbuzz-stays-indias-top-cricket-platform-in-new-comscore-report/ |
| S18 | 5G experience in India: from rollout to real-world impact | Opensignal | 2025-12 (data Sep-Nov 2025) | Network analytics | Independent crowdsourced measurements | https://insights.opensignal.com/2025/12/5g-experience-in-india-from-rollout-to-real-world-impact/dt |
| S19 | India smartphone market hits five-year low; phones under Rs 10,000 disappearing | Business Today (IDC data) | 2026-08-12 | News citing analyst firm | Shipment data, not installed base | https://www.businesstoday.in/technology/news/story/india-smartphone-market-hits-five-year-low-phones-under-rs-10000-are-fast-disappearing-548685-2026-08-12 |
| S20 | WebSocket reconnection: state sync and recovery guide | websocket.org (Matthew O'Riordan) | 2026-03-13 | Practitioner guide | Author founded Ably (vendor); content is standard practice | https://websocket.org/guides/reconnection/ |
| S21 | Socket.IO adapters | Socket.IO docs | current (read 2026-12) | Official docs | Primary | https://socket.io/docs/v4/adapter/ |
| S22 | Socket.IO connection state recovery | Socket.IO docs | current (read 2026-12) | Official docs | Primary | https://socket.io/docs/v4/connection-state-recovery/ |
| S23 | Centrifugo history and recovery | Centrifugal docs | current | Official docs | Primary (open-source project) | https://centrifugal.dev/docs/server/history_and_recovery |
| S24 | How can I get missed messages after reconnecting to channels? | Pusher help (docs.bird.com) | undated | Vendor docs | Primary for Pusher behaviour | https://docs.bird.com/pusher/channels/channels/events/how-can-i-get-missed-messages-after-reconnecting-to-channels |
| S25 | The road to 2 million WebSocket connections in Phoenix | Phoenix Framework blog | 2015-11-03 | Engineering benchmark | Foundational, old hardware; method still instructive | https://phoenixframework.org/blog/the-road-to-2-million-websocket-connections |
| S26 | How Discord scaled Elixir to 5,000,000 concurrent users | Discord engineering | 2017-07-06 | Engineering blog | Production experience; foundational | https://discord.com/blog/how-discord-scaled-elixir-to-5-000-000-concurrent-users |
| S27 | Scaling WebSockets to 100k connections: lessons from a real-time cricket app | DEV Community (Xenotix Labs author) | 2026-04-24 (year inferred) | Practitioner blog | Claims production use; promotional; numbers unverified | https://dev.to/ujjawal_tyagi_c5a84255da4/scaling-websockets-to-100k-connections-lessons-from-a-real-time-cricket-app-3f6n |
| S28 | Real-time cricket at scale: architecture behind a live scoring opinion-trading platform | DEV Community (Xenotix Labs author) | 2026-04-24 (year inferred) | Practitioner blog | Promotional; partly unedited | https://dev.to/ujjawal_tyagi_c5a84255da4/real-time-cricket-at-scale-the-architecture-behind-a-live-scoring-opinion-trading-platform-2jh4 |
| S29 | Redis Pub/Sub | Redis docs | current | Official docs | Primary | https://redis.io/docs/latest/develop/pubsub/ |
| S30 | Build 5 rate limiters with Redis | Redis tutorials | current | Official tutorial | Primary | https://redis.io/tutorials/howtos/ratelimiting/ |
| S31 | Postgres LISTEN/NOTIFY does not scale | Recall.ai engineering | 2025 (incidents Mar 2025) | Engineering post-mortem | Production incident; update says Postgres core later fixed it | https://recall.ai/blog/postgres-listen-notify-does-not-scale |
| S32 | Quotas for WebSocket APIs in API Gateway | AWS docs | current | Official docs | Primary | https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-execution-service-websocket-limits-table.html |
| S33 | Durable Objects: use WebSockets | Cloudflare docs | current | Official docs | Primary | https://developers.cloudflare.com/durable-objects/best-practices/websockets |
| S34 | Slack's outage on January 4th 2021 | Slack engineering | 2021-02-01 | Post-mortem | Primary production incident | https://slack.engineering/slacks-outage-on-january-4th-2021/ |
| S35 | Ably pricing | Ably | read 2026-12 | Vendor pricing | Primary; MAU-based model | https://ably.com/pricing |
| S36 | Pusher Channels pricing | Pusher | read 2026-12 | Vendor pricing | Primary | https://pusher.com/channels/pricing |
| S37 | Sportmonks cricket API plans and pricing | Sportmonks | read 2026-12 | Vendor pricing | Primary | https://www.sportmonks.com/cricket-api/plans-pricing/ |
| S38 | CricketData.org (CricAPI) pricing | CricketData.org | read 2026 | Vendor pricing | Primary; says data lags by minutes | https://cricketdata.org/pricing/ |
| S39 | Goalserve cricket API prices | Goalserve | read 2026 | Vendor pricing | Primary; no tier prices shown | https://www.goalserve.com/sport-data-feeds/cricket-api/prices |
| S40 | Sportradar cricket API overview | Sportradar developer portal | read 2026-12 | Vendor docs | Primary; pricing not public | https://developer.sportradar.com/cricket/reference/cricket-overview |
| S41 | Cricsheet JSON match data format | Cricsheet | current | Open data docs | Primary; widely used open ball-by-ball format | https://cricsheet.org/format/json |
| S42 | Men's T20I playing conditions Appendix F: Super Over | ICC | 2017-10-02 | Official rules (old version) | Primary but superseded by repeat super overs; check current conditions | https://www.icc-cricket.com/news/mens-t20i-match-appendix-f-procedure-for-the-super-over |
| S43 | Men's T20I playing conditions Clause 21: No ball (free hit) | ICC | 2017-09-28 | Official rules | Primary; check current edition | https://icc-cricket.com/news/mens-t20i-match-clause-21-no-ball |
| S44 | Changes to the Laws for the 2026 edition | MCC | effective 2026-10-01 | Official rules | Primary | https://www.lords.org/getmedia/0855ddfe-e219-4363-8652-2d7de233c4b9/Changes-to-Laws-for-2026-edition_1.pdf |
| S45 | Afghanistan bowl a 5-ball over vs Australia, umpires fail to notice | Sportskeeda | 2022-11-04 | Sports news | Incident report | https://www.sportskeeda.com/cricket/news-t20-world-cup-2022-watch-afghanistan-bowl-5-balls-4th-australia-umpires-fail-notice |
| S46 | Star Sports scorecard disappears 13.3 to 15 overs (PBKS vs RR) | CricTracker | 2025-04-05 | Sports news | Cause unconfirmed | https://www.crictracker.com/social-tracker-cricket/pbks-vs-rr-star-sports-scorecard-missing-13-3-to-15-overs/?amp=1 |
| S47 | No exclusive rights over cricket scores: Delhi HC rejects hot news doctrine | Bar & Bench | 2013-09-04 | Legal news | Reports Division Bench ruling (Akuate v Star) | https://www.barandbench.com/news/no-exclusive-rights-over-cricket-scores-rules-delhi-high-court-rejects-hot-news-doctrine |
| S48 | Delhi HC: two minutes sufficient to commercially exploit cricket broadcasting rights | Bar & Bench | 2012-11-26 | Legal news | Thin article; full judgment not read | https://www.barandbench.com/news/delhi-hc-says-two-minutes-sufficient-commercially-exploit-broadcasting-rights-cricket |
| S49 | Upgrading the Moderation API with a new multimodal moderation model | OpenAI | 2024-09-26 | Vendor announcement | Vendor's own evals | https://openai.com/index/upgrading-the-moderation-api-with-our-new-multimodal-moderation-model/ |
| S50 | Perspective API (sunset notice) | Jigsaw / Google | read 2026-12 | Vendor site | Primary: service ends 2026-12-31 | https://perspectiveapi.com/ |
| S51 | Conditional reliability of toxicity signals for multilingual and code-mixed abuse detection (ToxGate) | arXiv 2607.15861 (C-DAC Hyderabad) | 2026-07-17 | Academic preprint | Not peer reviewed yet | https://arxiv.org/pdf/2607.15861 |
| S52 | Rethinking hate speech detection: can LLMs replace traditional models? (IndoHateMix) | arXiv 2506.12744 | 2025-06-15 | Academic preprint | Single platform (Koo) data | https://arxiv.org/html/2506.12744v1 |
| S53 | Input Matters: input structure's impact on LLM summaries of sports play-by-play | arXiv 2510.21034 (Univ. of Aberdeen) | 2025-10 | Academic preprint | Careful manual error annotation; NBA only | https://arxiv.org/html/2510.21034v2 |
| S54 | USA Today's publisher had to update all the sports posts its AI reporter botched | Engadget | 2023-09-06 | Tech news | Well-covered public incident | https://www.engadget.com/usa-todays-publisher-had-to-update-all-of-the-sports-posts-its-ai-reporter-botched-215915908.html |
| S55 | LatentRefusal: latent-signal refusal for unanswerable text-to-SQL queries | arXiv 2601.10398 | 2026-01 | Academic preprint | Research method; not a product | https://arxiv.org/html/2601.10398v1 |
| S56 | Gemini API pricing | Google AI for Developers | read 2026-12 | Vendor pricing | Primary | https://ai.google.dev/gemini-api/docs/pricing |
| S57 | FanCode partners with CAMB.AI for multilingual AI commentary | CAMB.AI | 2025-09-16 | Vendor announcement | Vendor marketing | https://camb.ai/blog-post/fancode-partners-with-camb-ai-to-offer-multilingual-commentary-using-ai |
| S58 | Google India and BCCI partner on AI Mode in Google Search for IPL | IPLT20.com | 2026-03-27 | Official league site | Announcement; capabilities vague | https://www.iplt20.com/news/article/google-india-and-bcci-partner-to-transform-the-ipl-fan-experience-with-the-ai-mode-in-google-search |
| S59 | ESPNcricinfo launches AskCricinfo | exchange4media | 2021-09-15 | Trade news | Launch coverage | https://www.exchange4media.com/digital-news/espncricinfo-launches-askcricinfo-service-115686.html |
| S60 | Cricbuzz Live Cricket Scores (App Store listing) | Apple App Store | read 2026-10 | App listing | Few visible reviews | https://apps.apple.com/in/app/id360466413 |
| S61 | Cricbuzz - Live Cricket Scores (Google Play listing) [via user browser] | Google Play | viewed 2026-12-21 | App listing + reviews | Top reviews only; read through user's Chrome | https://play.google.com/store/apps/details?id=com.cricbuzz.android&hl=en_IN |
| S62 | CREX - Just Cricket (Google Play listing) [via user browser] | Google Play | viewed 2026-12-21 | App listing + reviews | Top reviews only; read through user's Chrome | https://play.google.com/store/apps/details?id=in.cricketexchange.app.cricketexchange&hl=en_IN |
| S63 | CREX - Just Cricket (App Store listing) | Apple App Store | read 2026-10 | App listing | Few visible reviews | https://apps.apple.com/in/app/id1370408703 |
| S64 | Cricbuzz reviews | Trustpilot | read 2026-10 | Review site | Only 20 reviews; small sample | https://www.trustpilot.com/review/cricbuzz.com |
| S65 | ESPNcricinfo app reviews | JustUseApp | read 2026 | Review aggregator | Undated reviews; low weight | https://justuseapp.com/en/app/417408017/cricinfo-live-cricket-scores/reviews |
| S66 | Cricbuzz, ESPNcricinfo, Hotstar, FanCode, CREX ranked (2026) | Unstar.app | 2026-06-20 | Vendor blog | Biased (sells review analytics); shows no data | https://unstar.app/blog/cricbuzz-espncricinfo-hotstar-fancode-crex-cricket-apps-ranked-2026 |
| S67 | Quora search: 'cricbuzz score delay' [via user browser] | Quora | answers 2014-2023, viewed 2026-12-21 | Community Q&A | Old, anecdotal; popularity is not proof | https://www.quora.com/search?q=cricbuzz%20score%20delay |
| S68 | Web Push for Web Apps on iOS and iPadOS | WebKit blog | 2023-02-16 | Official vendor docs | Primary | https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados |
| S69 | FCM throttling and quotas | Firebase docs | current | Official docs | Primary | https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas |
| S70 | Socket.IO load testing | Socket.IO docs | current | Official docs | Primary | https://socket.io/docs/v4/load-testing/ |
| S71 | k6 WebSockets docs | Grafana k6 | current (search listing only) | Official docs | Seen in search results; not read in full | https://grafana.com/docs/k6/latest/using-k6/protocols/websockets/ |
| S72 | DPDP Rules 2025 notified (PIB backgrounder) | PIB / Government of India | 2025-11-14 | Government primary | Official | https://pib.gov.in/PressReleasePage.aspx?PRID=2190655 |
| S73 | Centre amends IT Rules to regulate AI-generated content; takedown timelines reduced | Bar & Bench | 2026-02-10 | Legal news | Summary of amendment, not rule text | https://www.barandbench.com/amp/story/news/law-policy/centre-amends-it-rules-to-regulate-ai-generated-content-takedown-timelines-reduced |
| S74 | Make Hotstar accessible for blind and visually impaired persons (petition) | change.org | 2020-09-09 | Petition | Old; 809 signatures; evidence of need, not current state | https://www.change.org/p/walt-disney-make-hotstar-accessible-for-blind-and-visually-impaired-persons |
| S75 | ICC Next In 2.0 hackathon | ICC | 2023 | Official challenge page | Primary | https://hackathon.icc-cricket.com |
| S76 | Cricket Code Champions Hack | HackerEarth | 2023-11 | Challenge page | Primary; themes not visible | https://hackerearth.com/challenges/hackathon/cricket-code-champions-hack |
| S77 | Redis Streams adapter / Socket.IO (search listing) | Socket.IO docs | current | Official docs | Listed in search; recovery support confirmed via S22 | https://socket.io/docs/v4/redis-streams-adapter/ |
| S78 | Super Over rules as SA vs AFG T20 WC 2026 goes to two super overs (headline only) | LatestLY | 2026-02/03 | Sports news (snippet only) | Headline only; confirms repeat super overs exist | https://www.latestly.com/sports/cricket/super-over-rules-in-cricket-check-what-law-says-as-sa-vs-afg-t20-wc-2026-match-goes-in-one-over-decider-twice-7310213.html |
