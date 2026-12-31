import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SolveGuidance } from '@/features/solve/components/SolveGuidance';
import { clearReflectionHandoff, guidanceSteps, problemGuidance, readReflectionHandoff, saveReflectionHandoff } from '@/features/solve/model/solveGuidance';

const target = { contestId: 1801, index: 'A' };
const reflection = { topicId: 'binary-search', problem: { ...target, name: 'Example' }, note: 'Check the boundary.' };
const values = new Map<string, string>();

beforeEach(() => {
  values.clear();
  vi.mocked(sessionStorage.getItem).mockImplementation(key => values.get(key) ?? null);
  vi.mocked(sessionStorage.setItem).mockImplementation((key, value) => { values.set(key, value); });
  vi.mocked(sessionStorage.removeItem).mockImplementation(key => { values.delete(key); });
});

describe('guided solving', () => {
  it('starts with the explicit Practice topic and leaves direct or unknown links unselected', () => {
    const view = render(<SolveGuidance target={{ ...target, topicId: 'binary-search' }} name="Example" accountId={null} handle="" onBack={vi.fn()} />);
    expect(screen.getByLabelText('Technique to explore')).toHaveValue('binary-search');
    expect(screen.getByText('Technique selected from your Practice lesson. You can change it below.')).toBeInTheDocument();
    view.unmount();
    render(<SolveGuidance target={{ ...target, topicId: 'unknown' }} name="Example" accountId={null} handle="" onBack={vi.fn()} />);
    expect(screen.getByLabelText('Technique to explore')).toHaveValue('');
  });

  it('reveals curated problem prompts individually without inventing hints for other problems', () => {
    const problem = { contestId: 279, index: 'B' };
    expect(problemGuidance(target)).toEqual([]);
    expect(problemGuidance({ contestId: 279, index: 'B' })).toHaveLength(3);
    render(<SolveGuidance target={problem} name="Books" accountId={null} handle="" onBack={vi.fn()} />);
    expect(screen.queryByRole('list', { name: 'Revealed problem prompts' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reveal first problem prompt' }));
    expect(within(screen.getByRole('list', { name: 'Revealed problem prompts' })).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Hide problem prompts' }));
    expect(screen.queryByRole('list', { name: 'Revealed problem prompts' })).not.toBeInTheDocument();
  });

  it('reveals only requested prompts and resets when the technique changes', () => {
    render(<SolveGuidance target={target} name="Example" accountId="account" handle="tourist" onBack={vi.fn()} />);
    const select = screen.getByLabelText('Technique to explore');
    fireEvent.change(select, { target: { value: 'binary-search' } });
    expect(screen.queryByRole('list', { name: 'Revealed prompts' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reveal first prompt' }));
    const prompts = screen.getByRole('list', { name: 'Revealed prompts' });
    expect(within(prompts).getAllByRole('listitem')).toHaveLength(1);
    expect(prompts).toHaveTextContent(guidanceSteps('binary-search')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Reveal next prompt' }));
    expect(within(prompts).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.change(select, { target: { value: 'sorting' } });
    expect(screen.queryByRole('list', { name: 'Revealed prompts' })).not.toBeInTheDocument();
    expect(guidanceSteps('missing')).toEqual([]);
  });

  it('hands a reflection to Practice only after an explicit action', () => {
    const back = vi.fn();
    render(<SolveGuidance target={target} name="Example" accountId="account" handle="tourist" onBack={back} />);
    fireEvent.change(screen.getByLabelText('Technique to explore'), { target: { value: reflection.topicId } });
    fireEvent.change(screen.getByLabelText('Reflection'), { target: { value: reflection.note } });
    expect(back).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open in mistake journal' }));
    expect(back).toHaveBeenCalledOnce();
    expect(readReflectionHandoff('account', 'TOURIST')).toEqual(reflection);
    expect(readReflectionHandoff('other', 'tourist')).toBeNull();
    expect(readReflectionHandoff('account', 'other')).toBeNull();
    expect(saveReflectionHandoff('account', 'tourist', { ...reflection, note: 'Another' })).toBe(false);
    expect(readReflectionHandoff('account', 'tourist')).toEqual(reflection);
    clearReflectionHandoff('account', 'tourist');
    expect(readReflectionHandoff('account', 'tourist')).toBeNull();
  });

  it('includes optional invariant and boundary prompts only in the requested journal draft', () => {
    const back = vi.fn();
    const view = render(<SolveGuidance target={{ ...target, topicId: 'binary-search' }} name="Example"
      accountId="account" handle="tourist" onBack={back} />);
    fireEvent.change(screen.getByLabelText('Key invariant (optional)'), { target: { value: 'The answer remains in the interval.' } });
    fireEvent.change(screen.getByLabelText('Edge case (optional)'), { target: { value: 'An empty list.' } });
    expect(readReflectionHandoff('account', 'tourist')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open in mistake journal' }));
    expect(readReflectionHandoff('account', 'tourist')?.note)
      .toBe('Key invariant\nThe answer remains in the interval.\n\nEdge case\nAn empty list.');
    expect(back).toHaveBeenCalledOnce();
    view.unmount();
  });

  it('does not truncate or send a combined reflection beyond the journal limit', () => {
    const view = render(<SolveGuidance target={{ ...target, topicId: 'binary-search' }} name="Example"
      accountId="account" handle="tourist" onBack={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Reflection'), { target: { value: 'x'.repeat(1900) } });
    fireEvent.change(screen.getByLabelText('Key invariant (optional)'), { target: { value: 'y'.repeat(200) } });
    expect(screen.getByRole('status')).toHaveTextContent('over 2,000 characters');
    expect(screen.getByRole('button', { name: 'Open in mistake journal' })).toBeDisabled();
    expect(readReflectionHandoff('account', 'tourist')).toBeNull();
    view.unmount();
  });

  it('keeps the reflection in the editor when storage fails', () => {
    vi.mocked(sessionStorage.setItem).mockImplementationOnce(() => { throw new Error('Storage blocked'); });
    const back = vi.fn();
    render(<SolveGuidance target={target} name="Example" accountId={null} handle="" onBack={back} />);
    fireEvent.change(screen.getByLabelText('Technique to explore'), { target: { value: reflection.topicId } });
    fireEvent.change(screen.getByLabelText('Reflection'), { target: { value: reflection.note } });
    fireEvent.click(screen.getByRole('button', { name: 'Open in mistake journal' }));
    expect(screen.getByRole('alert')).toHaveTextContent('could not be handed off');
    expect(screen.getByLabelText('Reflection')).toHaveValue(reflection.note);
    expect(back).not.toHaveBeenCalled();
  });
});
