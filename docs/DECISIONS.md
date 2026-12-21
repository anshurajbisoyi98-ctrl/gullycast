# Decisions and known limits

**Decisions**

- **A ball every 2.4 seconds**, including between innings and matches. The brief allows 3; the margin covers a slow write or a handover.
- **`seq` never resets.** When the demo loops, `cycle` goes up and `seq` carries on, so `since` always means one thing.
- **Predictions name overs from 1**, as fans do. A tie is a tie: there is no super over.
- **AI lines are written ahead.** A free key allows about 15 calls a minute and the match bowls about 25 balls. So the AI writes a dozen lines for each kind of ball, with blanks for names, and each ball leaves at once with one of them, filled from its own data. Wickets, fours and sixes then get a fresh line of their own. If there is no AI line that fits, a template goes out.
- **Groq for questions and moderation, Gemini for commentary**, each covering for the other. In our tests Groq was quickest and understood Hindi and Hinglish; Gemini stuck to the facts best. An Nvidia model was dropped because it kept inventing shots and field positions.
- **Fresh AI lines are written only while someone is watching.** The demo bowls about 36,000 balls a day; paying to describe them to nobody makes no sense. The first set, a dozen lines for each of 15 kinds of ball, is written as soon as the server starts, so even unwatched balls leave with an AI line. It is kept in the database, so it costs about 15 calls once.
- **The live site has a public admin login**, so its admin route can be tested. It can only bowl, 60 balls a minute at most, and exists only where the host turns it on.
- **Chat stays open if the model is down.** The word list still blocks obvious abuse, and the message is checked again after 30 seconds and withdrawn if needed.
- **Site and server can live apart.** The API accepts calls from any address. That is safe because it uses bearer tokens and never cookies.
- **Points only.** No money in, no prizes, so predictions stay clear of India's rules on money games. This is our reading, not legal advice.
- **The crowd numbers are real.** "19 watching" means 19 open pages, and a team's fans are the open pages that picked it. No login is needed to pick a side or cheer. One person with two tabs counts twice, because the alternative is giving every visitor a tracking id.
- **Fan rooms hold 1,000.** Big enough to feel like a stand, small enough that one message is never sent to a whole stadium. Newcomers fill rooms in order instead of being spread evenly, so a quiet match is one lively room and not ten empty ones. The score, sides and viewer count stay shared.
- **Rooms have fielding positions for names**, which are easier to tell a friend than a number.
- **The graphs are our own SVG and CSS**, not a chart library. A handful of simple graphs did not justify one on a phone's data.
- **Form comes from the demo's own past matches.** The teams and players are invented, so no public cricket data covers them.
- **No wagon wheel, DLS score or review tracker.** The demo has no shot positions, rain or reviews, so any number shown would be made up. They can come with a real data feed.
- **Shared pictures are drawn on the fan's device**, so the server stores and sends nothing.
- **Win chance uses the demo's own odds**, so it is exact here and would need real odds for a real match. Ask the match still declines "who will win?", because it only answers from what has happened.
- **The ball is drawn by a small shader we wrote**, not a 3D library. It is one file of a few kilobytes, it stops drawing when still, and a picture replaces it where WebGL is missing. Motion is used only for the tab marker and the sign-in sheet, and loads after the score.
- **Bearer token in local storage.** The contract asks for bearer tokens. Script injection is the risk, so the page allows only its own scripts and shows chat as plain text.

**Known limits**

- Rooms are not private: anyone can join one that has space, and a signed-in fan can post to a room by its number without sitting in it.
- If a server crashes, a fan from a full room may be seated elsewhere, because their old seat takes ten seconds to free.
- One simulated match. Leagues cannot enter their own scores yet, and the landing page says so.
- Form and past meetings go back about a day, because older balls are deleted.
- Sound and buzz start after the first tap on the page, because browsers keep a page silent until then. iPhones do not buzz.
- Balls are deleted after a day. A fan away longer than that starts from the oldest ball kept.
- Logging out forgets the token on that device; a copied token works until it expires after 7 days.
- The Groq key we tested allows about 100 requests a day per model. A busy day would need a paid plan; until then the other provider, then rules and the word list, take over.
- Without an LLM key, Ask understands only common English phrasings and moderation is a word list.
- **Spoken answers use a Gemini voice, streamed.** It starts in about a second instead of waiting for the whole clip. The server signs each answer, so the voice cannot be used to read anything else on our key. If it is slow, over its limit or missing, the best voice in the browser takes over.
- The voice is Indian English, like the match. A free Gemini key allows only 10 spoken answers a day on the main voice model, with a separate limit on the lighter one. After that the device's own voice reads them, an Indian one if it has one. Real use needs a paid key.
- Voice needs Chrome, Edge or Safari. The browser may send audio to its own speech service.
- On iPhone, wicket alerts need the app added to the Home Screen.
- The name Gullycast has not been checked for trademarks.
