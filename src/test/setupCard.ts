/**
 * Drive the Play page's two-step setup card in tests: pick a game mode on
 * the chooser, then press its Start button. Synchronous (fireEvent), so it
 * slots into both fireEvent- and userEvent-driven tests.
 */

import { fireEvent, screen } from '@testing-library/react';
import {
  MODE_LABEL,
  type PlayMode,
  START_LABEL,
} from '../pages/play/playFormat';

/** Click the chooser button for `mode`, leaving the setup step open. */
export function chooseMode(mode: PlayMode): void {
  fireEvent.click(screen.getByRole('button', { name: MODE_LABEL[mode] }));
}

/** Click the setup step's Start button (the mode decides its label). */
export function clickStart(mode: PlayMode): void {
  fireEvent.click(screen.getByRole('button', { name: START_LABEL[mode] }));
}

/** chooseMode, then Start: a match of `mode` with the current pickers. */
export function startMatch(mode: PlayMode): void {
  chooseMode(mode);
  clickStart(mode);
}
