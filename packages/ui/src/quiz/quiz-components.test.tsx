import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  QuizoraLogo,
  QuizCard,
  QuestionCard,
  AnswerOption,
  QuestionNavigator,
  QuizEditorToolbar,
  QuizInspector,
  QuestionTypeSelector,
  QuizTimer,
  ScoreDisplay,
  Leaderboard,
  QuizResultCard,
  CANONICAL_QUESTION_TYPES,
} from '../index';

describe('Quizora-Specific Components (11 + QuizoraLogo)', () => {
  it('QuizoraLogo: renders primary and compact variants with optional product label', () => {
    const { rerender } = render(
      <QuizoraLogo variant="primary" surface="dark" productLabel="Studio" />
    );
    expect(screen.getByText('Quizora')).toBeInTheDocument();
    expect(screen.getByText('Studio')).toBeInTheDocument();

    rerender(<QuizoraLogo variant="compact" surface="light" />);
    expect(screen.queryByText('Quizora')).not.toBeInTheDocument();
  });

  it('QuizCard: rendering, open click, and pin toggle without propagating open', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onPin = vi.fn();

    render(
      <QuizCard
        title="AP Biology"
        questionCount={15}
        status="ready"
        updatedLabel="Today"
        tags={['Science']}
        pinned
        onOpen={onOpen}
        onTogglePin={onPin}
      />
    );

    expect(screen.getByRole('article', { name: 'AP Biology' })).toBeInTheDocument();
    expect(screen.getByText('Science')).toBeInTheDocument();
    expect(screen.getByText('15 questions · Today')).toBeInTheDocument();

    const pinBtn = screen.getByRole('button', { name: 'Unpin AP Biology' });
    expect(pinBtn).toHaveAttribute('aria-pressed', 'true');
    await user.click(pinBtn);
    expect(onPin).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();

    await user.click(screen.getByText('AP Biology'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('QuestionCard: renders prompt slot, validation alert, and header actions', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();

    render(
      <QuestionCard
        index={0}
        typeLabel="Multiple Choice"
        validationError="At least 2 options required"
        headerActions={
          <button type="button" onClick={onDelete}>
            Delete
          </button>
        }
      >
        <div>Prompt Body</div>
      </QuestionCard>
    );

    expect(screen.getByText('Question 1')).toBeInTheDocument();
    expect(screen.getByText('Multiple Choice')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('At least 2 options required');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('AnswerOption: selection, shortcut badge, aria-pressed, and disabled state', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onDisabled = vi.fn();

    render(
      <div>
        <AnswerOption label="NAD+" shortcutKey="1" state="selected" onClick={onClick} />
        <AnswerOption label="FAD" shortcutKey="2" state="correct" disabled onClick={onDisabled} />
      </div>
    );

    const opt1 = screen.getByRole('button', { name: /NAD\+/ });
    expect(opt1).toHaveAttribute('aria-pressed', 'true');
    await user.click(opt1);
    expect(onClick).toHaveBeenCalledTimes(1);

    const opt2 = screen.getByRole('button', { name: /FAD/ });
    expect(opt2).toBeDisabled();
    await user.click(opt2);
    expect(onDisabled).not.toHaveBeenCalled();
  });

  it('QuestionNavigator: active step, click selection, and Alt+Arrow reordering', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onReorder = vi.fn();

    render(
      <QuestionNavigator
        activeId="q1"
        onSelect={onSelect}
        onReorder={onReorder}
        items={[
          { id: 'q1', label: 'Glycolysis', typeCode: 'MC' },
          { id: 'q2', label: 'Krebs', typeCode: 'TF', answered: true },
        ]}
      />
    );

    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveAttribute('aria-current', 'step');

    await user.click(items[1]);
    expect(onSelect).toHaveBeenCalledWith('q2');

    fireEvent.keyDown(items[0], { key: 'ArrowDown', altKey: true });
    expect(onReorder).toHaveBeenCalledWith(0, 1);

    fireEvent.keyDown(items[1], { key: 'ArrowUp', altKey: true });
    expect(onReorder).toHaveBeenCalledWith(1, 0);
  });

  it('QuizEditorToolbar: title editing, save status live region, and action slots', async () => {
    const user = userEvent.setup();
    const onTitle = vi.fn();
    const onExport = vi.fn();

    render(
      <QuizEditorToolbar
        title="Biology"
        onTitleChange={onTitle}
        saveStatus="saved"
        saveStatusText="Saved 12:00"
        rightActions={
          <button type="button" onClick={onExport}>
            Export
          </button>
        }
      />
    );

    expect(screen.getByRole('toolbar', { name: 'Quiz editor toolbar' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Saved 12:00');

    const titleInput = screen.getByLabelText('Quiz title');
    await user.type(titleInput, '!');
    expect(onTitle).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Export' }));
    expect(onExport).toHaveBeenCalledTimes(1);
  });

  it('QuizInspector: section expansion/collapse and aria-expanded', async () => {
    const user = userEvent.setup();

    render(
      <QuizInspector
        title="Question Inspector"
        sections={[
          { id: 'timing', title: 'Timing', content: <span>30 seconds</span>, defaultOpen: true },
          {
            id: 'scoring',
            title: 'Scoring',
            content: <span>1000 points</span>,
            defaultOpen: false,
          },
        ]}
      />
    );

    expect(screen.getByText('30 seconds')).toBeInTheDocument();
    expect(screen.queryByText('1000 points')).not.toBeInTheDocument();

    const timingToggle = screen.getByRole('button', { name: 'Timing' });
    expect(timingToggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(timingToggle);
    expect(timingToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('30 seconds')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Scoring' }));
    expect(screen.getByText('1000 points')).toBeInTheDocument();
  });

  it('QuestionTypeSelector: displays all 6 canonical types and fires selection', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();

    render(<QuestionTypeSelector onSelect={onSelect} />);

    await user.click(screen.getByRole('button', { name: '+ Add Question' }));
    expect(CANONICAL_QUESTION_TYPES).toHaveLength(6);
    for (const qt of CANONICAL_QUESTION_TYPES) {
      expect(screen.getByText(qt.label)).toBeInTheDocument();
    }

    await user.click(screen.getByText('Matching Pairs'));
    expect(onSelect).toHaveBeenCalledWith('matching_pairs');
  });

  it('QuizTimer & ScoreDisplay: time formatting, warning/paused states, and score delta', () => {
    const { rerender } = render(
      <QuizTimer remainingSeconds={22} totalSeconds={30} variant="bar" />
    );
    expect(screen.getByText('22s')).toBeInTheDocument();

    rerender(<QuizTimer remainingSeconds={4} totalSeconds={30} variant="ring" />);
    expect(screen.getByText('4s')).toBeInTheDocument();

    rerender(<QuizTimer remainingSeconds={10} totalSeconds={30} paused variant="pill" />);
    expect(screen.getByText('Paused')).toBeInTheDocument();

    render(<ScoreDisplay name="Aysel" score={1500} delta={250} variant="badge" />);
    expect(screen.getByText('Aysel')).toBeInTheDocument();
    expect(screen.getByText('+250')).toBeInTheDocument();
  });

  it('Leaderboard & QuizResultCard: ranking order, accuracy badges, and action callbacks', async () => {
    const user = userEvent.setup();
    const onCsv = vi.fn();

    render(
      <QuizResultCard
        quizTitle="AP Biology"
        subtitle="Completed locally"
        entries={[
          { id: '2', rank: 2, name: 'Tural', score: 900, accuracyPercent: 80 },
          { id: '1', rank: 1, name: 'Aysel', score: 1400, accuracyPercent: 95 },
        ]}
        actions={
          <button type="button" onClick={onCsv}>
            Export CSV
          </button>
        }
      />
    );

    const rows = screen.getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('#1');
    expect(rows[0]).toHaveTextContent('Aysel');
    expect(rows[0]).toHaveTextContent('95%');
    expect(rows[1]).toHaveTextContent('#2');

    // Also test standalone intermission Leaderboard
    render(
      <Leaderboard
        entries={[{ id: 'a', rank: 1, name: 'Solo', score: 500 }]}
        variant="intermission"
      />
    );
    expect(screen.getByText('Solo')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(onCsv).toHaveBeenCalledTimes(1);
  });
});
