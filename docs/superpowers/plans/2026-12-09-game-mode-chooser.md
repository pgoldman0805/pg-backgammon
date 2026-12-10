# Game Mode Chooser Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the one-screen Play setup card with a two-step flow: a game mode chooser (three equal buttons), then a setup step showing only that mode's options and one Start button; retire the word "hot-seat" from all user-facing text.

**Architecture:** The card markup leaves `src/pages/Play.tsx` for a new presentational `SetupCard` component driven by a `step` state (`'choose' | 'setup'`) and the existing `PlaySetup`. `Play.tsx` keeps the behaviour (`start`, `createOnlineGame`, `resume`) and passes callbacks. Wording for modes is centralised in `playFormat.ts`. Stored mode ids are unchanged.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library (jsdom), Playwright, Biome.

**Spec:** `docs/superpowers/specs/2026-12-09-game-mode-chooser-design.md`

## Global Constraints

- Chooser labels, exact and in this order: `Player vs computer`, `Player vs player (over the board)`, `Player vs player (remote)`.
- Start button label: `Start match` for computer and over the board; `Create online game` for remote.
- Back control label: `Change mode`. Match-over dialog offers `New match` (primary) and `Change mode` (quiet).
- Stored `MatchConfig.mode` values stay `'computer' | 'hotseat' | 'remote' | 'imported'`. No storage migration.
- The string `hot-seat` / `Hot-seat` / `hotseat` must not appear in any rendered user-facing text (code identifiers and stored ids are fine).
- Replacement phrase in prose: `over the board`; saved-match names: `N-point match over the board`, `Money session over the board`.
- Difficulty picker, Tutor switch and `EngineNote` render only when the chosen mode is `computer`.
- Remote step under game type `money`: hide name and clock fields, show `Online play is match play only.`, disable Start.
- Button CSS: `.play-button` base with variants `--primary`, `--quiet`, and new `--mode`; `.play-button--online` removed.
- The chooser always renders first when there is no match and no `roomId`; the remembered mode never skips it.
- `/play/:roomId` behaviour unchanged.

## Review Focus

1. Game type `money` chosen in step 2 for computer, then `Change mode` → remote: Start must be disabled with the hint, not create a room. (Test in Task 2.)
2. `Change mode` must keep length, game type and difficulty as set. (Test in Task 2.)
3. A resumable local match: the resume prompt shows above the chooser and `Resume match` still resumes without passing through step 2. (Test in Task 3.)
4. Match-over `Change mode` must clear the finished match and show the chooser without starting a new match or leaving an engine opponent thinking. (Test in Task 3.)
5. Remote `Create online game` failure keeps the user on step 2 with the error note. (Test in Task 3.)

---

### Task 1: Mode wording in one place

**Files:**
- Modify: `src/pages/play/playFormat.ts`
- Modify: `src/pages/analyze/reviewFormat.ts:42-53`
- Modify: `src/pages/Progress.tsx:623`
- Modify: `GLOSSARY.md` (Remote match entry and add an "Over the board" entry)
- Modify: `.scratch/backgammon-platform/spec.md:125` (replace "hot-seat remains incidental" with "over-the-board play remains incidental")
- Test: `src/pages/play/playFormat.test.ts`, `src/pages/analyze/reviewFormat.test.ts` (create if absent), `src/pages/Analyze.test.tsx:123`, `src/pages/Progress.test.tsx` (if it asserts the empty-state copy)

**Interfaces:**
- Produces: `export const MODE_LABEL: Readonly<Record<PlayMode, string>>` = `{ computer: 'Player vs computer', hotseat: 'Player vs player (over the board)', remote: 'Player vs player (remote)' }` and `export const START_LABEL: Readonly<Record<PlayMode, string>>` = `{ computer: 'Start match', hotseat: 'Start match', remote: 'Create online game' }` in `playFormat.ts`.

- [ ] **Step 1: Write failing tests in `playFormat.test.ts`**

