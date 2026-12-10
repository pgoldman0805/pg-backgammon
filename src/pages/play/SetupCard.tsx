/**
 * The setup card over the board, in two steps. Step one is the game mode
 * chooser: three equal buttons and nothing else. Step two shows only what the
 * chosen mode needs (match type and length for all; difficulty, Tutor and the
 * engine note for the computer; name and clock for a remote game) and one
 * Start button. Presentational: the Play page owns the state and the actions.
 */

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { EngineStatus } from '../../engine';
import { MoveTimerField, NameField } from './OnlineFields';
import {
  DifficultyPicker,
  EngineNote,
  GameTypePicker,
  LengthPicker,
  MONEY_HINT,
  SettingSwitch,
  TUTOR_HINT,
} from './PlaySetup';
import {
  MODE_LABEL,
  type PlayMode,
  type PlaySetup,
  START_LABEL,
} from './playFormat';

export type SetupStep = 'choose' | 'setup';

/** The chooser's order is the order people meet the modes. */
const MODES: readonly PlayMode[] = ['computer', 'hotseat', 'remote'];

export interface SetupCardProps {
  readonly step: SetupStep;
  readonly setup: PlaySetup;
  /** Sets the mode and moves to the setup step. */
  readonly onChooseMode: (mode: PlayMode) => void;
  /** Back to the chooser; the pickers keep their values. */
  readonly onChangeMode: () => void;
  readonly onChangeSetup: (patch: Partial<PlaySetup>) => void;
  /** Start match, or Create online game. */
  readonly onStart: () => void;
  /** Remote: a room is being created. */
  readonly starting: boolean;
  /** Remote: the last creation failed. */
  readonly startError: boolean;
  readonly tutorOn: boolean;
  readonly onTutorChange: (on: boolean) => void;
  readonly playerName: string;
  readonly onPlayerNameChange: (name: string) => void;
  readonly moveSeconds: number;
  readonly onMoveSecondsChange: (seconds: number) => void;
  readonly engineStatus: EngineStatus;
  readonly opponentError: string | null;
  readonly onRetryEngine: () => void;
  /** Rendered above the title on the chooser: online games, resume prompt. */
  readonly children?: ReactNode;
}

export function SetupCard(props: SetupCardProps) {
  return (
    <div className="play-banner">
      <div className="setup-card">
        {props.step === 'choose' ? (
          <Chooser {...props} />
        ) : (
          <Setup {...props} />
        )}
        {/* The preference controls live in Settings (ticket 25); one quiet
            pointer keeps them discoverable from here. */}
        <Link className="setup-settings-link" to="/settings">
          Board style, auto-play and more in Settings
        </Link>
      </div>
    </div>
  );
}

function Chooser({ children, onChooseMode }: SetupCardProps) {
  return (
    <>
      {children}
      <p className="setup-title">Play backgammon</p>
      <div className="mode-list">
        {MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            className="play-button play-button--mode"
            onClick={() => onChooseMode(mode)}
          >
            {MODE_LABEL[mode]}
          </button>
        ))}
      </div>
    </>
  );
}

function Setup({
  setup,
  onChangeMode,
  onChangeSetup,
  onStart,
  starting,
  startError,
  tutorOn,
  onTutorChange,
  playerName,
  onPlayerNameChange,
  moveSeconds,
  onMoveSecondsChange,
  engineStatus,
  opponentError,
  onRetryEngine,
}: SetupCardProps) {
  const money = setup.gameType === 'money';
  const remote = setup.mode === 'remote';
  const remoteBlocked = remote && money;
  // Creating a room is remote-only; its busy flag and error stay there.
  const busy = remote && starting;
  const showError = remote && startError;
  return (
    <>
      <div className="setup-step-head">
        <p className="setup-title">{MODE_LABEL[setup.mode]}</p>
        <button
          type="button"
          className="play-button play-button--quiet"
          onClick={onChangeMode}
        >
          Change mode
        </button>
      </div>
      <GameTypePicker
        value={setup.gameType ?? 'match'}
        onChange={(gameType) => onChangeSetup({ gameType })}
      />
      {money ? (
        <p className="setting-switch-hint">{MONEY_HINT}</p>
      ) : (
        <LengthPicker
          value={setup.length}
          onChange={(length) => onChangeSetup({ length })}
        />
      )}
      {setup.mode === 'computer' && (
        <>
          <DifficultyPicker
            value={setup.difficulty}
            onChange={(difficulty) => onChangeSetup({ difficulty })}
          />
          <div className="setting-switches">
            <SettingSwitch
              label="Tutor mode"
              hint={TUTOR_HINT}
              on={tutorOn}
              onChange={onTutorChange}
            />
          </div>
        </>
      )}
      {setup.mode === 'remote' &&
        (money ? (
          <p className="setting-switch-hint">Online play is match play only.</p>
        ) : (
          <div className="online-options">
            <NameField initial={playerName} onChange={onPlayerNameChange} />
            <MoveTimerField
              value={moveSeconds}
              onChange={onMoveSecondsChange}
            />
          </div>
        ))}
      <button
        type="button"
        className="play-button play-button--primary"
        disabled={busy || remoteBlocked}
        onClick={onStart}
      >
        {START_LABEL[setup.mode]}
      </button>
      {showError && (
        <p className="dialog-note" role="alert">
          Couldn't create the game. Check your connection and try again.
        </p>
      )}
      {setup.mode === 'computer' && (
        <EngineNote
          status={engineStatus}
          opponentError={opponentError}
          onRetry={onRetryEngine}
        />
      )}
    </>
  );
}
