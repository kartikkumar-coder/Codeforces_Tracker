import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AccountControl } from '@/features/account/components/AccountControl';
import { useAccountStore } from '@/shared/state/accountStore';

afterEach(cleanup);

describe('account menu keyboard access', () => {
  it('opens at the requested end, moves between items, and restores focus on Escape', () => {
    useAccountStore.setState({
      status: 'authenticated',
      account: { id: 'test', email: 'test@example.test', isAdmin: false, createdAt: '', lastLoginAt: null },
    });
    render(<AccountControl />);
    const trigger = screen.getByRole('button', { name: /Account menu/ });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(screen.getByRole('menuitem', { name: 'Notification settings' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
