import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import { RetryableLazySection } from '@/shared/components/errors/RetryableLazySection';

type SectionProps = { title: string };
function Section({ title }: SectionProps) { return <h2>{title}</h2>; }

describe('retryable lazy sections', () => {
  afterEach(() => vi.restoreAllMocks());

  it('retries a rejected import without losing adjacent workspace state', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi.fn<() => Promise<{ default: ComponentType<SectionProps> }>>()
      .mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'))
      .mockResolvedValueOnce({ default: Section });
    render(<><label>Workspace note<input defaultValue="" /></label>
      <RetryableLazySection label="Study guide" load={load} componentProps={{ title: 'Guide ready' }} /></>);
    const note = screen.getByRole('textbox', { name: 'Workspace note' });
    fireEvent.change(note, { target: { value: 'keep this' } });
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Retry study guide' }));
    expect(await screen.findByRole('heading', { name: 'Guide ready' })).toBeInTheDocument();
    expect(note).toHaveValue('keep this');
    expect(screen.getByRole('group', { name: 'Study guide' })).toHaveFocus();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('resets a failed section when the selected scope changes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi.fn<() => Promise<{ default: ComponentType<SectionProps> }>>()
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ default: Section });
    const { rerender } = render(<RetryableLazySection key="first" label="Recall checkpoint" load={load} componentProps={{ title: 'First' }} />);
    await screen.findByRole('alert');
    rerender(<RetryableLazySection key="second" label="Recall checkpoint" load={load} componentProps={{ title: 'Second' }} />);
    expect(await screen.findByRole('heading', { name: 'Second' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
