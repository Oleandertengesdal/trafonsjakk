# Motion and interaction

How Trafonsjakk moves, and why. The visual language (colours, type, the Trafon facade) is in
[ARCHITECTURE.md §4.5](ARCHITECTURE.md#45-visual-language-the-trafon-facade); this is the layer on top of it.

**The idea:** motion like a piece set down on a board. A press is felt at once, things settle without
bouncing, and only a real success (a confirmed result, the podium, kudos) gets a small overshoot. Motion
answers what the person did or shows what changed; nothing moves just to decorate.

## Tokens

Defined once in `src/index.css` and mirrored for JavaScript in `src/lib/motion.ts` (`DURATION`; a test keeps
the two equal). Use these, never ad-hoc milliseconds or curves.

| Token | Value | For |
|---|---|---|
| `--dur-press` | 100 ms | the moment something is pressed down |
| `--dur-quick` | 150 ms | hover, colour changes, small state flips |
| `--dur-base` | 200 ms | small things moving: a segmented thumb, a nav indicator, a chess piece, a highlight |
| `--dur-enter` | 250 ms | dialogs, sheets, toasts and pages arriving |
| `--dur-exit` | 150 ms | the same things leaving (leaving is quicker than arriving) |
| `--dur-slow` | 400 ms | the largest or celebratory moments: a rating counting, the check drawing |
| `ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | things that stay on screen (Material 3 standard) |
| `ease-enter` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | things arriving (Material 3 emphasized decelerate) |
| `ease-exit` | `cubic-bezier(0.3, 0, 0.8, 0.15)` | things leaving (Material 3 emphasized accelerate) |
| `ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | celebration only: badges, the success check, kudos |
| `--press-scale` / `--press-scale-card` | 0.97 / 0.985 | how far a button / a card sinks when pressed |

Durations follow Material 3's duration scale (short 50–200 ms for small changes, medium 250–400 ms for things
entering) and Apple's Human Interface Guidelines (brief, purposeful, never in the way). In Tailwind:
`duration-(--dur-quick) ease-standard`, `animate-enter`, `animate-fade-in`, `animate-pop`, `animate-badge` (a game
review's move badge settling onto its square and into the coach: `--dur-enter`, ease-enter, no overshoot, since it's
information rather than a reward).

## Primitives (utilities in `index.css`)

Each sets its whole transition list, so use it *instead of* `transition-colors` and the like.

- **`tap`**: anything you tap (buttons, chips, tabs, nav items, icon buttons). Sinks to `--press-scale` while
  pressed. `Button`, `ButtonLink` and `ButtonAnchor` have it built in.
- **`lift`**: a card that is a link. On devices that can hover it rises 2 px and its shadow deepens (the shadow
  is a pseudo-element that only fades); pressed, it sinks. The card itself mustn't be `overflow-hidden` (that would clip the shadow).
- **`row`**: a full-width row in a list. Darkens a step on hover and one more when pressed (Material's state
  layers) instead of scaling, and its focus ring sits inside the row, as lists are clipped.
- **`hit-target`**: on touch screens the element answers to a finger at least 44 px tall, invisibly
  (element needs `position: relative`). `Button` has it.