```ts
describe('MODE_LABEL', () => {
  it('names the three modes for the chooser', () => {
    expect(MODE_LABEL.computer).toBe('Player vs computer');
    expect(MODE_LABEL.hotseat).toBe('Player vs player (over the board)');
    expect(MODE_LABEL.remote).toBe('Player vs player (remote)');
  });
});

describe('storedMatchName', () => {
  it('names an over-the-board match without jargon', () => {
    expect(storedMatchName(stored({ mode: 'hotseat', length: 5 }))).toBe('5-point match over the board');
    expect(storedMatchName(stored({ mode: 'hotseat', length: 0, gameType: 'money' }))).toBe('Money session over the board');
  });
});
```
(`stored(config)` builds a `StoredMatch` the way the existing remote test in this file does.)

- [ ] **Step 2: Run to verify failure** — `npx vitest run src/pages/play/playFormat.test.ts`; expect failures on `MODE_LABEL` undefined and the two names.

- [ ] **Step 3: Implement** `MODE_LABEL`, `START_LABEL`, and change the three `hot-seat` strings in `storedMatchName`. In `reviewFormat.ts` `matchName` return `` `${length} match over the board` `` for `hotseat` and update its doc comment. In `Progress.tsx` change "hot-seat matches" to "over-the-board matches". Update `Analyze.test.tsx:123` regex to `/5-point match over the board, last played .*2026/` and any other test asserting the old name. GLOSSARY: add

```
**Over the board**:
A match between two people sharing one device, taking turns at the same screen. Mode `hotseat` in storage (the former name); the UI says "Player vs player (over the board)".
_Avoid_: Hot-seat, local multiplayer
```
and change the Remote match entry's "beside `computer` and `hotseat`" to "beside `computer` and `hotseat` (over the board)".

- [ ] **Step 4: Run** `npx vitest run src/pages/play src/pages/analyze src/pages/Analyze.test.tsx src/pages/Progress.test.tsx` — PASS.

- [ ] **Step 5: Commit** `feat(play): name modes for the chooser; retire "hot-seat" from user-facing text`

---

### Task 2: `SetupCard` component and button styles

**Files:**
- Create: `src/pages/play/SetupCard.tsx`
- Create: `src/pages/play/SetupCard.test.tsx`
- Modify: `src/play/board.css` (remove `.play-button--online` block at ~1288-1300 and `.online-block`/`.setup-or` at ~1489-1507 if no longer used; add `.play-button--mode`, `.mode-list`, `.setup-step-head`)

**Interfaces:**
- Consumes: `PlaySetup`, `PlayMode`, `GameType`, `MODE_LABEL`, `START_LABEL` from `playFormat.ts`; `DifficultyPicker`, `LengthPicker`, `GameTypePicker`, `SettingSwitch`, `EngineNote`, `MONEY_HINT`, `TUTOR_HINT` from `PlaySetup.tsx`; `NameField`, `MoveTimerField` from `OnlineFields.tsx`.
- Produces:

