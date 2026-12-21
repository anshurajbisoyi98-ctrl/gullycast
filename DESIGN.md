# Design

## The idea

One real object, shown like a product: the match ball. Everything around it is quiet, so the only loud things on any page are the ball and the score.

The front page asks what every fan asks, "What's the score?", and answers it with the live number. The ball beside it turns each time a ball is bowled: a push for a single, a rip for a six. You can catch it and flick it.

The match page is a tool, so the ball stays off it. It is a night match in a full room: score on the left, one list at a time in the middle, the fans on the right. On a phone each of those is its own screen, one tap apart.

## Colour

| Name | Light | Dark | Used for |
|---|---|---|---|
| Ground | `#fff` | `#0b0d0e` | The page |
| Tint | `#f2f4f5` | `#16191b` | The board, inputs, chat bubbles |
| Ink | `#14181b` | `#f3f5f6` | Text and main buttons |
| Soft | `#59626a` | `#a2abb1` | Second-rank text |
| Cherry | `#a8121f` | same | A wicket |
| Grass | `#0b6f3d` | same | A four or a six |

Cherry and grass always mean something that happened in the match. Buttons are ink, never a colour, except the two that pick a team. A wicket turns the whole board cherry, a six turns it grass, and the next ball turns it back.

The front page follows the device's light or dark setting. A section marked `.night` or `.grass` is always dark, and everything inside it follows.

The match page is always dark. There the two teams have colours too: red `#f0474f` for the first and mint `#4ad295` for the second, with cherry and grass as the deep versions under white text. The usual sporty red and green look alike to many colour-blind fans; this pair was checked to stay apart, and the team's name is always beside it.

The ring that shows where the runs came from needs six colours, so it uses a set checked for colour-blind fans, with every number beside it.

## Type

One family, Anek Latin, drawn by Ek Type in Mumbai. We host it ourselves as one variable file. Big type is heavy and tight, body type is regular with no extra spacing. Digits all have the same width, and the score narrows when it reaches three figures so it never wraps. Hindi, Tamil and other scripts use the device's own fonts.

## Shape

Round things are balls or buttons. The board has a 28 px corner, cards inside it are smaller. On the match page each part is a flat card with a 20 px corner and one thin line around it.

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
