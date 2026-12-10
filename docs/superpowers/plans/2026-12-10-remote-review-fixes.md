# Remote Review Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix every open review finding on remote play: alarm writes per message, clients acting after a room ends, Finish race in remote games, the protocol version, a move-clock grace, stale "Return to online match" offers, name hygiene and the games list's forbidden cancel.

**Architecture:** The room core (`src/remote/roomCore.ts`) stays pure and gains the two policies (grace, alarm re-arm) so they are unit-tested in plain Vitest; `worker/room.ts` only consults them. The client session blocks dispatch by room status so every page path (buttons, auto-roll, autoplay) is covered in one place. The Play page loses the remote autopilot wiring.

**Tech Stack:** TypeScript, React 19, Vitest (jsdom), `@cloudflare/vitest-plugin` for the worker, Biome.

**Spec:** `docs/superpowers/specs/2026-12-10-remote-review-fixes-design.md`

## Global Constraints

- One storage write per accepted action; `setAlarm` only when `deadline` or `status` changed, plus creation and the alarm handler.
- `MOVE_GRACE_MS = 1000`; `PROTOCOL_VERSION = 2`.
- Commit trailer: `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. LF line endings (write files with `newline=''` from Python).
- Verification per task: `npx vitest run <files>`; whole branch: `npm test`, `npm run test:worker`, `npm run lint`, `npx tsc -b`, `npm run types:worker`.

## Review Focus

- A late move at exactly `deadline + MOVE_GRACE_MS` is forfeited, one at `deadline + MOVE_GRACE_MS - 1` is accepted (Task 1 tests both).
- An untimed room never re-arms on an accepted action within a game (Task 2 `alarmAfter` test: `deadline` null before and after, status unchanged, returns null).
- A session that learns the room finished via `applied` (match-over) rather than a snapshot still blocks dispatch (Task 4: `roomStatus` is set on match-over in `onApplied` already; test dispatch after a played-out match).
- The resume prompt must still offer a local (vs-computer) in-progress row when a seatless remote row is newer (Task 6 test).
- A name made only of zero-width characters is rejected as empty (Task 7 test).

---

### Task 1: Move-clock grace

**Files:**
- Modify: `src/remote/protocol.ts` (add `MOVE_GRACE_MS`)
- Modify: `src/remote/roomCore.ts` (`expireTurn`, `wakeAt`)
- Test: `src/remote/roomCore.clock.test.ts`, `src/remote/roomHost.clock.test.ts`, `src/remote/session.clock.test.ts`, `worker/room.test.ts`, `src/pages/Play.remote.clock.test.tsx`

**Interfaces:**
- Produces: `export const MOVE_GRACE_MS = 1000;` in protocol.ts. `expireTurn` returns null while `now < deadline + MOVE_GRACE_MS`. `wakeAt(room)` = `min(deadline + MOVE_GRACE_MS, expiryAt(room))` when a deadline runs.

- [ ] **Step 1: Failing tests in `roomCore.clock.test.ts`** (`timeout forfeit` block), replacing the two tests that fire at `lateBy(0)` / `lateBy(1)`:

```ts
it('is not due within the grace after the deadline', () => {
  expect(expireTurn(seated(30), lateBy(MOVE_GRACE_MS - 1), both)).toBeNull();
});
it('forfeits the player on the move once the grace has passed', () => {
  const step = expireTurn(seated(30), lateBy(MOVE_GRACE_MS), both);
  expect(step?.room).toMatchObject({ status: 'finished', forfeitBy: 'white', deadline: null, finishedAt: lateBy(MOVE_GRACE_MS) });
});
it('accepts a move that arrives inside the grace', () => {
  const step = send(seated(30), 'white', { type: 'act', action: { type: 'movement', from: 24, die: 6 } }, lateBy(500));
  expect(step.room.status).toBe('playing');
  expect(step.room.match).not.toEqual(seated(30).match);
});
it('refuses a move that arrives after the grace and forfeits instead', () => { /* as the old test, at lateBy(MOVE_GRACE_MS) */ });
it('shows no time left during the grace', () => {
  const step = send(seated(30), 'black', { type: 'resync' }, lateBy(500));
  expect(snapshotIn(step.effects, 'black')?.msLeft).toBe(0);
});
it('wakes the room at the deadline plus the grace', () => {
  expect(wakeAt(seated(30))).toBe(NOW + 30_000 + MOVE_GRACE_MS);
});
```
Also move `forfeits on any late message, even a resync` to `lateBy(MOVE_GRACE_MS + 5)` and `forfeits the opponent who must answer a double` to `(room.deadline ?? 0) + MOVE_GRACE_MS`; `never forfeits twice` / `rejects further actions` / `removes a forfeited game 24 hours after it ended` use `lateBy(MOVE_GRACE_MS)` etc.

- [ ] **Step 2: Run** `npx vitest run src/remote/roomCore.clock.test.ts` — Expected: FAIL (MOVE_GRACE_MS undefined / forfeit at lateBy(0)).
- [ ] **Step 3: Implement** `MOVE_GRACE_MS` in protocol.ts; in roomCore `expireTurn` use `now < deadline + MOVE_GRACE_MS`; `wakeAt` uses `deadline + MOVE_GRACE_MS`. `msLeft` unchanged.
- [ ] **Step 4: Update the dependent tests**: `roomHost.clock.test.ts` (`clock.now += 30_000` → `+= 30_000 + MOVE_GRACE_MS` where a forfeit is expected; the "before the deadline" test stays), `session.clock.test.ts` (`clock.now += 15_000 + MOVE_GRACE_MS`), `Play.remote.clock.test.tsx` (`clock.now += 15_000 + MOVE_GRACE_MS`), `worker/room.test.ts` (`alarm` equals `deadline + MOVE_GRACE_MS`; forfeit test seeds `deadline: Date.now() - MOVE_GRACE_MS - 1`).
- [ ] **Step 5: Run** `npx vitest run src/remote src/pages/Play.remote.clock.test.tsx && npm run test:worker` — Expected: PASS.
- [ ] **Step 6: Commit** `fix(remote): one second of grace on the move clock`.

### Task 2: Re-arm the alarm only when the room's schedule changed

**Files:**
- Modify: `src/remote/roomCore.ts` (add `alarmAfter`), `worker/room.ts`
- Test: `src/remote/roomCore.clock.test.ts` (new `describe('alarm re-arm')`), `worker/room.test.ts`

**Interfaces:**
- Produces: `export function alarmAfter(before: RoomState, after: RoomState): number | null` — `wakeAt(after)` when `after.deadline !== before.deadline` or `after.status !== before.status`, else null.

- [ ] **Step 1: Failing tests**:

```ts
describe('alarm re-arm', () => {
  it('is not needed for hello, resync or a rejected action', () => {
    const room = seated(30);
    for (const message of [{ type: 'hello', version: 1, name: 'A' }, { type: 'resync' }, { type: 'act', action: { type: 'roll' } }] as const) {
      expect(alarmAfter(room, send(room, 'white', message).room)).toBeNull();
    }
  });
  it('is not needed for a move inside the same turn', () => {
    const room = seated(30);
    const moved = send(room, 'white', { type: 'act', action: { type: 'movement', from: 24, die: 6 } }, NOW + 1000).room;
    expect(alarmAfter(room, moved)).toBeNull();
  });
  it('is needed when the turn passes, at the new deadline plus grace', () => {
    // white plays 24/6, 13/3, commit at NOW + 10_000 → deadline NOW + 40_000
    expect(alarmAfter(room, after)).toBe(NOW + 40_000 + MOVE_GRACE_MS);
  });
  it('is not needed for an accepted action in an untimed room', () => { /* seated(0), commit a full turn, expect null */ });
  it('is needed on join, cancel and forfeit', () => { /* waiting→playing, playing→finished via cancelRoom, via expireTurn */ });
});
```
- [ ] **Step 2: Run** `npx vitest run src/remote/roomCore.clock.test.ts` — Expected: FAIL (alarmAfter not exported).
- [ ] **Step 3: Implement `alarmAfter`** in roomCore.ts and use it in `worker/room.ts`: in `webSocketMessage` capture `const before = host.room` and after `host.message` call `await this.rearm(before, host.room)`; in `cancel` and `join` the same around the host call; `private async rearm(before, after) { const at = alarmAfter(before, after); if (at !== null) await this.ctx.storage.setAlarm(at); }`. The alarm handler keeps its unconditional `setAlarm(wakeAt(host.room))`.
- [ ] **Step 4: Worker test** in `worker/room.test.ts` (`move clock and names` block): `'a resync or a bad cancel does not move the alarm'` — create a timed room, join, read `getAlarm()`, send `resync` from White and await its snapshot, POST cancel with a bad token (403), read `getAlarm()` again: equal. `'the alarm follows the turn deadline'`: after the opening mover plays a full turn, `getAlarm()` equals the stored `deadline + MOVE_GRACE_MS` and is greater than before.
- [ ] **Step 5: Run** `npx vitest run src/remote/roomCore.clock.test.ts && npm run test:worker` — Expected: PASS.
- [ ] **Step 6: Commit** `fix(worker): re-arm the room alarm only when the deadline or status changed`.

### Task 3: Protocol version 2

**Files:**
- Modify: `src/remote/protocol.ts`
- Test: `src/remote/roomHost.test.ts`

- [ ] **Step 1: Failing test** in roomHost.test.ts: `'closes a version-1 client (before the clock and names) with CLOSE_VERSION'` — hello with `version: 1` → `white.closed` equals `[CLOSE_VERSION]`.
- [ ] **Step 2: Run** — Expected: FAIL (version 1 is current).
- [ ] **Step 3: Set** `PROTOCOL_VERSION = 2` with a comment listing what v2 added (names, msLeft, forfeitBy, cancelledBy, status finished by forfeit/cancel).
- [ ] **Step 4: Run** `npx vitest run src/remote` — Expected: PASS (core tests use literal `version: 1` only in `handleMessage`, which does not check it).
- [ ] **Step 5: Commit** `feat(remote): protocol version 2`.

### Task 4: Stop acting once the room is not playing

**Files:**
- Modify: `src/remote/session.ts` (`dispatch`), `src/pages/Play.tsx` (`remoteBlocked`)
- Test: `src/remote/session.test.ts`, `src/pages/Play.remote.test.tsx`

- [ ] **Step 1: Failing session test**: `'sends nothing once the room has finished'` — `startedPair(scriptedDice(6,3,...))`; count `act` frames through a wrapping transport for White; `await lb.host.cancel(lb.blackToken); await lb.flush();` then `white.dispatch({ type: 'roll' })` and `{ type: 'movement', ... }`; `await lb.flush()`; expect the count unchanged and `white.getConnection().roomStatus` `'finished'`. Second test: `'sends nothing after the match has been played out'` — resign/accept to match-over through sessions (as in `Play.remote.test.tsx` "keeps exactly one finished row"), then dispatch `next-game` from White: no `act` frame.
- [ ] **Step 2: Run** `npx vitest run src/remote/session.test.ts` — Expected: FAIL (frames sent).
- [ ] **Step 3: Implement**: in `dispatch`, `if (!match || connection.roomStatus !== 'playing') return;`.
- [ ] **Step 4: Failing Play test** in `Play.remote.test.tsx`: `'a forfeited room leaves the board and the roll button inert and sends nothing more'` — render White seated in a timed room (use the `renderSeated` helper with `moveSeconds` via `createLoopback({ length, moveSeconds: 15 })`; mirror `Play.remote.clock.test.tsx` which already renders with a clock: reuse its `renderSeated`), set auto-roll `always` in localStorage, forfeit via `clock.now += 15_000 + MOVE_GRACE_MS; await loop.host.tick()`, settle, then assert: `sent` contains no `"type":"act"` frame after the forfeit snapshot, every `.play-button` inside `.play-side` (if present) is disabled, and the board origins are not buttons/enabled (`screen.queryAllByRole('button', { name: /^Move from/ })` is empty). Put this test in `Play.remote.clock.test.tsx` next to `running out of time`.
- [ ] **Step 5: Run** — Expected: FAIL only if controls are enabled; if it already passes because `humanTurn` covers it, keep the test (it pins the behaviour) and note the ruling in the ledger.
- [ ] **Step 6: Implement**: `const remoteBlocked = seated != null && (seated.connection.status !== 'open' || seated.connection.roomStatus !== 'playing');`
- [ ] **Step 7: Run** `npx vitest run src/remote src/pages/Play.remote*.tsx` — Expected: PASS.
- [ ] **Step 8: Commit** `fix(remote): a session sends nothing once the room is not playing`.

### Task 5: Finish race is vs-computer only again

**Files:**
- Modify: `src/pages/Play.tsx` (`autopilotPlayer`, `autopilotAvailable`, drop the `remoteBlocked` → `autopilot.stop()` effect), `src/pages/Play.remote.race.test.tsx` (delete the `Finish race in a remote game` block, keep auto-roll tests; header comment), `docs/superpowers/specs/2026-11-17-remote-play-design.md` (no change needed; non-goal already stated)
- Test: `src/pages/Play.remote.race.test.tsx`

- [ ] **Step 1: Failing test**: replace the `Finish race in a remote game` describe with one test `'Finish race is not offered in a remote game, even in a race'` — `await renderRace('white', 'white'); expect(finishRace()).toBeNull();`.
- [ ] **Step 2: Run** `npx vitest run src/pages/Play.remote.race.test.tsx` — Expected: FAIL (button present).
- [ ] **Step 3: Implement**: `const autopilotPlayer: Player | null = vsComputer ? 'white' : null;` `const autopilotAvailable = vsComputer && match != null && phase !== 'game-over' && phase !== 'match-over' && isRace(board);` remove the `useEffect` that stops the autopilot on `remoteBlocked`; fix the comments to say the autopilot is vs-computer only (spec non-goal).
- [ ] **Step 4: Run** `npx vitest run src/pages/Play.remote.race.test.tsx src/pages/Play.autopilot.test.tsx` — Expected: PASS.
- [ ] **Step 5: Commit** `fix(play): Finish race stays a vs-computer convenience; gone from remote games`.

### Task 6: No "Return to online match" for a seat this device does not hold

**Files:**
- Modify: `src/pages/Play.tsx` (`resumeCandidate`)
- Test: `src/pages/Play.remote.test.tsx` (`resuming and expiry` block)

- [ ] **Step 1: Failing tests**: `'the resume prompt skips an online match whose seat this device no longer holds'` — `storage.put(remoteRow('abc123'))` with no seat written; `renderPage(storage)`; `expect(await screen.findByRole('button', { name: 'Player vs computer' }))`; `expect(screen.queryByText(/An online match is waiting/)).toBeNull()`. `'… and offers the next match that can be resumed'` — also put an older local in-progress row (build with `snapshotMatch` from `startMatch` as other tests in this file do, `config: { mode: 'computer', difficulty: 'beginner', length: 1 }`), expect `Resume match` offered. The existing `'the resume prompt sends a remote row back to its room URL'` test must write a seat first: `writeSeat('abc123', { side: 'white', token: 'ab'.repeat(16) })`.
- [ ] **Step 2: Run** — Expected: FAIL (prompt shown).
- [ ] **Step 3: Implement**: `const resumeCandidate = persistence.resumable.find((row) => row.config.mode !== 'remote' || (typeof row.config.roomId === 'string' && readSeat(row.config.roomId) !== null)) ?? null;` (import `readSeat`).
- [ ] **Step 4: Run** `npx vitest run src/pages/Play.remote.test.tsx` — Expected: PASS.
- [ ] **Step 5: Commit** `fix(play): offer a return only to online matches this device still holds a seat in`.

### Task 7: Name hygiene

**Files:**
- Modify: `src/remote/names.ts`, `src/pages/play/PlayHud.tsx` (`<bdi>` around names; `nameOf` exported for the page), `src/pages/play/OnlineGames.tsx` (`<bdi>` around opponent names), `src/pages/play/playFormat.ts` (`statusText` takes optional `names?: PlayerNames`), `src/pages/Play.tsx` (pass `seated?.connection.names`, match-over title via names), `src/play/board.css` (`.chip-name` max-width + ellipsis)
- Test: `src/remote/names.test.ts`, `src/pages/play/playFormat.test.ts`, `src/pages/Play.remote.clock.test.tsx` (`names in the HUD`)

- [ ] **Step 1: Failing tests** in names.test.ts:

```ts
it.each([
  ['bidi override', 'Al‮ice', 'Alice'],
  ['zero-width space', 'Al​ice', 'Alice'],
  ['soft hyphen', 'Al­ice', 'Alice'],
])('strips a %s', (_l, raw, expected) => expect(sanitizeName(raw)).toBe(expected));
it('keeps emoji sequences joined with ZWJ', () => expect(sanitizeName('👨‍👩‍👧')).toBe('👨‍👩‍👧'));
it('rejects a name made only of invisible characters', () => expect(sanitizeName('​​')).toBeNull());
it('cuts on code points, never inside a surrogate pair', () => {
  const name = '😀'.repeat(MAX_NAME_LENGTH + 3);
  expect(sanitizeName(name)).toBe('😀'.repeat(MAX_NAME_LENGTH));
});
```
playFormat.test.ts: `statusText(preRollMatch, false, 'remote', { white: 'Alice', black: null })` is `'Alice to roll.'`; without names it stays `'White to roll.'`.
Play.remote.clock.test.tsx `names in the HUD`: the chip name element is a `bdi` (`document.querySelectorAll('.chip-name bdi')` has length 2 with the names).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `sanitizeName`: filter `(code >= 0x20 && code !== 0x7f && !/\p{Cf}/u.test(char)) || code === 0x200d`, then `.join('')`, collapse whitespace, trim, `Array.from(...).slice(0, MAX_NAME_LENGTH).join('')`, trim. Note `\s` already collapses U+FEFF? No: handle via Cf. `statusText(match, thinking, mode, names?)` uses `const who = (p: Player) => names?.[p] ?? playerName(p)` everywhere it printed `playerName(...)`. PlayHud: `<span className="chip-name"><bdi>{nameOf('white')}</bdi></span>`. OnlineGames: wrap `opponentName(...)` output in `<bdi>` inside the match label. CSS: `.chip-name { max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }` and in the `640px` media block `max-width: 6rem`. Play.tsx: `statusText(match ?? null, thinking, setup.mode, seated?.connection.names)`; match-over title `{(seated?.connection.names[winner] ?? playerName(winner))} wins the match …`.
- [ ] **Step 4: Run** `npx vitest run src/remote/names.test.ts src/pages/play src/pages/Play.remote.clock.test.tsx src/pages/Play.remote.games.test.tsx` — Expected: PASS.
- [ ] **Step 5: Commit** `fix(remote): strip invisible characters from names, cut on code points, isolate bidi, name the mover`.

### Task 8: Games list: forbidden cancel and duplicate checks

**Files:**
- Modify: `src/pages/play/OnlineGames.tsx`
- Test: `src/pages/Play.remote.games.test.tsx`

- [ ] **Step 1: Failing tests**: `'a cancel the server refuses says the seat is gone and offers Remove'` — `api.cancelRoom` resolves `'forbidden'`; after confirm, text `'This device no longer holds a seat in this game'` shows, `Remove` is offered, `readSeat(roomId)` is still set until Remove is clicked. `'does not check a room twice while a check is in flight'` — `api.getRoom` returns a pending promise; fire two `visibilitychange` events; `expect(api.getRoom).toHaveBeenCalledTimes(1)`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**: `Checked` gains `{ kind: 'no-seat' }`; `describeGame` returns `{ text: 'This device no longer holds a seat in this game', live: false, yours: false }` for it; `cancel` sets it on `'forbidden'` instead of `forget`; `check` keeps a `useRef(new Set<string>())` of in-flight ids and skips those.
- [ ] **Step 4: Run** `npx vitest run src/pages/Play.remote.games.test.tsx` — Expected: PASS.
- [ ] **Step 5: Commit** `fix(play): a refused cancel says so; no duplicate room checks`.

### Task 9: Docs

**Files:**
- Modify: `docs/superpowers/specs/2026-11-17-remote-play-design.md` (cost rules and per-match table; a "Move clock" paragraph under the room section), `GLOSSARY.md` ("Move clock" entry), `docs/superpowers/plans/2026-11-17-remote-play.md` (Global Constraints line on `setAlarm`)

- [ ] **Step 1: Edit** the cost rules: "Set the alarm on room creation, on join, whenever an accepted action moves the turn deadline (timed rooms: once per turn change, never per movement), on match end or cancel, and from the alarm handler. Never on hello, resync, presence changes, rejected actions or refused cancels." Per-match table: rows written "one `put` per accepted action plus one `setAlarm` per turn change in a timed room, about 2,200" and "about 45" matches per day; binding-constraint paragraph updated to "roughly 45".
- [ ] **Step 2: Add** GLOSSARY "Move clock": "The per-turn allowance in a remote game (15 to 120 seconds, or none), chosen by the host when creating the room and timed by the room. The player on the move sees their own countdown; the other player does not. When it runs out (after a one-second grace for network delay) the player on the move forfeits the match. _Avoid_: timer, time control."
- [ ] **Step 3: Run** `npm run lint` — Expected: PASS. **Commit** `docs(remote): alarm rule, cost table and Move clock`.

### Task 10: Shared fake room API for tests

**Files:**
- Create: `src/test/remoteApi.ts` exporting `fakeApi(): RemoteApi` (the identical helper from `Play.remote.test.tsx`, `Play.remote.race.test.tsx`, `Play.remote.clock.test.tsx`, `Play.remote.games.test.tsx`)
- Modify: those four tests to import it (keep any local override pattern they use).

- [ ] **Step 1: Create** the helper, replace the four copies.
- [ ] **Step 2: Run** `npx vitest run src/pages/Play.remote*.tsx && npm run lint && npx tsc -b` — Expected: PASS. **Commit** `test(remote): one fake room API helper`.
