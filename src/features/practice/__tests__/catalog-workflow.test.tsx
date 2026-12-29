import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { fireEvent, render, screen, within } from '@/testing/setup';
import { Practice } from '@/features/practice/Practice';
import { cfApi } from '@/shared/api/api';
import type { CFProblem } from '@/shared/types';
import { emptyTrainingState, localDay, trainingStorageKey } from '@/features/practice/model/trainingStore';

const problem = (id: number, tag: string): CFProblem => ({ contestId: id, index: 'A', name: tag, type: 'PROGRAMMING', rating: 800, tags: [tag] });
const page = (problems: CFProblem[]) => ({ problems, nextOffset: null, version: 'test', total: problems.length });
const props = { accountId: null, handle: '', rating: 1200, selectedTarget: 1700, onTargetChange: vi.fn(), submissions: null, canLoadOlder: false };
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe('catalog workflow', () => {
  it('keeps the selected target and ignores a delayed response after switching topics', async () => {
    let release!: (value: ReturnType<typeof page>) => void;
    const catalog = vi.spyOn(cfApi, 'getPracticeCatalogPage').mockImplementation(options => options.tags.includes('implementation')
      ? new Promise(resolve => { release = resolve; }) : Promise.resolve(page([problem(2002, 'sortings')])));
    const full = vi.spyOn(cfApi, 'getProblems').mockRejectedValue(new Error('Unexpected full bank request'));
    render(<Practice {...props} />);
    await waitFor(() => expect(catalog).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Choose a topic'), { target: { value: 'sorting' } });
    const section = screen.getByRole('region', { name: 'Practice this topic' });
    await within(section).findByRole('heading', { name: 'Sorting problem bank' });
    release(page([problem(2001, 'implementation')]));
    await waitFor(() => expect(within(section).getByRole('heading', { name: 'Sorting problem bank' })).toBeVisible());
    expect(within(section).queryByText(/2001A/)).not.toBeInTheDocument();
    expect(props.onTargetChange).not.toHaveBeenCalled();
    expect(full).not.toHaveBeenCalled();
  });

  it('falls back to the full bank when an older server lacks the catalog endpoint', async () => {
    vi.spyOn(cfApi, 'getPracticeCatalogPage').mockRejectedValue(new Error('Not available'));
    const full = vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems: [problem(2001, 'implementation')], problemStatistics: [] });
    render(<Practice {...props} />);
    expect(await screen.findByRole('heading', { name: 'Implementation problem bank' })).toBeVisible();
    expect(full).toHaveBeenCalledWith('practice');
    expect(props.onTargetChange).not.toHaveBeenCalled();
  });

  it('offers a retry when the full bank for optional tools fails', async () => {
    vi.spyOn(cfApi, 'getPracticeCatalogPage').mockResolvedValue(page([problem(2001, 'implementation')]));
    const full = vi.spyOn(cfApi, 'getProblems')
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({ problems: [problem(2001, 'implementation')], problemStatistics: [] });
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    fireEvent.click(screen.getByText('Goals, insights and tools'));
    const setup = await screen.findByRole('button', { name: 'Set up timed practice' });
    expect(full).not.toHaveBeenCalled();
    fireEvent.click(setup);
    const retry = await screen.findByRole('button', { name: 'Retry full problem bank' });
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry full problem bank' })).not.toBeInTheDocument());
    expect(full).toHaveBeenCalledTimes(2);
    expect(props.onTargetChange).not.toHaveBeenCalled();
  });

  it('loads the full bank for goal availability only after a goal is set', async () => {
    vi.spyOn(cfApi, 'getPracticeCatalogPage').mockResolvedValue(page([problem(2001, 'implementation')]));
    const full = vi.spyOn(cfApi, 'getProblems').mockResolvedValue({ problems: [problem(2001, 'implementation')], problemStatistics: [] });
    render(<Practice {...props} />);
    await screen.findByRole('heading', { name: 'Implementation problem bank' });
    fireEvent.click(screen.getByText('Goals, insights and tools'));
    fireEvent.click(await screen.findByRole('button', { name: 'Set learning goal' }));
    expect(full).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    await waitFor(() => expect(full).toHaveBeenCalledWith('practice'));
    expect(props.onTargetChange).not.toHaveBeenCalled();
  });

  it('continues the saved plan using its own topic after the learner switches topics', async () => {
    const now = Date.now();
    const key = trainingStorageKey(null, '');
    const saved = { ...emptyTrainingState(), plan: {
      date: localDay(now), createdAt: now, topicId: 'implementation', level: 'foundation', target: 800, minutes: 60,
      tasks: [{ id: 'study', kind: 'study', topicId: 'implementation', level: 'foundation', minutes: 10, reason: 'Study' }],
      done: ['study'],
    } };
    vi.mocked(localStorage.getItem).mockImplementation(item => item === key ? JSON.stringify(saved) : null);
    vi.spyOn(cfApi, 'getPracticeCatalogPage').mockImplementation(options => Promise.resolve(
      options.tags.includes('sortings') ? page([problem(2002, 'sortings')]) : page([problem(2001, 'implementation')]),
    ));
    window.history.replaceState({}, '', '/practice?topic=sorting');
    try {
      render(<Practice {...props} />);
      const link = await screen.findByRole('link', { name: 'Continue with another problem' });
      expect(link).toHaveAttribute('href', expect.stringContaining('/solve/2001/A?topic=implementation'));
      expect(screen.getByLabelText('Choose a topic')).toHaveValue('sorting');
      expect(props.onTargetChange).not.toHaveBeenCalled();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });
});
