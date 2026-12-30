import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DeferredCommandPalette } from '@/app/components/DeferredCommandPalette';

const gate = vi.hoisted(() => ({ resolve: null as (() => void) | null }));

vi.mock('@/app/components/CommandPalette', async () => {
  await new Promise<void>(resolve => { gate.resolve = resolve; });
  return { CommandPalette: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>Close palette</button> };
});

it('cancels a pending palette and reopens it without stealing focus', async () => {
  render(<><button>Original control</button><DeferredCommandPalette /></>);
  const original = screen.getByRole('button', { name: 'Original control' });
  original.focus();
  act(() => window.dispatchEvent(new CustomEvent('cf-tracker:command-palette')));
  expect(screen.getByRole('status')).toHaveTextContent('Opening command palette');
  await waitFor(() => expect(gate.resolve).toBeTypeOf('function'));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(original).toHaveFocus();
  await act(async () => gate.resolve?.());
  expect(screen.queryByRole('button', { name: 'Close palette' })).not.toBeInTheDocument();
  act(() => window.dispatchEvent(new CustomEvent('cf-tracker:command-palette')));
  const close = await screen.findByRole('button', { name: 'Close palette' });
  act(() => window.dispatchEvent(new CustomEvent('cf-tracker:command-palette')));
  fireEvent.click(close);
  expect(original).toHaveFocus();
  expect(screen.queryByRole('button', { name: 'Close palette' })).not.toBeInTheDocument();
});
