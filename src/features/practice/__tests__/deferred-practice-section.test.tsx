import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeferredPracticeSection } from '@/features/practice/components/DeferredPracticeSection';

let notify: IntersectionObserverCallback;
const observe = vi.fn();
const disconnect = vi.fn();
const load = vi.fn(async () => ({ default: ({ value }: { value: string }) => <p>{value}</p> }));
const props = { label: 'Weekly dashboard', anchorId: 'weekly-dashboard', load, componentProps: { value: 'Weekly content' } };

beforeEach(() => {
  window.history.replaceState({}, '', '/practice');
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { notify = callback; }
    observe = observe;
    disconnect = disconnect;
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); window.history.replaceState({}, '', '/'); });

describe('deferred Practice sections', () => {
  it('loads once when near the viewport and keeps the section mounted', async () => {
    render(<DeferredPracticeSection {...props} />);
    expect(load).not.toHaveBeenCalled();
    act(() => notify([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(load).not.toHaveBeenCalled();
    act(() => notify([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(await screen.findByText('Weekly content')).toBeInTheDocument();
    expect(load).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalled();
  });

  it('opens direct links and subsequent hash changes without waiting for a scroll', async () => {
    const view = render(<DeferredPracticeSection {...props} />);
    window.history.replaceState({}, '', '/practice#weekly-dashboard');
    act(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
    expect(await screen.findByText('Weekly content')).toBeInTheDocument();
    view.unmount();
    render(<DeferredPracticeSection {...props} />);
    expect(await screen.findByText('Weekly content')).toBeInTheDocument();
  });

  it('opens for a draft and remains open when the draft closes', async () => {
    const view = render(<DeferredPracticeSection {...props} />);
    view.rerender(<DeferredPracticeSection {...props} force />);
    expect(await screen.findByText('Weekly content')).toBeInTheDocument();
    view.rerender(<DeferredPracticeSection {...props} />);
    expect(screen.getByText('Weekly content')).toBeInTheDocument();
    expect(load).toHaveBeenCalledOnce();
  });

  it('supports keyboard activation and browsers without intersection observation', async () => {
    const view = render(<DeferredPracticeSection {...props} />);
    const button = screen.getByRole('button', { name: 'Load weekly dashboard' });
    button.focus();
    fireEvent.click(button);
    await screen.findByText('Weekly content');
    view.unmount();
    vi.stubGlobal('IntersectionObserver', undefined);
    render(<DeferredPracticeSection {...props} />);
    await waitFor(() => expect(screen.getByText('Weekly content')).toBeInTheDocument());
  });
});
