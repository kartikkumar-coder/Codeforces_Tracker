import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@/testing/setup';
import TopicRecallCheckpoint from '@/features/practice/components/TopicRecallCheckpoint';
import { checkpointStorageKey, getCheckpointQuestions, readCheckpoint, selectCheckpointSession, type CheckpointVariant } from '@/features/practice/model/topicCheckpoint';

const store = new Map<string, string>();
const onReview = vi.fn();
const onPractice = vi.fn();
let time = 1_700_000_000_000;

beforeEach(() => {
  store.clear();
  time = 1_700_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => time);
  vi.mocked(localStorage.getItem).mockImplementation(key => store.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { store.set(key, value); });
});
afterEach(() => { vi.restoreAllMocks(); });

function complete(topicId: string, wrong = -1) {
  const progress = readCheckpoint(checkpointStorageKey('profile:a', topicId)).progress;
  const variant = selectCheckpointSession(progress, time).variant;
  fireEvent.click(screen.getByRole('button', { name: /Start checkpoint|Take checkpoint again|Try again/ }));
  answerQuestions(topicId, variant, wrong);
}

function answerQuestions(topicId: string, variant: CheckpointVariant, wrong = -1) {
  const questions = getCheckpointQuestions(topicId, variant);
  questions.forEach((question, index) => {
    const group = screen.getByRole('group', { name: question.prompt });
    const choice = index === wrong ? (question.correctIndex + 1) % 3 : question.correctIndex;
    fireEvent.click(within(group).getAllByRole('radio')[choice]);
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }));
    expect(screen.getByRole('status')).toHaveTextContent(index === wrong ? 'Review this idea.' : 'Correct.');
    fireEvent.click(screen.getByRole('button', { name: index === 2 ? 'Finish checkpoint' : 'Next question' }));
  });
}

function checkpoint(learningKey = 'profile:a', topicId = 'graphs') {
  return <TopicRecallCheckpoint key={learningKey + ':' + topicId} topicId={topicId} learningKey={learningKey} onReview={onReview} onPractice={onPractice} />;
}

describe('topic recall workflow', () => {
  it('gives specific corrective feedback and routes to the guide without changing mastery', () => {
    render(checkpoint());
    complete('graphs', 1);
    expect(screen.getByText(/Checkpoint result · 2 of 3 correct/)).toHaveFocus();
    expect(screen.getByRole('list', { name: 'Ideas to review' })).toHaveTextContent(getCheckpointQuestions('graphs')[1].explanation);
    fireEvent.click(screen.getByRole('button', { name: 'Review study guide' }));
    expect(onReview).toHaveBeenCalledOnce();
    expect(JSON.parse(store.get(checkpointStorageKey('profile:a', 'graphs'))!).lastCorrect).toBe(2);
  });

  it('offers practice after a pass and distinguishes immediate retries from spaced recall', () => {
    render(checkpoint());
    complete('graphs');
    fireEvent.click(screen.getByRole('button', { name: 'Apply in practice' }));
    expect(onPractice).toHaveBeenCalledOnce();
    complete('graphs');
    const key = checkpointStorageKey('profile:a', 'graphs');
    expect(JSON.parse(store.get(key)!).lastRecallAt).toBeNull();
    time += 86_400_000;
    complete('graphs');
    expect(JSON.parse(store.get(key)!).lastRecallAt).toBe(time);
  });

  it('does not save an abandoned attempt and isolates topic and profile changes', () => {
    const { rerender } = render(checkpoint());
    fireEvent.click(screen.getByRole('button', { name: 'Start checkpoint' }));
    expect(screen.getByText('Question 1 of 3')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Exit checkpoint' }));
    expect(screen.getByRole('button', { name: 'Start checkpoint' })).toHaveFocus();
    expect(store.size).toBe(0);
    complete('graphs');
    rerender(checkpoint('profile:b'));
    expect(screen.getByRole('button', { name: 'Start checkpoint' })).toBeInTheDocument();
    rerender(checkpoint('profile:b', 'trees'));
    expect(screen.getByRole('button', { name: 'Start checkpoint' })).toBeInTheDocument();
    expect(store.has(checkpointStorageKey('profile:b', 'trees'))).toBe(false);
  });

  it('preserves unreadable storage and reports the limitation', () => {
    const key = checkpointStorageKey('profile:a', 'graphs');
    store.set(key, '{bad');
    render(checkpoint());
    expect(screen.getByRole('alert')).toHaveTextContent(/left untouched/);
    complete('graphs');
    expect(store.get(key)).toBe('{bad');
    expect(screen.getByRole('alert')).toHaveTextContent(/left untouched/);
  });

  it('updates the displayed due state when another tab saves', () => {
    render(checkpoint());
    const key = checkpointStorageKey('profile:a', 'graphs');
    store.set(key, JSON.stringify({ version: 1, lastAttemptAt: time - 86_400_000, lastCorrect: 3,
      firstPassAt: time - 86_400_000, lastRecallAt: null }));
    act(() => window.dispatchEvent(new StorageEvent('storage', { key })));
    expect(screen.getByText(/Your repeat check is due/)).toBeInTheDocument();
  });

  it('freezes the form at start and uses alternate questions only for due retrieval', () => {
    render(checkpoint());
    complete('graphs');
    const key = checkpointStorageKey('profile:a', 'graphs');
    time += 86_400_000 - 1;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Review practice')).toBeInTheDocument();
    time += 2;
    answerQuestions('graphs', 'A');
    expect(JSON.parse(store.get(key)!).lastRecallAt).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText(/Spaced retrieval · alternate question set/)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: getCheckpointQuestions('graphs', 'B')[0].prompt })).toBeInTheDocument();
    answerQuestions('graphs', 'B');
    expect(JSON.parse(store.get(key)!)).toMatchObject({ anchorVariant: 'B', lastRecallAt: time });
  });
});
