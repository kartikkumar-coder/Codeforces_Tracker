import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SolutionEditor } from '@/features/solve/components/SolutionEditor';
import { loadSolutionSyntax } from '@/features/solve/model/solutionSyntax';

vi.mock('@/features/solve/model/solutionSyntax', () => ({ loadSolutionSyntax: vi.fn() }));

const rects = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
const bounds = Object.getOwnPropertyDescriptor(Range.prototype, 'getBoundingClientRect');

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('IntersectionObserver', Observer);
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [] });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true, value: () => document.createElement('div').getBoundingClientRect(),
  });
});

afterEach(() => {
  cleanup();
  if (rects) Object.defineProperty(Range.prototype, 'getClientRects', rects);
  else Reflect.deleteProperty(Range.prototype, 'getClientRects');
  if (bounds) Object.defineProperty(Range.prototype, 'getBoundingClientRect', bounds);
  else Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function marker(language: string): Extension {
  return EditorView.contentAttributes.of({ 'data-syntax': language });
}

describe('on-demand editor syntax', () => {
  it('keeps edits and ignores an older language response after a switch', async () => {
    let finishCpp: ((extension: Extension) => void) | undefined;
    let finishPython: ((extension: Extension) => void) | undefined;
    vi.mocked(loadSolutionSyntax).mockImplementation(language => new Promise(resolve => {
      if (language === 'cpp17') finishCpp = resolve;
      else finishPython = resolve;
    }));
    const onChange = vi.fn();
    const { rerender, container } = render(<SolutionEditor language="cpp17" value="first" onChange={onChange} />);
    rerender(<SolutionEditor language="python3" value="first" onChange={onChange} />);
    await act(async () => finishPython?.(marker('python')));
    const content = screen.getByLabelText('Solution code editor');
    expect(content).toHaveAttribute('data-syntax', 'python');
    await act(async () => finishCpp?.(marker('cpp')));
    expect(content).toHaveAttribute('data-syntax', 'python');
    const view = EditorView.findFromDOM(container.querySelector('.cm-editor')!);
    expect(view).not.toBeNull();
    act(() => view?.dispatch({ changes: { from: 0, to: 5, insert: 'edited' } }));
    expect(onChange).toHaveBeenCalledWith('edited');
    rerender(<SolutionEditor language="python3" value="edited" onChange={onChange} />);
    expect(EditorView.findFromDOM(container.querySelector('.cm-editor')!)).toBe(view);
  });

  it('keeps the editor usable and retries after a syntax load failure', async () => {
    vi.mocked(loadSolutionSyntax).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(marker('java'));
    render(<SolutionEditor language="java17" value="class Main {}" onChange={vi.fn()} />);
    expect(await screen.findByText(/Syntax highlighting could not load/)).toBeInTheDocument();
    expect(screen.getByLabelText('Solution code editor')).toHaveTextContent('class Main {}');
    fireEvent.click(screen.getByRole('button', { name: 'Retry highlighting' }));
    await waitFor(() => expect(screen.getByLabelText('Solution code editor')).toHaveAttribute('data-syntax', 'java'));
    expect(loadSolutionSyntax).toHaveBeenCalledTimes(2);
  });
});
