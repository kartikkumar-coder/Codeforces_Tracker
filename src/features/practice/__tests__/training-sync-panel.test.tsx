import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TrainingSyncPanel } from '@/features/practice/components/TrainingSyncPanel';
import type { useTrainingSync } from '@/features/practice/model/useTrainingSync';

function actions(): ReturnType<typeof useTrainingSync> {
  return { enabled: false, status: 'off', message: null, enable: vi.fn(), disable: vi.fn(),
    retry: vi.fn(), useRemote: vi.fn(), keepLocal: vi.fn(), deleteRemote: vi.fn() };
}

describe('training sync controls', () => {
  it('requires sign-in and an explicit confirmation before deleting', () => {
    const sync = actions();
    const { rerender } = render(<TrainingSyncPanel accountAvailable={false} sync={sync} />);
    expect(screen.queryByRole('button', { name: 'Enable training sync' })).toBeNull();
    rerender(<TrainingSyncPanel accountAvailable sync={sync} />);
    fireEvent.click(screen.getByRole('button', { name: 'Enable training sync' }));
    expect(sync.enable).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Delete server copy' }));
    expect(sync.deleteRemote).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete server copy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm server deletion' }));
    expect(sync.deleteRemote).toHaveBeenCalledOnce();
  });

  it('offers both conflict choices and a retry for offline sync', () => {
    const sync = { ...actions(), enabled: true, status: 'conflict' as const };
    const { rerender } = render(<TrainingSyncPanel accountAvailable sync={sync} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use server copy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep this browser’s copy' }));
    expect(sync.useRemote).toHaveBeenCalledOnce();
    expect(sync.keepLocal).toHaveBeenCalledOnce();
    rerender(<TrainingSyncPanel accountAvailable sync={{ ...sync, status: 'offline' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry sync' }));
    expect(sync.retry).toHaveBeenCalledOnce();
  });
});
