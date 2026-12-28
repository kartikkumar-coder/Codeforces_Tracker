import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SciFiHeader } from '@/app/components/SciFiHeader';

vi.mock('@/features/account/components/AccountControl', () => ({ AccountControl: () => null }));
vi.mock('@/features/appearance/components/AppearanceTrigger', () => ({ AppearanceTrigger: () => null }));
vi.mock('@/features/notifications/components/NotificationCenter', () => ({ NotificationCenter: () => null }));
vi.mock('@/features/feedback/FeedbackControl', () => ({ FeedbackControl: () => null }));

describe('handle search in the workspace header', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('opens from the keyboard, closes with Escape and restores focus', () => {
    vi.stubGlobal('innerWidth', 390);
    render(<SciFiHeader user={null} currentPage="practice" isLoading={false} onNavigate={vi.fn()} onSearch={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Open handle search' });
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('textbox', { name: 'Search user' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('submits a trimmed handle and closes the mobile field', () => {
    vi.stubGlobal('innerWidth', 390);
    const onSearch = vi.fn();
    render(<SciFiHeader user={null} currentPage="practice" isLoading={false} onNavigate={vi.fn()} onSearch={onSearch} />);
    const trigger = screen.getByRole('button', { name: 'Open handle search' });
    fireEvent.click(trigger);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search user' }), { target: { value: '  tourist  ' } });
    fireEvent.submit(screen.getByRole('search'));
    expect(onSearch).toHaveBeenCalledWith('tourist');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });
});
