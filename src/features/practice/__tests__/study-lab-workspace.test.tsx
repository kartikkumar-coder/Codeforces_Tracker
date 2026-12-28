import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudyLabWorkspace } from '@/features/practice/components/StudyLabWorkspace';
import { labDraftKey } from '@/features/practice/model/studyLab';
import TopicStudyReader from '@/features/practice/components/TopicStudyReader';
import labCases from '@/features/practice/study/labCases.json';
import { retryPendingLocalRecords } from '@/features/solve/model/localRecords';
import { runLocalTests, type LocalTestCase, type LocalTestResult } from '@/features/solve/model/solutionRunner';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { LAB_GUIDANCE } from '@/features/practice/study/labGuidance';

vi.mock('@/features/solve/model/solutionRunner', async importOriginal => ({
  ...await importOriginal<typeof import('@/features/solve/model/solutionRunner')>(),
  runLocalTests: vi.fn(),
}));

function results(cases: readonly LocalTestCase[]): LocalTestResult[] {
  return cases.map(item => ({ ...item, actual: item.expected, stderr: '', exitCode: 0, durationMs: 1, verdict: 'passed' }));
}
async function openLab(topic: 'binary-search' | 'strings' = 'binary-search') {
  const view = render(<StudyLabWorkspace scope="guest" topic={topic} />);
  fireEvent.click(screen.getByText('Code this lab locally'));
  await screen.findByLabelText('Lab code');
  return view;
}

