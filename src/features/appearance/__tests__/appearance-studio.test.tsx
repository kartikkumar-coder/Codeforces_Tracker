import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AppearanceStudio } from '@/features/appearance/components/AppearanceStudio';
import { appearanceStore, ATMOSPHERES } from '@/shared/theme/appearance';
import { APPEARANCE_LOOKS } from '@/shared/theme/appearanceLooks';
import { colorSchemes, workspaceColorVariables } from '@/shared/theme/colorSchemes';
import { FocusModeControl } from '@/features/appearance/components/FocusModeControl';

afterEach(() => {
  cleanup();
  appearanceStore.reset();
});

describe('Appearance Studio', () => {
  it('offers unique, valid looks and surface tokens for every combination', () => {
    expect(new Set(APPEARANCE_LOOKS.map(look => look.id)).size).toBe(APPEARANCE_LOOKS.length);
    expect(new Set(APPEARANCE_LOOKS.map(look => [look.theme, look.colorScheme, look.atmosphere].join('/'))).size)
      .toBe(APPEARANCE_LOOKS.length);
    for (const look of APPEARANCE_LOOKS) {
      expect(ATMOSPHERES.some(item => item.id === look.atmosphere)).toBe(true);
      expect(colorSchemes[look.colorScheme]).toBeDefined();
      expect(workspaceColorVariables(colorSchemes[look.colorScheme], look.theme)['--background']).toMatch(/^\d+ \d+ \d+$/);
    }
  });

  it('filters looks, applies a complete look, and keeps motion unchanged', () => {
    appearanceStore.setMotion('off');
    render(<AppearanceStudio />);
    fireEvent.click(screen.getByRole('button', { name: /Expressive/ }));
    expect(screen.getAllByRole('radio')).toHaveLength(APPEARANCE_LOOKS.filter(look => look.collection === 'Expressive').length);
    fireEvent.click(screen.getByRole('radio', { name: /Event Horizon/ }));
    expect(appearanceStore.getSnapshot()).toMatchObject({
      theme: 'dark', colorScheme: 'midnight', atmosphere: 'nebula', motion: 'off',
    });
    expect(screen.getByRole('radio', { name: /Event Horizon/ })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Customize details/ }));
    expect(screen.getByRole('radiogroup', { name: 'Motion' })).toBeVisible();
  });

  it('applies a coordinated look in a single store notification', () => {
    const listener = vi.fn();
    const unsubscribe = appearanceStore.subscribe(listener);
    appearanceStore.applyLook({ theme: 'dark', colorScheme: 'ocean', atmosphere: 'aurora' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(document.documentElement).toHaveAttribute('data-atmosphere', 'aurora');
    unsubscribe();
  });

  it('restores the previous look and motion after leaving and reopening focus mode', () => {
    const saved = new Map<string, string>();
    vi.mocked(sessionStorage.getItem).mockImplementation(key => saved.get(key) ?? null);
    vi.mocked(sessionStorage.setItem).mockImplementation((key, value) => { saved.set(key, value); });
    vi.mocked(sessionStorage.removeItem).mockImplementation(key => { saved.delete(key); });
    appearanceStore.applyPreferences({ theme: 'dark', colorScheme: 'ocean', atmosphere: 'aurora', motion: 'full' });
    const view = render(<FocusModeControl />);
    fireEvent.click(screen.getByRole('button', { name: /Enable focus mode/ }));
    expect(appearanceStore.getSnapshot()).toMatchObject({ atmosphere: 'void', motion: 'off' });
    view.unmount();
    render(<FocusModeControl />);
    fireEvent.click(screen.getByRole('button', { name: /Restore previous look/ }));
    expect(appearanceStore.getSnapshot()).toMatchObject({
      theme: 'dark', colorScheme: 'ocean', atmosphere: 'aurora', motion: 'full',
    });
    vi.mocked(sessionStorage.getItem).mockReset().mockReturnValue(null);
    vi.mocked(sessionStorage.setItem).mockReset();
    vi.mocked(sessionStorage.removeItem).mockReset();
  });
});
