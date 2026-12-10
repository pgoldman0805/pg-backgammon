# Game mode chooser — design

**Status:** approved design, small change. **Branch:** `game-mode-chooser` off `0b13081` (the deployed head of `remote-play`).

## Intent

The Play setup card stacks every option for every way of playing on one screen: online games list, resume prompt, game type and length, the online block (name, move clock, green button), "Or play on this device", difficulty, tutor switch, "Play as White" and a small grey "Hot-seat match". Three button styles compete, difficulty shows even when no computer is involved, and "hot-seat" is jargon nobody outside board-game circles recognises.

The first thing a person should see is a choice of how they want to play. Everything after that should be only what that choice needs.

## Goals

- On load, the first screen is a game mode chooser with exactly three choices, in this order and with this wording:
  1. **Player vs computer**
  2. **Player vs player (over the board)**
  3. **Player vs player (remote)**
- After a choice, a setup step shows only that mode's options, then one Start button.
- Difficulty (and the Tutor switch, which depends on the engine) appear only for Player vs computer.
- "Hot-seat" disappears from every piece of user-facing text. The replacement term is **over the board**.
- Every button on the chooser and setup steps uses one consistent style family.

## Non-goals

- No new routes. `/` stays the Play page with the board behind the card; `/play/:roomId` (joining a remote room) is unchanged.
- No change to how matches are stored. The stored mode id stays `hotseat` so existing saved matches still load and are still named correctly in Analyze and Progress.
- No new features for over-the-board play (names, board flipping, clock). This is navigation and presentation only.
- No change to the in-game HUD, dialogs mid-match, or the remote join/invite panels.

## Approaches considered

- **A. Two-step card on the same screen (chosen).** The existing setup card becomes a chooser step then a setup step. Smallest change; no routing, service worker or Playwright start-URL work.
- **B. Separate home route.** `/` becomes a chooser page without the board; each mode gets a URL. Cleaner deep links, but changes routing, the PWA start URL, several e2e suites and the board-behind-card look, for nothing asked for.

## The design

### Step 1: the chooser

Shown whenever the Play page has no match in progress and no room id in the URL. It is never skipped: the remembered mode is not used to jump past it.

Card contents, top to bottom:

1. "Your online games" list (existing `OnlineGames`), only when it has rows, as today.
2. The resume prompt (existing), only when a match is resumable, as today.
3. Title "Play backgammon".
4. Three stacked buttons, identical in size, shape and weight, with the labels above. Each sets the pending mode and moves to step 2. None is disabled; the money-session restriction for remote play is handled in step 2.
5. The existing quiet "Board style, auto-play and more in Settings" link.

### Step 2: setup for the chosen mode

Card contents:

1. A heading with the chosen mode's label (e.g. "Player vs computer").
2. A quiet "Change mode" button that returns to step 1 and keeps the pickers' values.
3. Shared pickers: game type (match / money session) and, for match play, length. Unchanged components.
4. Mode-specific controls:
   - **Player vs computer:** Difficulty picker, Tutor mode switch, engine status note (existing `EngineNote`).
   - **Player vs player (over the board):** nothing extra.
   - **Player vs player (remote):** Name field and Time per turn field (existing `NameField`, `MoveTimerField`). When game type is money, these are hidden and the "Online play is match play only." hint shows, and Start is disabled, exactly as the green button is today.
5. One primary Start button: **Start match** for computer and over the board, **Create online game** for remote. It does what "Play as White", "Hot-seat match" and "Play a friend online" do today, respectively. The create-error note stays under it for remote.
6. The Settings link.

### After a match

The match-over dialog keeps its pickers for the current mode (difficulty only if computer) and offers **New match** (same mode, primary) and a quiet **Change mode** that clears the finished match and shows step 1. The between-games dialog is unchanged.

### Wording

| Where | Today | New |
|---|---|---|
| Chooser button | Hot-seat match | Player vs player (over the board) |
| Chooser button | Play as White | Player vs computer |
| Chooser button | Play a friend online | Player vs player (remote) |
| `storedMatchName` | 5-point hot-seat match / Money session (hot-seat) | 5-point match over the board / Money session over the board |
| `reviewFormat` match name | 5-point hot-seat match | 5-point match over the board |
| Progress empty state | hot-seat matches and … | over-the-board matches and … |
| GLOSSARY | Hot-seat | **Over the board** (mode id `hotseat`), with the old name noted as the former term |

### Buttons

One `.play-button` base. Variants: `--primary` (the one Start / New match), `--quiet` (Change mode, Back links), and a new `--mode` for the three chooser buttons (equal width, same height, same radius and type size as `--primary`, neutral fill so none reads as the default). The `--online` green variant is removed along with its CSS.

### Tests

Unit tests and Playwright helpers currently click "Play as White", "Hot-seat match" or "Play a friend online". Add one helper in each test layer (`startMatch(mode)` in the Play test utilities; `chooseMode(page, mode)` in `e2e/helpers.ts`) that clicks the chooser button then Start, and route every existing test through it. New tests: the chooser shows first with the three labels; difficulty and tutor appear only after choosing computer; the remote step disables Start under money; Change mode returns to the chooser without losing the length; no user-facing text contains "hot-seat" (a grep-style assertion over `playFormat`, `reviewFormat` and the Play page render).

## Left to the builder

- Whether the step is component state in `Play.tsx` or a small `useSetupStep` hook; either is fine, but the card markup should move out of `Play.tsx` into `src/pages/play/SetupCard.tsx` since `Play.tsx` is already over 1100 lines.
- Exact CSS values for `--mode`, matching the existing design tokens in `board.css`.
- How "Change mode" on the match-over dialog clears the finished match (a store reset or a local-state reset, whichever the existing code makes natural).