describe('runnable study labs', () => {
  const stored = new Map<string, string>();
  beforeEach(() => {
    stored.clear();
    vi.mocked(localStorage.getItem).mockImplementation(key => stored.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => { stored.set(key, value); });
    vi.mocked(runLocalTests).mockReset();
  });
  afterEach(() => {
    retryPendingLocalRecords();
  });

  it('provides public cases for every curriculum topic', () => {
    expect(Object.keys(labCases).sort()).toEqual(PRACTICE_TOPICS.map(topic => topic.id).sort());
    expect(Object.keys(LAB_GUIDANCE).sort()).toEqual(Object.keys(labCases).sort());
    for (const lab of Object.values(labCases)) {
      expect(lab.input.length).toBeGreaterThan(15);
      expect(lab.output.length).toBeGreaterThan(10);
      expect(lab.cases.length).toBeGreaterThanOrEqual(3);
      for (const [input, expected] of lab.cases) {
        expect(input.trim()).not.toBe('');
        expect(expected.trim()).not.toBe('');
      }
    }
    for (const guide of Object.values(LAB_GUIDANCE)) {
      expect(guide.constraints).toMatch(/\d/);
      expect(guide.hint.length).toBeGreaterThan(20);
      expect(guide.time).toMatch(/^O\(/);
    }
  });

  it('shows constraints and keeps the approach hint optional', async () => {
    await openLab();
    expect(screen.getByText(/Constraints\./)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Get an approach hint'));
    expect(screen.getByText(/Feasibility is monotone/)).toBeVisible();
    expect(screen.getByText(/Target time O\(n log/)).toBeVisible();
  });

  it('isolates drafts and held writes when the profile changes', async () => {
    const view = render(<StudyLabWorkspace scope="account-a:learner" topic="binary-search" />);
    fireEvent.click(screen.getByText('Code this lab locally'));
    await screen.findByLabelText('Lab code');
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'private A' } });
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('quota'); });
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'unsaved A' } });
    view.rerender(<StudyLabWorkspace scope="account-b:learner" topic="binary-search" />);
    fireEvent.click(screen.getByText('Code this lab locally'));
    await screen.findByLabelText('Lab code');
    expect(screen.getByLabelText('Lab code')).not.toHaveValue('private A');
    expect(screen.getByLabelText('Lab code')).not.toHaveValue('unsaved A');
    view.rerender(<StudyLabWorkspace scope="account-a:learner" topic="binary-search" />);
    fireEvent.click(screen.getByText('Code this lab locally'));
    await screen.findByLabelText('Lab code');
    expect(screen.getByLabelText('Lab code')).toHaveValue('unsaved A');
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving' }));
    expect(JSON.parse(stored.get(labDraftKey('account-a:learner', 'binary-search', 'cpp17'))!).source).toBe('unsaved A');
    expect(stored.has(labDraftKey('account-b:learner', 'binary-search', 'cpp17'))).toBe(false);
  });

  it('previews an unassigned draft only when recovery is explicitly allowed', async () => {
    const legacy = 'cf-tracker-study-lab:binary-search:cpp17';
    stored.set(legacy, JSON.stringify({ source: 'old draft' }));
    const view = render(<StudyLabWorkspace scope="account-a" topic="binary-search" />);
    fireEvent.click(screen.getByText('Code this lab locally'));
    await screen.findByText('Import or export this draft');
    fireEvent.click(screen.getByText('Import or export this draft'));
    expect(screen.queryByRole('button', { name: 'Preview unassigned draft' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Lab code')).not.toHaveValue('old draft');
    view.rerender(<StudyLabWorkspace scope="guest" topic="binary-search" allowLegacyRecovery />);
    fireEvent.click(screen.getByText('Code this lab locally'));
    await screen.findByText('Import or export this draft');
    fireEvent.click(screen.getByText('Import or export this draft'));
    fireEvent.click(screen.getByRole('button', { name: 'Preview unassigned draft' }));
    expect(screen.getByLabelText('Lab code')).not.toHaveValue('old draft');
    fireEvent.click(screen.getByRole('button', { name: 'Replace draft with recovered code' }));
    expect(screen.getByLabelText('Lab code')).toHaveValue('old draft');
    expect(JSON.parse(stored.get(legacy)!).source).toBe('old draft');
    expect(JSON.parse(stored.get(labDraftKey('guest', 'binary-search', 'cpp17'))!).source).toBe('old draft');
  });

  it('keeps drafts separate by language and topic and resets only after confirmation', async () => {
    const view = await openLab();
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'cpp draft' } });
    fireEvent.change(screen.getByLabelText('Lab language'), { target: { value: 'python3' } });
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'python draft' } });
    fireEvent.change(screen.getByLabelText('Lab language'), { target: { value: 'cpp17' } });
    expect(screen.getByLabelText('Lab code')).toHaveValue('cpp draft');
    fireEvent.click(screen.getByRole('button', { name: 'Reset draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep draft' }));
    expect(screen.getByLabelText('Lab code')).toHaveValue('cpp draft');
    fireEvent.click(screen.getByRole('button', { name: 'Reset draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reset' }));
    expect((screen.getByLabelText('Lab code') as HTMLTextAreaElement).value).toContain('int main');
    expect(JSON.parse(stored.get(labDraftKey('guest', 'binary-search', 'python3'))!).source).toBe('python draft');
    view.unmount();
    await openLab('strings');
    expect((screen.getByLabelText('Lab code') as HTMLTextAreaElement).value).toContain('int main');
  });

  it('runs only the published examples and reports failures and retries', async () => {
    await openLab();
    vi.mocked(runLocalTests).mockRejectedValueOnce(new Error('Runtime unavailable'))
      .mockImplementationOnce(async (_language, _source, cases) => results(cases));
    fireEvent.click(screen.getByRole('button', { name: 'Run examples' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Runtime unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Run examples' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('3 of 3 examples passed'));
    expect(screen.getByRole('list', { name: 'Example results' })).toHaveTextContent('Example 3');
    expect(vi.mocked(runLocalTests).mock.calls[1][2]).toHaveLength(3);
  });

  it('includes explicit custom cases and invalidates results when cases change', async () => {
    await openLab();
    fireEvent.click(screen.getByText('Add your own test cases'));
    expect(screen.getByRole('button', { name: 'Add custom test' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Custom input'), { target: { value: '1 1\n7\n' } });
    fireEvent.change(screen.getByLabelText('Expected output'), { target: { value: '7\n' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add custom test' }));
    vi.mocked(runLocalTests).mockImplementation(async (_language, _source, cases) => results(cases));
    fireEvent.click(screen.getByRole('button', { name: 'Run examples' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('4 of 4 examples passed'));
    expect(vi.mocked(runLocalTests).mock.calls[0][2][3]).toMatchObject({
      label: 'Custom 1', input: '1 1\n7\n', expected: '7\n',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Remove Custom 1' }));
    expect(screen.queryByRole('list', { name: 'Example results' })).not.toBeInTheDocument();
  });

  it('ignores delayed results after editing, cancelling, changing language or unmounting', async () => {
    const view = await openLab();
    const pending: ((value: LocalTestResult[]) => void)[] = [];
    vi.mocked(runLocalTests).mockImplementation(() => new Promise(resolve => { pending.push(resolve); }));
    fireEvent.click(screen.getByRole('button', { name: 'Run examples' }));
    const firstSignal = vi.mocked(runLocalTests).mock.calls[0][4]!;
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'new code' } });
    expect(firstSignal.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Run examples' }));
    const secondSignal = vi.mocked(runLocalTests).mock.calls[1][4]!;
    fireEvent.click(screen.getByRole('button', { name: 'Stop run' }));
    expect(secondSignal.aborted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Run examples' }));
    const thirdSignal = vi.mocked(runLocalTests).mock.calls[2][4]!;
    fireEvent.change(screen.getByLabelText('Lab language'), { target: { value: 'java17' } });
    expect(thirdSignal.aborted).toBe(true);
    await act(async () => { pending.forEach(resolve => resolve([])); });
    expect(screen.queryByRole('list', { name: 'Example results' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Run examples' }));
    const fourthSignal = vi.mocked(runLocalTests).mock.calls[3][4]!;
    view.unmount();
    expect(fourthSignal.aborted).toBe(true);
    await act(async () => { pending[3]([]); });
  });

  it('protects unreadable drafts and retries reads without overwriting them', async () => {
    const key = labDraftKey('guest', 'binary-search', 'cpp17');
    vi.mocked(localStorage.getItem).mockReturnValueOnce('{broken');
    await openLab();
    expect(screen.getByRole('alert')).toHaveTextContent('could not be read');
    expect(screen.getByLabelText('Lab code')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Run examples' })).toBeDisabled();
    stored.set(key, JSON.stringify({ source: 'recovered code' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry reading' }));
    expect(screen.getByLabelText('Lab code')).toHaveValue('recovered code');
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it('previews an imported file and replaces code only after confirmation', async () => {
    await openLab();
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'original code' } });
    fireEvent.click(screen.getByText('Import or export this draft'));
    const file = new File(['imported code'], 'solution.cpp', { type: 'text/plain' });
    Object.defineProperty(file, 'text', { value: async () => 'imported code' });
    fireEvent.change(screen.getByLabelText('Choose a code file'), { target: { files: [file] } });
    expect(await screen.findByText('Preview solution.cpp for C++17')).toBeVisible();
    expect(screen.getByLabelText('Lab code')).toHaveValue('original code');
    fireEvent.click(screen.getByRole('button', { name: 'Replace draft with this file' }));
    expect(screen.getByLabelText('Lab code')).toHaveValue('imported code');
  });

  it('ignores an old file read after changing language and rejects binary files', async () => {
    await openLab();
    fireEvent.click(screen.getByText('Import or export this draft'));
    let finish!: (value: string) => void;
    const slow = new File(['code'], 'slow.cpp');
    Object.defineProperty(slow, 'text', { value: () => new Promise<string>(resolve => { finish = resolve; }) });
    fireEvent.change(screen.getByLabelText('Choose a code file'), { target: { files: [slow] } });
    fireEvent.change(screen.getByLabelText('Lab language'), { target: { value: 'python3' } });
    await act(async () => { finish('old code'); });
    expect(screen.queryByRole('button', { name: 'Replace draft with this file' })).not.toBeInTheDocument();
    const binary = new File(['x'], 'binary.txt');
    Object.defineProperty(binary, 'text', { value: async () => '\u0000' });
    fireEvent.change(screen.getByLabelText('Choose a code file'), { target: { files: [binary] } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('does not look like text'));
  });

  it('keeps failed writes in this tab and retries saving', async () => {
    await openLab();
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => { throw new Error('full'); });
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'unsaved code' } });
    expect(screen.getByRole('alert')).toHaveTextContent('held in this tab');
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(JSON.parse(stored.get(labDraftKey('guest', 'binary-search', 'cpp17'))!).source).toBe('unsaved code');
  });

  it('preserves both versions when another tab changes a draft and resolves explicitly', async () => {
    const view = await openLab();
    const key = labDraftKey('guest', 'binary-search', 'cpp17');
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'first version' } });
    stored.set(key, JSON.stringify({ source: 'other tab version' }));
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'my new version' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Your version is held');
    expect(JSON.parse(stored.get(key)!).source).toBe('other tab version');
    view.unmount();
    await openLab();
    expect(screen.getByLabelText('Lab code')).toHaveValue('my new version');
    fireEvent.click(screen.getByRole('button', { name: 'Load saved version' }));
    expect(screen.getByLabelText('Lab code')).toHaveValue('other tab version');
    stored.set(key, JSON.stringify({ source: 'another change' }));
    fireEvent.change(screen.getByLabelText('Lab code'), { target: { value: 'chosen version' } });
    fireEvent.click(screen.getByRole('button', { name: 'Keep my version' }));
    expect(JSON.parse(stored.get(key)!).source).toBe('chosen version');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('offers the optional challenge at foundation and the full lab at advanced', () => {
    const props = { studied: false, onStudied: vi.fn(), onPractice: vi.fn(), topicId: 'strings' };
    const view = render(<TopicStudyReader {...props} level="foundation" />);
    expect(screen.getByRole('heading', { name: 'Optional coding challenge' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Practice lab' })).not.toBeInTheDocument();
    view.rerender(<TopicStudyReader {...props} level="advanced" />);
    expect(screen.getByText('Code this lab locally')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Practice lab' })).toBeInTheDocument();
    expect(props.onStudied).not.toHaveBeenCalled();
    expect(props.onPractice).not.toHaveBeenCalled();
  });
});
