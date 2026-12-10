/**
 * The auto-roll toggle in a remote game, and the absence of Finish race: the
 * race autopilot plays with the full-strength engine, which the remote-play
 * design keeps out of games against a human (a non-goal), so its button never
 * appears in a room, race or not.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createFakeEngine } from '../engine/fake';
import { AUTO_ROLL_KEY } from '../play/settings';
import type { RemoteApi } from '../remote/api';
import type { Side } from '../remote/protocol';
import type { RoomState } from '../remote/roomCore';
import { writeSeat } from '../remote/seats';
import type { TransportFactory } from '../remote/session';
import { createLoopback, type Loopback } from '../remote/testing/loopback';
import {
  createBoard,
  createGame,
  createMatch,
  type DiceRoll,
  type Player,
} from '../rules';
import { createMemoryStorage } from '../storage';
import { scriptedDice } from '../test/dice';
import { Play } from './Play';

const ROOM = 'loop';

beforeEach(() => {
  localStorage.clear();
});

function fakeApi(): RemoteApi {
  return {
    createRoom: vi.fn(() => Promise.reject(new Error('unused'))),
    getRoom: vi.fn(() => Promise.resolve(null)),
    joinRoom: vi.fn(() => Promise.resolve(null)),
    cancelRoom: vi.fn(() => Promise.resolve('cancelled' as const)),
  };
}

/** A pure no-contact race with `player` to move on `roll`. */
function raceRoom(
  base: RoomState,
  tokens: { white: string; black: string },
  player: Player,
  roll: DiceRoll,
): RoomState {
  return {
    ...base,
    seats: [
      { side: 'white', token: tokens.white },
      { side: 'black', token: tokens.black },
    ],
    status: 'playing',
    seq: 1,
    match: createMatch({
      length: 5,
      game: createGame({
        board: createBoard({
          white: { points: { 6: 5, 5: 5, 4: 5 } },
          black: { points: { 19: 5, 20: 5, 21: 5 } },
        }),
        player,
        roll,
      }),
    }),
  };
}

async function renderRace(side: Side, mover: Player) {
  const loop = createLoopback({ length: 5 }, scriptedDice(6, 3, 5, 2), {
    prepare: (room, tokens) => raceRoom(room, tokens, mover, [2, 1]),
  });
  writeSeat(ROOM, {
    side,
    token: side === 'white' ? loop.whiteToken : loop.blackToken,
  });
  let drop: () => void = () => {};
  const transport: TransportFactory = (url) => {
    const t = loop.transport()(url);
    let closed: (code: number) => void = () => {};
    const onClose = t.onClose.bind(t);
    t.onClose = (cb) => {
      closed = cb;
      onClose(cb);
    };
    drop = () => {
      t.close();
      closed(1006);
    };
    return t;
  };
  render(
    <MemoryRouter>
      <Play
        roomId={ROOM}
        remote={{ api: fakeApi(), transport, origin: 'http://test' }}
        engine={createFakeEngine()}
        storage={createMemoryStorage()}
        opponentStepMs={0}
      />
    </MemoryRouter>,
  );
  await settle(loop);
  return { loop, drop: () => drop() };
}

async function settle(loop: Loopback) {
  await act(async () => {
    await loop.flush();
  });
}

const finishRace = () => screen.queryByRole('button', { name: 'Finish race' });

describe('Finish race in a remote game', () => {
  it('is not offered, even in a pure race on my turn', async () => {
    await renderRace('white', 'white');
    expect(screen.getByRole('button', { name: 'Commit play' })).toBeDisabled();
    expect(finishRace()).toBeNull();
  });

  it('is not offered from a contact position either', async () => {
    const loop = createLoopback({ length: 5 }, scriptedDice(6, 3, 5, 2));
    await loop.join();
    writeSeat(ROOM, { side: 'white', token: loop.whiteToken });
    render(
      <MemoryRouter>
        <Play
          roomId={ROOM}
          remote={{
            api: fakeApi(),
            transport: loop.transport(),
            origin: 'http://test',
          }}
          engine={createFakeEngine()}
          storage={createMemoryStorage()}
          opponentStepMs={0}
        />
      </MemoryRouter>,
    );
    await settle(loop);
    expect(finishRace()).toBeNull();
  });
});

describe('Auto-roll in a remote game', () => {
  it('shows the auto-roll choice but not Tutor mode', async () => {
    await renderRace('white', 'white');
    expect(
      screen.getByRole('radiogroup', { name: 'Auto-roll' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Tutor mode')).toBeNull();
  });

  it('remembers the choice', async () => {
    await renderRace('white', 'white');
    fireEvent.click(screen.getByRole('radio', { name: 'Always' }));
    expect(localStorage.getItem(AUTO_ROLL_KEY)).toBe('always');
  });
});
