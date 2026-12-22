# Design

## The idea

One real object, shown like a product: the match ball. Everything around it is quiet, so the only loud things on any page are the ball and the score.

The front page asks what every fan asks, "What's the score?", and answers it with the live number. The ball beside it turns each time a ball is bowled: a push for a single, a rip for a six. You can catch it and flick it.

The match page is a tool, so the ball stays off it. It is a night match in a full room: score on the left, one list at a time in the middle, the fans on the right. On a phone each of those is its own screen, one tap apart.

## Colour

Sky blue on night navy. We looked through the cricket and live score designs on Dribbble before choosing. The popular ones share a pattern: a dark page tinted with one colour, and one bright colour kept for the live score and whatever you have chosen. The closest to what we wanted was [Live Cricket News App](https://dribbble.com/shots/23549937-Live-Cricket-News-App-Design) by Excellent Webworld. The palette starts from its mood; the layout, type and exact values are ours.

| Name | Light | Dark | Used for |
|---|---|---|---|
| Sky | `#8ed3ec` | same | The live score card, the top of the front page, and at night whatever you press or have chosen |
| Navy | `#15141f` | same | Text on sky, buttons by day |
| Ground | `#fff` | `#0c1420` | The page (a blue slate at night) |
| Tint | `#edf6fa` | `#111b28` | Cards |
| Lift | `#fff` | `#1a2636` | Quiet buttons and chat bubbles inside a card |
| Ink | `#15141f` | `#eef3f8` | Text |
| Soft | `#565a70` | `#97a6b8` | Second-rank text |
| Cherry | `#a8121f` | same | A wicket |
| Grass | `#0b6f3d` | same | A four or a six |

On the match page every part is a flat slate card with one thin line around it. Labels are quiet, numbers are big, and sky blue marks only what you have chosen. The runs still needed sit in an amber box, the one warm colour on the card. Each team has a shield with its initials in its own colour; the teams are made up, so the badges are too. The fan room is one line of time: a dot for each message, six or wicket. A wicket turns the whole card cherry, a six turns it grass, and the next ball turns it back.

The front page follows the device's light or dark setting. A section marked `.sky`, `.night` or `.grass` keeps its own colours, and everything inside it follows.

The match page is always dark. There the two teams have colours too: red `#ff5f66` for the first and mint `#6fe3b1` for the second, with cherry and grass as the deep versions under white text. The usual sporty red and green look alike to many colour-blind fans; this pair was checked to stay apart, and the team's name is always beside it.

The ring that shows where the runs came from needs six colours, so it uses a set checked for colour-blind fans, with every number beside it. Runs in each over go from grey through deep blue to sky.

## Type

One family, Anek Latin, drawn by Ek Type in Mumbai. We host it ourselves as one variable file. Big type is heavy and tight, body type is regular with no extra spacing. Digits all have the same width, and the score narrows when it reaches three figures so it never wraps. Hindi, Tamil and other scripts use the device's own fonts.

## Shape

Round things are balls or buttons. Cards have an 18 px corner and one 1 px line. Chips are outlined; the chosen one fills with sky blue.

## Motion

Each movement shows something that changed:

- Digits roll to their new value.
- The ball turns when a ball is bowled, slows down by itself, and stops drawing when it is still or off screen.
- A new ball in the feed pushes the others down.
- The marker behind the chosen section slides to where you tapped.
- Emoji float up the right-hand side when any fan taps one, never more than 40 at once.
- A four or six bursts over the page for under two seconds. It lets taps through, and never plays for a ball already bowled, over a sheet, or while someone types.
- The sign-in sheet comes up from the bottom, follows your finger, and can be thrown away.

Nothing fades in on scroll. Nothing blocks a tap while it moves. With reduced motion on, things change without moving, the burst is left out and the ball stays still.

## Rules that keep it working

- Text meets 4.5:1 contrast in both themes. Colour is never the only sign: a wicket also says W, a four also says 4.
- Touch targets are at least 44 px.
- Below 1180 px there is a bar at the bottom with four places to go: Home, Chat, Scorecard and Analysis. Each is one screen with one job, and the bar shows how many messages you have not read. Above that width it is three columns, with the chat always open.
- If the browser has no WebGL, a picture of the ball stands in.
- Long names, long words and other scripts wrap. They never push the page sideways.

## Where it lives

`styles.css` has every colour and size. `ball.glsl.ts` draws the ball, `Ball.tsx` moves it, `Score.tsx` rolls the digits, `Graphs.tsx` draws the match graphs, `Stats.tsx` the stands, form and phases, `Celebrate.tsx` the bursts, `share.ts` the pictures to share, `OverChart.tsx` the one on the front page, `Crowd.tsx` the teams and emoji.