- **`focus-inset`**: the focus ring drawn inside, for things flush against a clipped edge.
- **`stagger`**: the first few children of a list follow each other in, once, when they mount (not on
  refetch: already-mounted items don't animate again). Opt-in, use sparingly: one list per page at most.

## Components

- **`Button loading`**: disabled, `aria-busy="true"`, spinner over the (transparent) label so the width
  doesn't change.
- **`SuccessCheck`** (`components/ui/SuccessCheck`): a ring that pops in and a tick that draws itself, for
  "that worked": confirmed, accepted, saved, copied. Decorative by default (put it next to text); give it
  `label` when it stands alone. It plays when it mounts; give it a new `key` to play it again. Toasts use it.
  ```tsx
  {saved && <SuccessCheck className="size-5 text-win" />}
  <SuccessCheck label={t.common.copied} className="size-4 text-win" />
  ```
- **`Dialog`**: fades and rises in, fades out (`@starting-style` and discrete transitions on the native
  `<dialog>`); on phones it is a sheet along the bottom edge.
- **`Toast`**: rises in, and leaves with an exit animation before it's removed.
- **`Segmented`**: one thumb slides under the chosen option (side-by-side layout).
- **`Rating`**: counts to its new value when it changes in place (`useAnimatedNumber`).
- **Boards**: every react-chessboard board moves its pieces itself (`components/chess/pieceMotion.tsx`, the
  board's own animation is off): the board shows the new position at once and each piece that moved slides
  there from its old square over `--dur-base`, on the compositor, so a busy page can't cut the slide short. A
  piece you drop is already there and doesn't slide (the rook of your castling does). Last-move highlights
  fade (`.board-square`, `chess/boardStyle.ts`). With an engine on, the evaluation bar stays beside the board
  while the engine starts over on a new position (it keeps the last evaluation), so the board never changes width.

**Boards** (`boardStyle.ts`, `TargetMark`) all mark things the same way: gold for the last move's squares (fading, `--dur-base`), a dark outline for the picked-up piece, a dot where it can go and a ring around a piece it would take, blue for premoves, and a red glow behind a king in check. While a game is played or recorded the board comes first: one line above it, and on a wide screen it shrinks with the window's height so both clocks fit.

## Pages and navigation

- **Page transitions** (`components/layout/RouteTransition`, wrapped around every route in `App.tsx`):
  React's `<ViewTransition>` hands route changes to the View Transitions API. Material's *fade through*: the
  old page fades out in 90 ms, the new one fades in and settles 8 px over `--dur-enter`. Progressive
  enhancement: where the API is missing the page just changes. Keyed by the matched path, so a route's own
  sub-pages (puzzle tabs) don't cross-fade. The transition never blocks input (`::view-transition` lets
  clicks through), and the phone's top bar and tab bar stay on top of it.
- **Route progress**: a slim red bar while a lazy page's code loads, shown only after 150 ms.
- **Scroll**: a new page starts at the top; Back and Forward return to where you were; a query change
  (filters, next page) leaves the scroll alone (`useScrollRestoration`).
- **Navigation**: one pill per navigation slides to the active item (`useActiveIndicator`, transform only);
  badges pop when their count changes; the phone top bar gets its shadow once the page scrolls under it
  (scroll-driven CSS, no script).

## Rules

- Animate only `transform`/`scale`/`translate` and `opacity`. Colours may change; sizes and positions never
  animate (no layout shift). The one exception is the success check's tick, a 20 px SVG stroke.
- Nothing animates on a timer or on refetch: motion follows an action, an arrival, or a change of value.
- **Focus**: one ring for everything (2 px accent outline, `:focus-visible`, WCAG 2.4.7), in the base layer so
  `focus-inset`/`row` can move it inside. `scroll-padding` keeps a focused item clear of the phone's sticky
  bars (WCAG 2.4.11).
- **Targets**: at least 24 px everywhere (WCAG 2.5.8), 44 px for fingers via `hit-target`.

## Reduced motion

With `prefers-reduced-motion: reduce` (WCAG 2.3.3, Apple HIG) every animation and transition becomes
instant, view transitions included; nothing presses in, lifts or counts; the skeleton sheen and progress
bar stand still; the header shadow becomes a plain border. JavaScript asks `useReducedMotion()`, which, like
Tailwind's `motion-safe`, only allows motion when the system says `no-preference` (so tests, old browsers and
server rendering get no motion).

**Checking it:** `npx vitest run src/lib/motion.test.tsx` checks the tokens and the reduced-motion CSS; the
cross-fade and the reduced-motion behaviour are checked in a real browser with Playwright
(`reduced_motion="reduce"`: no running animations after a navigation, no scale on press).
