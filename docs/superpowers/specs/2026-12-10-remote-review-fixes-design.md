# Remote play review fixes: design

Date: 2026-12-10. Status: approved in conversation (the owner picked "remove Finish race in remote games"; the rest of the list was presented and not contested).

## Intent

The remote-play follow-ups (move clock, names, forfeit, cancel, games list, Finish race in remote) shipped from the `remote-play` branch and were reviewed afterwards. The review found three critical defects and a tail of important and minor ones. This fixes every finding in one branch, without changing what the feature does for a player except where the finding is the behaviour itself.

## Findings and what changes

1. **The Durable Object writes a row on every message.** `worker/room.ts` calls `setAlarm` after every WebSocket frame and after every cancel request, including hello, resync, rejected actions and forbidden cancels. Each `setAlarm` is a billed row write, so a timed match costs about double what the cost analysis budgeted and a hostile client can burn the daily free quota with resyncs.
   *Change:* the room core gains a pure `alarmAfter(before, after): number | null` that returns the new wake time only when the room's `deadline` or `status` changed. `room.ts` re-arms from that on messages, joins and cancels; the alarm handler still re-arms itself unconditionally (it has just fired). The design doc's cost rules and per-match table are corrected: the alarm moves once per turn change in a timed room, never per message.

2. **The client keeps acting after the room has ended.** After a forfeit or cancel the match state still says "pre-roll", so the auto-roll effect, the "Always" auto-roll preference and the race autopilot keep dispatching `roll`, and every one bounces off the room as `not-playing` and triggers a `resync`: a write-free but endless loop that also keeps the page busy. The board also stays clickable because `remoteBlocked` only looked at the socket.
   *Change:* `session.dispatch` sends nothing unless the room status is `playing`. `remoteBlocked` on the Play page also covers a room that is not playing, so every control that already honours it goes quiet after a forfeit or cancel.

3. **Finish race in a remote game.** It ran the full-strength engine on a human opponent's game without telling them, which the remote-play design lists as a non-goal, and it paced itself on a fixed delay rather than on the room's broadcast, so it stalled on ordinary latency.
   *Change:* removed from remote play. The autopilot and its button are back to vs-computer only, exactly as the remote-play design said. The alternatives (keep it with an opponent-visible indicator and an ADR, or a plain non-engine bear-off rule) were offered and declined.

4. **Protocol version.** Old cached clients (`PROTOCOL_VERSION` 1) do not know the clock, names or forfeit fields; in a timed room they would silently time out.
   *Change:* bump to 2. A version-1 hello is closed with `CLOSE_VERSION` and the client shows "Please reload to get the latest version".

5. **No grace on the move clock.** A move sent with a second to spare could be forfeited by network latency.
   *Change:* `MOVE_GRACE_MS = 1000`. The server forfeits at `deadline + grace`; the alarm wakes at `deadline + grace`; `msLeft` still counts to the visible deadline, so the clock reads 0:00 for the last second rather than lying about the allowance.

6. **"Return to online match" for a room this device no longer holds.** After Leave, Remove or Cancel the seat is cleared but the local IndexedDB row stays in progress, so the setup card keeps offering a return to a room the device cannot open.
   *Change:* the resume prompt skips a remote row whose seat this device does not hold and falls through to the next resumable row. Rows are kept (they are reviewable in Analyze and deletable with Discard); nothing is marked finished behind the user's back.

7. **Cancel route writes on refusal.** Covered by 1: a 403 or 409 cancel changes nothing, so no alarm is written.

8. **Names.** `sanitizeName` let through bidi overrides and zero-width characters, cut the name in UTF-16 units (splitting a surrogate pair), and the chips had no width cap.
   *Change:* strip `\p{Cc}` and `\p{Cf}` except the zero-width joiner (U+200D, which emoji sequences need), cut on code points, render names inside `<bdi>`, cap `.chip-name` width with an ellipsis. The status line and the match-over title use the player's name when the room knows one.

9. **Games list.** A cancel the server refuses as forbidden was treated as a success; a visibility flip refetched every room even with a check already in flight.
   *Change:* a forbidden cancel shows "This device no longer holds a seat in this game" with Remove, and leaves the seat until the user removes it; checks in flight are not duplicated.

10. **Vocabulary.** `GLOSSARY.md` gains "Move clock" (the per-turn allowance, server-timed, with the grace).

Left as is, with reasons: the alarm handler needs no `try/finally` re-arm because Durable Objects retry a throwing alarm handler; the sticky side column and safe-area padding were addressed in the UI pass (0b13081); the rate-limiting rule on `POST /api/rooms` is a Cloudflare dashboard setting and is listed for the owner.

## Approaches considered for finding 3

- Remove Finish race from remote play (chosen): restores the design's non-goal, deletes the stall instead of fixing it, no new UI.
- Keep it with an opponent-visible "autopilot" indicator, broadcast-aware pacing and an ADR: honest but adds protocol surface and a second pacing path.
- A plain non-engine bear-off rule: no engine, but a new rules module for a convenience.

## Constraints

- One storage write per accepted action, no alarm per message (remote-play design, cost analysis).
- Protocol changes stay backward-compatible on the wire for the fields; the version bump is the compatibility mechanism.
- All tests test-first; the suites: `npm test`, `npm run test:worker`, `npm run lint`, `npx tsc -b`, `npm run types:worker`.