```ts
export type SetupStep = 'choose' | 'setup';

export interface SetupCardProps {
  readonly step: SetupStep;
  readonly setup: PlaySetup;
  readonly onChooseMode: (mode: PlayMode) => void;   // sets setup.mode and step 'setup'
  readonly onChangeMode: () => void;                 // step 'choose'
  readonly onChangeSetup: (patch: Partial<PlaySetup>) => void;
  readonly onStart: () => void;                      // Start match / Create online game
  readonly starting: boolean;                        // remote: room being created
  readonly startError: boolean;                      // remote: creation failed
  readonly tutorOn: boolean;
  readonly onTutorChange: (on: boolean) => void;
  readonly playerName: string;
  readonly onPlayerNameChange: (name: string) => void;
  readonly moveSeconds: number;
  readonly onMoveSecondsChange: (seconds: number) => void;
  readonly engineStatus: EngineStatus;
  readonly opponentError: string | null;
  readonly onRetryEngine: () => void;
  /** Rendered above the title: OnlineGames list and resume prompt. */
  readonly children?: ReactNode;
}
export function SetupCard(props: SetupCardProps): JSX.Element
```
(`EngineStatus` is whatever type `EngineNote`'s `status` prop already takes.)

Render rules:
- Wrapper: `<div className="play-banner"><div className="setup-card">…</div></div>` (same classes as today so layout CSS applies).
- `step === 'choose'`: `{children}`, `<p className="setup-title">Play backgammon</p>`, `<div className="mode-list">` with three `<button type="button" className="play-button play-button--mode">` in the constrained order, then the Settings `<Link className="setup-settings-link" to="/settings">Board style, auto-play and more in Settings</Link>`.
- `step === 'setup'`: `<div className="setup-step-head"><p className="setup-title">{MODE_LABEL[mode]}</p><button className="play-button play-button--quiet">Change mode</button></div>`, then `GameTypePicker` + (`LengthPicker` or the `MONEY_HINT` paragraph), then per mode: computer → `DifficultyPicker`, `<div className="setting-switches"><SettingSwitch label="Tutor mode" …/></div>`, `EngineNote`; hotseat → nothing; remote → if money: `<p className="setting-switch-hint">Online play is match play only.</p>`, else `<div className="online-options"><NameField/><MoveTimerField/></div>`. Then `<button className="play-button play-button--primary" disabled={starting || (mode==='remote' && gameType==='money')}>{START_LABEL[mode]}</button>`, then if `startError` the existing `<p className="dialog-note" role="alert">Couldn't create the game. Check your connection and try again.</p>`, then the Settings link.

CSS to add:
```css
.mode-list { display: flex; flex-direction: column; align-items: stretch; gap: 0.6rem; width: 100%; }
.play-button--mode { padding: 0.85rem 1.5rem; font-size: 1.05rem; border-color: var(--ink-muted); background: transparent; color: var(--ink); text-align: center; }
.play-button--mode:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.setup-step-head { display: flex; flex-direction: column; align-items: center; gap: 0.2rem; }
```

- [ ] **Step 1: Write failing tests in `SetupCard.test.tsx`** (render inside `MemoryRouter`; a `renderCard(overrides)` helper supplies no-op callbacks and `setup = { mode: 'computer', difficulty: 'casual', length: 7, gameType: 'match' }`):

```ts
it('shows the three modes in order and nothing else on the chooser', () => {
  renderCard({ step: 'choose' });
  const names = screen.getAllByRole('button').map((b) => b.textContent);
  expect(names).toEqual(['Player vs computer', 'Player vs player (over the board)', 'Player vs player (remote)']);
  expect(screen.queryByRole('radio', { name: 'Beginner' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: 'Match length' })).toBeNull();
});
it('reports the chosen mode', () => { /* click second button → onChooseMode('hotseat') */ });
it('shows difficulty and tutor only for the computer', () => {
  renderCard({ step: 'setup', setup: { ...base, mode: 'computer' } });
  expect(screen.getByRole('radio', { name: 'Beginner' })).toBeInTheDocument();
  expect(screen.getByRole('switch', { name: 'Tutor mode' })).toBeInTheDocument();
  cleanup();
  renderCard({ step: 'setup', setup: { ...base, mode: 'hotseat' } });
  expect(screen.queryByRole('radio', { name: 'Beginner' })).toBeNull();
  expect(screen.queryByRole('switch', { name: 'Tutor mode' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Start match' })).toBeEnabled();
});
it('labels the remote start and disables it under money with the hint', () => {
  renderCard({ step: 'setup', setup: { ...base, mode: 'remote', gameType: 'money' } });
  expect(screen.getByRole('button', { name: 'Create online game' })).toBeDisabled();
  expect(screen.getByText('Online play is match play only.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Your name')).toBeNull();   // use NameField's actual label
});
it('Change mode calls back without touching setup', () => { /* click → onChangeMode called once, onChangeSetup never */ });
it('never renders the word hot-seat', () => {
  for (const mode of ['computer', 'hotseat', 'remote'] as const) {
    renderCard({ step: 'setup', setup: { ...base, mode } });
    expect(document.body.textContent).not.toMatch(/hot-?seat/i);
    cleanup();
  }
});
```

- [ ] **Step 2: Run** `npx vitest run src/pages/play/SetupCard.test.tsx` — FAIL (module not found).
- [ ] **Step 3: Implement** `SetupCard.tsx` and the CSS per the render rules above.
- [ ] **Step 4: Run** the same test file — PASS. Run `npm run lint` — clean.
- [ ] **Step 5: Commit** `feat(play): SetupCard with a mode chooser step and one start button`

---

### Task 3: Wire the card into Play and update Play tests

**Files:**
- Modify: `src/pages/Play.tsx` (remove `startButtons`, `onlineBlock`, `setupCard`, `sharedPickers`/`setupPickers` as render helpers; add `step` state; match-over dialog buttons)
- Create: `src/test/setupCard.ts` (test helper)
- Modify tests: `src/pages/Play.test.tsx`, `Play.dialogs.test.tsx`, `Play.declutter.test.tsx`, `Play.autopilot.test.tsx`, `Play.remote.test.tsx`, `Play.remote.clock.test.tsx`, `src/App.test.tsx` (every `getByRole('button', { name: 'Play as White' | 'Hot-seat match' | 'Play a friend online' })`)

**Interfaces:**
- Consumes: `SetupCard`, `SetupStep` from Task 2.
- Produces (test helper):

```ts
// src/test/setupCard.ts
import { fireEvent, screen } from '@testing-library/react';
import type { PlayMode } from '../pages/play/playFormat';
import { MODE_LABEL, START_LABEL } from '../pages/play/playFormat';
/** Click the chooser button for `mode`, leaving the setup step open. */
export function chooseMode(mode: PlayMode): void
/** chooseMode then Start. Synchronous: fireEvent, so it works in both fireEvent and userEvent tests. */
export function startMatch(mode: PlayMode): void
```

Play wiring:
- `const [step, setStep] = useState<SetupStep>('choose')`.
- `onChooseMode(mode)`: `setSetup(c => ({...c, mode})); setStep('setup')`.
- `onChangeMode`: `setStep('choose')`.
- `onStart`: `setup.mode === 'remote' ? void createOnlineGame() : start(setup.mode)`. `start(mode)` no longer needs the mode argument from the button; keep the signature and pass `setup.mode`.
- Render `{!match && !roomView && <SetupCard …>{<OnlineGames api={remote.api} />}{resumePrompt}</SetupCard>}` in place of the `setupCard(...)` call.
- Match-over dialog (`matchOverCard`): replace `{setup.mode !== 'remote' && setupPickers}{setup.mode !== 'remote' && startButtons('New match', setup.mode)}` with: for non-remote, `GameTypePicker`+`LengthPicker`/hint, `DifficultyPicker` only if `setup.mode === 'computer'`, then `<button className="play-button play-button--primary" onClick={() => start(setup.mode)}>New match</button>` and `<button className="play-button play-button--quiet" onClick={changeModeAfterMatch}>Change mode</button>` where `changeModeAfterMatch` = `setStore(createPlayStore()); setStep('choose')`. Remote keeps its `Back to Play` link.
- Remove the `play-button--online` class usage (gone with `onlineBlock`).

- [ ] **Step 1: Write the helper and failing Play tests.** In `Play.test.tsx` replace the "offers difficulties…" assertions on `Play as White`/`Hot-seat match` with:

```ts
it('opens on the mode chooser and shows difficulty only after choosing the computer', () => {
  renderPlay({ dice: scriptedDice(6, 3) });
  expect(screen.getByRole('button', { name: 'Player vs computer' })).toBeInTheDocument();
  expect(screen.queryByRole('radio', { name: 'Beginner' })).toBeNull();
  chooseMode('computer');
  expect(screen.getByRole('radio', { name: 'Beginner' })).toBeChecked();
  expect(screen.getByRole('button', { name: 'Start match' })).toBeInTheDocument();
});
it('keeps the match length across Change mode', () => {
  renderPlay({ dice: scriptedDice(6, 3) });
  chooseMode('computer');
  fireEvent.change(screen.getByRole('combobox', { name: 'Match length' }), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Change mode' }));
  chooseMode('hotseat');
  expect(screen.getByRole('combobox', { name: 'Match length' })).toHaveValue('5');
});
it('offers Resume above the chooser and resumes without a setup step', async () => { /* seed a resumable row the way the existing resume test does; expect 'Resume match' and the chooser both present; click Resume; expect match in store */ });
it('Change mode after a match clears it and returns to the chooser', () => {
  const store = renderHotSeat({ match: matchOverState() });   // reuse the existing match-over fixture in this file
  fireEvent.click(screen.getByRole('button', { name: 'Change mode' }));
  expect(store.getState().match).toBeNull();               // or the new store via screen: the chooser is visible
  expect(screen.getByRole('button', { name: 'Player vs computer' })).toBeInTheDocument();
});
```
In `Play.remote.test.tsx` the create test: `chooseMode('remote')` then click `Create online game`; add `it('a failed create stays on the setup step with the error note')` asserting the alert text and that `Create online game` is still present. Replace every other `Play as White` click with `startMatch('computer')`, `Hot-seat match` with `startMatch('hotseat')`, and `Play a friend online` with `chooseMode('remote')` + click `Create online game`.

- [ ] **Step 2: Run** `npx vitest run src/pages src/App.test.tsx` — FAIL on the new chooser tests.
- [ ] **Step 3: Implement** the wiring above; delete the dead render helpers from `Play.tsx`.
- [ ] **Step 4: Run** `npm test` — all PASS; `npm run lint` clean; `npx tsc -b` clean.
- [ ] **Step 5: Commit** `feat(play): two-step setup — choose a mode, then set it up`

---

### Task 4: Playwright helpers and specs

**Files:**
- Modify: `e2e/helpers.ts` (`startComputerMatch`), `e2e/golden-path.spec.ts:25`, `e2e/pwa.spec.ts:108`, `e2e/audit.spec.ts:345-350, 509-512`, `e2e/remote.spec.ts:31`, `e2e/remote-journeys.spec.ts:64`

**Interfaces:**
- Produces in `e2e/helpers.ts`:
```ts
export type ModeLabel = 'Player vs computer' | 'Player vs player (over the board)' | 'Player vs player (remote)';
export async function chooseMode(page: Page, mode: ModeLabel): Promise<void>  // clicks the chooser button
```
- `startComputerMatch` calls `chooseMode(page, 'Player vs computer')` first, then sets difficulty, length, tutor as today, then clicks `Start match`.
- `audit.spec.ts:348` asserts the chooser instead: `page.getByRole('button', { name: 'Player vs computer' })`. The hot-seat section (`:510-512`): `chooseMode(page, 'Player vs player (over the board)')`, select length, click `Start match`.
- `pwa.spec.ts:108` asserts `Player vs computer` is visible.
- Remote specs: `chooseMode(page, 'Player vs player (remote)')` then click `Create online game`. Where a spec fills the name or clock first, it does so after choosing the mode.

- [ ] **Step 1: Edit the helpers and specs.**
- [ ] **Step 2: Run** `npm run e2e` (smoke) — PASS. `npm run e2e:pwa` — PASS. `npm run e2e:remote` — PASS (needs the Worker; the project's webServer config already starts what it needs, as it did for the previous branch).
- [ ] **Step 3: Commit** `test(e2e): drive the mode chooser`

---

### Task 5: Verify, push, deploy

- [ ] **Step 1:** `npx tsc -b && npm run lint && npm test && npm run test:worker` — all clean. Also run `npm run e2e:audit` once if time allows (it is long; failures there that are unrelated to the setup card are not this plan's).
- [ ] **Step 2:** `git push -u origin game-mode-chooser`.
- [ ] **Step 3:** `npm run deploy` (builds and publishes the Worker with the SPA assets). Record the version id it prints.
- [ ] **Step 4:** Report: live URL, version id, note that `main` is not updated and what the rollback command is (`npx wrangler rollback`).
