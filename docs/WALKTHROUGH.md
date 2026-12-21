# Walkthrough questions

## How does a reconnecting fan get missed balls?

Every ball has a `seq` with no gaps, given out under a row lock when it is saved. The browser remembers the last one it showed and reconnects with `since=<seq>`.

The hub marks the fan as catching up and sends what they missed from the last 1,000 balls in memory, or from Postgres if they were away longer. When they reach the newest ball, the final send and the switch to live happen in one turn of the event loop. No ball can be published in between, so none is lost, doubled or out of order.

Two more guards. If Redis loses a message, the hub sees the jump in `seq` and reads the gap from Postgres. If the browser ever sees a jump, it reconnects from its last good ball. Tests: `tests/contract.test.ts` (reconnects landing during publishing) and `tests/failover.test.ts` (the bowling instance is killed).

## How do you stop the AI from inventing stats?

By never letting it write one.

- **Ask the match.** The model sees the question, not the data. It picks one of 22 fixed queries, or "unsupported". Our code runs the query on the stored balls and writes the sentence. A model that is tricked or confused can pick the wrong query, but it cannot produce a number.
- **Commentary.** The model gets only what the data holds: who, what was scored, how the wicket fell. A line is dropped if it contains a number or name that is not in the ball's data, describes something else, such as a six that was not hit, or claims something nobody recorded, such as "over mid-wicket" or "a full toss". Real models do that often. Lines written ahead are checked again each time they are used.
- **Innings summary.** Same check, with a computed summary to fall back on.

What the checks cannot catch is tone: a line can call an ordinary single "brilliant".

## What breaks first at 100,000 fans?

These are estimates, not measurements. We have tested 50 fans on the live site, and 3,000 on one laptop with two instances: they were seated 900, 900, 900 and 300, and no message reached the wrong room.

1. **Sockets per process.** One Node process will hold tens of thousands at most, so expect 7 to 10 instances. Redis already carries one copy of each ball per instance, so this is adding replicas.
2. **Reconnect storms.** A deploy or network blip brings everyone back at once, and each page load runs several queries. Clients already spread out with random backoff and replay comes from memory. Next: cache the match snapshot for a second.
3. **Chat, all rooms together.** This used to be first: with one big chat, 10 messages a second is a million sends a second. Now fans sit in rooms of 1,000, so a message costs at most 1,000 sends, and 100,000 fans fill about 112 rooms. What is left is that every instance hears every room's messages from Redis. Next: one channel per room.
4. **Predictions.** Thousands arrive in the seconds before an over and queue behind the match row. Fix: buffer in Redis, write in bulk.
5. **LLM limits.** Commentary is a handful of calls a minute whatever the crowd. Ask and moderation grow with fans, and have a daily cap and a fallback.

Balls themselves are cheap: one small message every 2.4 seconds.
