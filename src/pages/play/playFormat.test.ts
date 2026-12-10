/**
 * Tests for the Play page's pure helpers: which sides the local human
 * controls per play mode, and the setup rebuilt from a stored match config.
 */

import {
  commitMatchPlay,
  matchMovement,
  offerDouble,
  startMatch,
} from '../../rules';
import type { StoredMatch } from '../../storage';
import { scriptedDice } from '../../test/dice';
import {
  localSidesFor,
  MODE_LABEL,
  START_LABEL,
  setupFromConfig,
  statusText,
  storedMatchName,
} from './playFormat';

describe('MODE_LABEL', () => {
  it('names the three modes for the chooser', () => {
    expect(MODE_LABEL.computer).toBe('Player vs computer');
    expect(MODE_LABEL.hotseat).toBe('Player vs player (over the board)');
    expect(MODE_LABEL.remote).toBe('Player vs player (remote)');
  });

  it('labels the start button per mode', () => {
    expect(START_LABEL.computer).toBe('Start match');
    expect(START_LABEL.hotseat).toBe('Start match');
    expect(START_LABEL.remote).toBe('Create online game');
  });
});

describe('localSidesFor', () => {
  it.each([
    ['computer', null, ['white']],
    ['computer', 'black', ['white']],
    ['hotseat', null, ['white', 'black']],
    ['remote', 'white', ['white']],
    ['remote', 'black', ['black']],
    ['remote', null, []],
  ] as const)('%s with local side %s controls %j', (mode, side, expected) => {
    expect(localSidesFor(mode, side)).toEqual(expected);
  });
});

describe('setupFromConfig', () => {
  it('maps a remote config to remote mode', () => {
    expect(setupFromConfig({ mode: 'remote', length: 7 }).mode).toBe('remote');
  });

  it('collapses an imported match to computer', () => {
    expect(setupFromConfig({ mode: 'imported', length: 7 }).mode).toBe(
      'computer',
    );
  });
});

describe('storedMatchName', () => {
  it('names a remote match as played online', () => {
    const stored = { config: { mode: 'remote', length: 7 } } as StoredMatch;
    expect(storedMatchName(stored)).toBe('7-point match online');
  });

  it('names an over-the-board match without jargon', () => {
    const match = {
      config: { mode: 'hotseat', length: 5 },
    } as StoredMatch;
    expect(storedMatchName(match)).toBe('5-point match over the board');
    const money = {
      config: { mode: 'hotseat', length: 0, gameType: 'money' },
    } as unknown as StoredMatch;
    expect(storedMatchName(money)).toBe('Money session over the board');
  });
});

describe('statusText', () => {
  /** Black opens 3-1, then White doubles: Black is the one to respond. */
  function whiteDoubles() {
    let match = startMatch(7, scriptedDice(1, 3));
    match = matchMovement(match, 17, 3);
    match = matchMovement(match, 19, 1);
    return offerDouble(commitMatchPlay(match));
  }

  it('says Black is considering only against the computer', () => {
    const match = whiteDoubles();
    expect(statusText(match, false, 'computer')).toBe(
      'White doubles to 2. Black is considering…',
    );
    expect(statusText(match, false, 'hotseat')).toBe('White doubles to 2.');
    expect(statusText(match, false, 'remote')).toBe('White doubles to 2.');
  });

  it('uses the names a remote room knows, and the colours otherwise', () => {
    const match = whiteDoubles();
    const names = { white: 'Alice', black: null };
    expect(statusText(match, false, 'remote', names)).toBe(
      'Alice doubles to 2.',
    );
    const opening = startMatch(7, scriptedDice(1, 3));
    expect(statusText(opening, false, 'remote', names)).toBe(
      'Black to play 1 and 3.',
    );
    expect(
      statusText(opening, false, 'remote', { white: null, black: 'Bob' }),
    ).toBe('Bob to play 1 and 3.');
  });
});
