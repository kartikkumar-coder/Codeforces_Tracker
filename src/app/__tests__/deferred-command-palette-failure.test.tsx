import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DeferredCommandPalette } from '@/app/components/DeferredCommandPalette';

vi.mock('@/app/components/CommandPalette', () => { throw new Error('Module unavailable'); });

it('keeps the workspace available when the command module fails to load', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(<><button>Workspace control</button><DeferredCommandPalette /></>);
    const control = screen.getByRole('button', { name: 'Workspace control' });
    control.focus();
    act(() => window.dispatchEvent(new CustomEvent('cf-tracker:command-palette')));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    expect(control).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(control).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  } finally { errors.mockRestore(); }
});
