# Decisions and known limits

**Decisions**

- **A ball every 2.4 seconds**, including between innings and matches. The brief allows 3; the margin covers a slow write or a handover.
- **`seq` never resets.** When the demo loops, `cycle` goes up and `seq` carries on, so `since` always means one thing.
- **Predictions name overs from 1**, as fans do. A tie is a tie: there is no super over.
- **Ball first, words later.** Each ball ships with a template line. If the AI line passes its checks it replaces it a moment later.
- **AI commentary runs only while someone is watching.** The demo bowls about 36,000 balls a day; paying to describe them to nobody makes no sense.
- **Chat stays open if the model is down.** The word list still blocks obvious abuse, and the message is checked again after 30 seconds and withdrawn if needed.
- **Site and server can live apart.** The API accepts calls from any address. That is safe because it uses bearer tokens and never cookies.
- **Points only.** No money in, no prizes, so predictions stay clear of India's rules on money games. This is our reading, not legal advice.
- **Bearer token in local storage.** The contract asks for bearer tokens. Script injection is the risk, so the page allows only its own scripts and shows chat as plain text.

**Known limits**

- One simulated match. Leagues cannot enter their own scores yet, and the landing page says so.
- Balls are deleted after a day. A fan away longer than that starts from the oldest ball kept.
- Logging out forgets the token on that device; a copied token works until it expires after 7 days.
- Without an LLM key, Ask understands only common English phrasings and moderation is a word list.
- Voice needs Chrome, Edge or Safari. The browser may send audio to its own speech service.
- On iPhone, wicket alerts need the app added to the Home Screen.
- The name Gullycast has not been checked for trademarks.
