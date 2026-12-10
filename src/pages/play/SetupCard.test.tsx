/**
 * SetupCard: the two-step setup over the board. Step one offers the three
 * game modes and nothing else; step two shows only what the chosen mode
 * needs and one Start button.
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { PlaySetup } from './playFormat';
import { SetupCard, type SetupCardProps } from './SetupCard';

const base: PlaySetup = {
  mode: 'computer',
  difficulty: 'casual',
  length: 7,
  gameType: 'match',
};

function renderCard(overrides: Partial<SetupCardProps> = {}) {
  const props: SetupCardProps = {
    step: 'choose',
    setup: base,
    onChooseMode: vi.fn(),
    onChangeMode: vi.fn(),
    onChangeSetup: vi.fn(),
    onStart: vi.fn(),
    starting: false,
    startError: false,
    tutorOn: false,
    onTutorChange: vi.fn(),
    playerName: '',
    onPlayerNameChange: vi.fn(),
    moveSeconds: 30,
    onMoveSecondsChange: vi.fn(),
    engineStatus: 'ready',
    opponentError: null,
    onRetryEngine: vi.fn(),
    ...overrides,
  };
  render(
    <MemoryRouter>
      <SetupCard {...props} />
    </MemoryRouter>,
  );
  return props;
}

describe('SetupCard chooser step', () => {
  it('shows the three modes in order and nothing else', () => {
    renderCard({ step: 'choose' });
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual([
      'Player vs computer',
      'Player vs player (over the board)',
      'Player vs player (remote)',
    ]);
    expect(screen.getByText('Play backgammon')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Beginner' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Match length' })).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Tutor mode' })).toBeNull();
  });

  it('reports the chosen mode', () => {
    const props = renderCard({ step: 'choose' });
    fireEvent.click(
      screen.getByRole('button', { name: 'Player vs player (over the board)' }),
    );
    expect(props.onChooseMode).toHaveBeenCalledWith('hotseat');
    fireEvent.click(
      screen.getByRole('button', { name: 'Player vs player (remote)' }),
    );
    expect(props.onChooseMode).toHaveBeenCalledWith('remote');
  });

  it('renders its children above the title', () => {
    render(
      <MemoryRouter>
        <SetupCard
          {...{
            step: 'choose',
            setup: base,
            onChooseMode: vi.fn(),
            onChangeMode: vi.fn(),
            onChangeSetup: vi.fn(),
            onStart: vi.fn(),
            starting: false,
            startError: false,
            tutorOn: false,
            onTutorChange: vi.fn(),
            playerName: '',
            onPlayerNameChange: vi.fn(),
            moveSeconds: 30,
            onMoveSecondsChange: vi.fn(),
            engineStatus: 'ready' as const,
            opponentError: null,
            onRetryEngine: vi.fn(),
          }}
        >
          <p>A match is waiting</p>
        </SetupCard>
      </MemoryRouter>,
    );
    const waiting = screen.getByText('A match is waiting');
    const title = screen.getByText('Play backgammon');
    expect(
      waiting.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe('SetupCard setup step', () => {
  it('shows difficulty and tutor only for the computer', () => {
    renderCard({ step: 'setup', setup: { ...base, mode: 'computer' } });
    expect(screen.getByText('Player vs computer')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Beginner' })).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: 'Tutor mode' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start match' })).toBeEnabled();
    cleanup();

    renderCard({ step: 'setup', setup: { ...base, mode: 'hotseat' } });
    expect(
      screen.getByText('Player vs player (over the board)'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Beginner' })).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Tutor mode' })).toBeNull();
    expect(
      screen.getByRole('combobox', { name: 'Match length' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start match' })).toBeEnabled();
  });

  it('shows the engine note only for the computer', () => {
    renderCard({
      step: 'setup',
      setup: { ...base, mode: 'computer' },
      engineStatus: 'loading',
    });
    expect(screen.getByText('Engine loading…')).toBeInTheDocument();
    cleanup();
    renderCard({
      step: 'setup',
      setup: { ...base, mode: 'hotseat' },
      engineStatus: 'loading',
    });
    expect(screen.queryByText('Engine loading…')).toBeNull();
  });

  it('labels the remote start and offers name and clock for match play', () => {
    renderCard({ step: 'setup', setup: { ...base, mode: 'remote' } });
    expect(
      screen.getByRole('button', { name: 'Create online game' }),
    ).toBeEnabled();
    expect(screen.getByLabelText('Your name')).toBeInTheDocument();
    expect(screen.getByLabelText('Time per turn')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Beginner' })).toBeNull();
  });

  it('disables the remote start under money with the hint', () => {
    renderCard({
      step: 'setup',
      setup: { ...base, mode: 'remote', gameType: 'money' },
    });
    expect(
      screen.getByRole('button', { name: 'Create online game' }),
    ).toBeDisabled();
    expect(
      screen.getByText('Online play is match play only.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Your name')).toBeNull();
    expect(screen.queryByLabelText('Time per turn')).toBeNull();
  });

  it('disables Start while a room is being created and shows the error after a failure', () => {
    renderCard({
      step: 'setup',
      setup: { ...base, mode: 'remote' },
      starting: true,
    });
    expect(
      screen.getByRole('button', { name: 'Create online game' }),
    ).toBeDisabled();
    cleanup();
    renderCard({
      step: 'setup',
      setup: { ...base, mode: 'remote' },
      startError: true,
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't create the game.",
    );
  });

  it('keeps a stale create error and busy flag out of the other modes', () => {
    renderCard({
      step: 'setup',
      setup: { ...base, mode: 'computer' },
      startError: true,
      starting: true,
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Start match' })).toBeEnabled();
  });

  it('Start calls back once', () => {
    const props = renderCard({ step: 'setup', setup: base });
    fireEvent.click(screen.getByRole('button', { name: 'Start match' }));
    expect(props.onStart).toHaveBeenCalledTimes(1);
  });

  it('Change mode calls back without touching setup', () => {
    const props = renderCard({ step: 'setup', setup: base });
    fireEvent.click(screen.getByRole('button', { name: 'Change mode' }));
    expect(props.onChangeMode).toHaveBeenCalledTimes(1);
    expect(props.onChangeSetup).not.toHaveBeenCalled();
  });

  it('picker changes patch the setup', () => {
    const props = renderCard({ step: 'setup', setup: base });
    fireEvent.change(screen.getByRole('combobox', { name: 'Match length' }), {
      target: { value: '5' },
    });
    expect(props.onChangeSetup).toHaveBeenCalledWith({ length: 5 });
    fireEvent.click(screen.getByRole('radio', { name: 'Expert' }));
    expect(props.onChangeSetup).toHaveBeenCalledWith({ difficulty: 'expert' });
  });

  it('never renders the word hot-seat', () => {
    for (const mode of ['computer', 'hotseat', 'remote'] as const) {
      renderCard({ step: 'setup', setup: { ...base, mode } });
      expect(document.body.textContent).not.toMatch(/hot-?seat/i);
      cleanup();
    }
    renderCard({ step: 'choose' });
    expect(document.body.textContent).not.toMatch(/hot-?seat/i);
  });
});
