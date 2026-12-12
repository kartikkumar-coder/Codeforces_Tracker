import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from './setup';
import { Problems } from '@/pages/Problems';
import type { CFProblemStats, CFSubmission } from '@/types';

vi.mock('@/components/ProblemsShortcuts', () => ({
  ProblemsShortcuts: () => null,
}));

const DRAFT_STORAGE_KEY = 'cf-tracker-solution-drafts';
const FIRST_PROBLEM_KEY = '1801-A';
const SECOND_PROBLEM_KEY = '1802-B';

const storedValues = new Map<string, string>();

const stats: CFProblemStats = {
  solvedCount: 2,
  attemptedCount: 2,
  ratingDistribution: { 1200: 2 },
  tagDistribution: { implementation: 2 },
  languageDistribution: { 'GNU C++17': 2 },
  verdictDistribution: { OK: 2 },
  heatmapData: {},
  streakData: { currentStreak: 1, maxStreak: 2, lastSubmissionDate: '2026-01-01' },
};

function submission(id: number, contestId: number, index: string, name: string): CFSubmission {
  return {
    id,
    contestId,
    creationTimeSeconds: 1_767_225_600 + id,
    relativeTimeSeconds: 0,
    problem: {
      contestId,
      index,
      name,
      type: 'PROGRAMMING',
      rating: 1200,
      tags: ['implementation'],
    },
    author: { contestId, members: [{ handle: 'tourist' }] },
    programmingLanguage: 'GNU C++17',
    verdict: 'OK',
    testset: 'TESTSET',
    passedTestCount: 1,
    timeConsumedMillis: 10,
    memoryConsumedBytes: 1024,
  };
}

const submissions: CFSubmission[] = [
  submission(1, 1801, 'A', 'First Problem'),
  submission(2, 1802, 'B', 'Second Problem'),
];

function renderProblems() {
  return renderWithProviders(<Problems submissions={submissions} stats={stats} />);
}

function chooseProblem(problemKey: string): void {
  fireEvent.change(screen.getByLabelText('Problem'), { target: { value: problemKey } });
}

function chooseLanguage(languageValue: string): void {
  fireEvent.change(screen.getByLabelText('Language'), { target: { value: languageValue } });
}

function typeSolution(code: string): void {
  fireEvent.change(screen.getByLabelText('Solution code'), { target: { value: code } });
}

beforeEach(() => {
  vi.mocked(localStorage.getItem).mockImplementation((key) => storedValues.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
    storedValues.set(key, value);
  });
  vi.mocked(localStorage.removeItem).mockImplementation((key) => {
    storedValues.delete(key);
  });
  vi.mocked(localStorage.clear).mockImplementation(() => {
    storedValues.clear();
  });
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('Problems solution draft editor', () => {
  it('stores typed Python code under the problem and language draft key', () => {
    renderProblems();

    chooseProblem(FIRST_PROBLEM_KEY);
    chooseLanguage('python3');
    typeSolution('print("hello")');

    expect(screen.getByLabelText('Problem')).toHaveValue(FIRST_PROBLEM_KEY);
    expect(screen.getByLabelText('Language')).toHaveValue('python3');
    expect(screen.getByLabelText('Solution code')).toHaveValue('print("hello")');
    expect(storedValues.get(DRAFT_STORAGE_KEY)).toBe(
      JSON.stringify({ [JSON.stringify([FIRST_PROBLEM_KEY, 'python3'])]: 'print("hello")' })
    );
  });

  it('restores a saved draft after the Problems page is remounted', () => {
    const draftKey = JSON.stringify([FIRST_PROBLEM_KEY, 'cpp17']);
    storedValues.set(
      DRAFT_STORAGE_KEY,
      JSON.stringify({ [draftKey]: 'int restored = 1;' })
    );

    const firstRender = renderProblems();
    firstRender.unmount();
    renderProblems();

    expect(screen.getByLabelText('Solution code')).toHaveValue('int restored = 1;');
  });

  it('keeps drafts independent for different problems using the same language', () => {
    renderProblems();

    chooseProblem(FIRST_PROBLEM_KEY);
    chooseLanguage('python3');
    typeSolution('first_problem = True');
    chooseProblem(SECOND_PROBLEM_KEY);
    typeSolution('second_problem = True');

    expect(storedValues.get(DRAFT_STORAGE_KEY)).toBe(
      JSON.stringify({
        [JSON.stringify([FIRST_PROBLEM_KEY, 'python3'])]: 'first_problem = True',
        [JSON.stringify([SECOND_PROBLEM_KEY, 'python3'])]: 'second_problem = True',
      })
    );

    chooseProblem(FIRST_PROBLEM_KEY);
    expect(screen.getByLabelText('Solution code')).toHaveValue('first_problem = True');
  });

  it('keeps drafts independent for different languages on the same problem', () => {
    renderProblems();

    chooseProblem(FIRST_PROBLEM_KEY);
    chooseLanguage('python3');
    typeSolution('python_draft = True');
    chooseLanguage('cpp17');
    typeSolution('int cpp_draft = 1;');

    expect(storedValues.get(DRAFT_STORAGE_KEY)).toBe(
      JSON.stringify({
        [JSON.stringify([FIRST_PROBLEM_KEY, 'python3'])]: 'python_draft = True',
        [JSON.stringify([FIRST_PROBLEM_KEY, 'cpp17'])]: 'int cpp_draft = 1;',
      })
    );

    chooseLanguage('python3');
    expect(screen.getByLabelText('Solution code')).toHaveValue('python_draft = True');
  });

  it('reports when the browser cannot save a draft while keeping the typed code available', () => {
    renderProblems();
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => {
      throw new DOMException('Storage is full', 'QuotaExceededError');
    });
    typeSolution('int example = 1;');
    expect(screen.getByRole('alert')).toHaveTextContent('The draft could not be saved');
    expect(screen.getByLabelText('Solution code')).toHaveValue('int example = 1;');
  });
});
