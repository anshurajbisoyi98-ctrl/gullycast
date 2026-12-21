# Design

**One idea: the scorer's table.** At a maidan match there are two objects that tell you the truth: the painted tin scoreboard with number plates hung on hooks, and the scorer's ruled book. The board is the hero. Everything else is a page from the book.

| Token | Value | Used for |
|---|---|---|
| Board | `#0F4C3A` | The painted board, and only the board and primary actions |
| Plate | `#FFFFFF` | Number plates and pages |
| Page | `#E4ECF7` | The blue-tinted ground the pages sit on |
| Ink | `#14234F` | All text: ballpoint blue-black |
| Rule | `#B4C5E4` | Ruled lines in the book |
| Leather | `#B0202A` | Wickets, errors, the margin line. Nothing decorative |
| Marigold | `#F4B321` | Fours, sixes and the leader. Never text on white |

**Type.** Khand (Indian Type Foundry) for numbers and headings: condensed, built like sign-painting. Mukta (Ek Type) for reading. Both draw Devanagari, so Hindi chat looks as intended.

**Scale.** 14, 16, 20, 28, 40, and the score at 88 to 168 px.

**Shape.** Plates have a 3 px radius and a hook hole. Pages are square with a red margin line. No shadows except the plate's own thickness.

**Motion.** A plate flips when its number changes, because that is how the real one changes. A new ball drops into its cell. Nothing else moves by itself. With reduced motion, numbers simply change.

**Voice.** What a friend at the ground would say. Sentence case. Errors say what to do next.

**Accessibility.** The board has a spoken equivalent. A polite live region announces wickets and the end of each over, not every ball. Everything works from the keyboard. Colour is never the only signal: a wicket is a W, a six is a 6.
