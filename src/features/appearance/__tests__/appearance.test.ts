import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { act, cleanup, render, screen } from '@/testing/setup';
import { appearanceStore, resolveEffectiveMotion } from '@/shared/theme/appearance';
import { useTheme } from '@/shared/hooks/useTheme';

const storage = new Map<string, string>();

interface MediaQueryOverrides {
  readonly prefersDark?: boolean;
  readonly prefersReducedMotion?: boolean;
}

function installStorage(): void {
  vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
    storage.set(key, value);
  });
}

function installMatchMedia(overrides: MediaQueryOverrides = {}): void {
  const prefersDark = overrides.prefersDark ?? false;
  const prefersReducedMotion = overrides.prefersReducedMotion ?? false;

  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: query === '(prefers-color-scheme: dark)'
      ? prefersDark
      : query === '(prefers-reduced-motion: reduce)' && prefersReducedMotion,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function ThemeProbe() {
  const { theme, effectiveMotion } = useTheme();
  return createElement('span', {
    'data-testid': 'theme-probe',
    'data-theme': theme,
    'data-motion': effectiveMotion,
  });
}

beforeEach(() => {
  storage.clear();
  installStorage();
  installMatchMedia();
  appearanceStore.reset();
});

afterEach(() => {
  cleanup();
  appearanceStore.reset();
});

describe('appearance store defaults', () => {
  it('falls back to the OS colour scheme, meridian and subtle motion when nothing is stored', () => {
    const snapshot = appearanceStore.getSnapshot();

    expect(snapshot.theme).toBe('light');
    expect(snapshot.colorScheme).toBe('default');
    expect(snapshot.atmosphere).toBe('meridian');
    expect(snapshot.motion).toBe('subtle');
    expect(snapshot.effectiveMotion).toBe('subtle');
  });

  it('uses the dark theme when the OS prefers a dark colour scheme', () => {
    installMatchMedia({ prefersDark: true });
    appearanceStore.reset();

    expect(appearanceStore.getSnapshot().theme).toBe('dark');
  });
});

describe('appearance store persistence', () => {
  it('restores the stored theme, colour scheme, atmosphere and motion', () => {
    storage.set('theme', 'dark');
    storage.set('colorScheme', 'ocean');
    storage.set('atmosphere', 'blueprint');
    storage.set('motion', 'off');

    appearanceStore.reset();

    const snapshot = appearanceStore.getSnapshot();
    expect(snapshot.theme).toBe('dark');
    expect(snapshot.colorScheme).toBe('ocean');
    expect(snapshot.atmosphere).toBe('blueprint');
    expect(snapshot.motion).toBe('off');
  });

  it('persists every choice under its own storage key', () => {
    appearanceStore.setTheme('dark');
    appearanceStore.setColorScheme('ocean');
    appearanceStore.setAtmosphere('contour');
    appearanceStore.setMotion('subtle');

    expect(storage.get('theme')).toBe('dark');
    expect(storage.get('colorScheme')).toBe('ocean');
    expect(storage.get('atmosphere')).toBe('contour');
    expect(storage.get('motion')).toBe('subtle');
  });
});

describe('motion resolution', () => {
  it('lets the OS reduce-motion preference override the user motion preference', () => {
    expect(resolveEffectiveMotion('full', true)).toBe('off');
    expect(resolveEffectiveMotion('full', false)).toBe('full');
    expect(resolveEffectiveMotion('subtle', true)).toBe('off');
  });
});

describe('appearance DOM writer', () => {
  it('writes the theme class, atmosphere and effective motion to the document root', () => {
    appearanceStore.setTheme('light');
    appearanceStore.setAtmosphere('nebula');
    appearanceStore.setMotion('subtle');

    const root = document.documentElement;
    expect(root.classList.contains('light')).toBe(true);
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.getAttribute('data-atmosphere')).toBe('nebula');
    expect(root.getAttribute('data-motion')).toBe('subtle');
  });

  it('writes the OS-clamped motion instead of the raw user preference', () => {
    installMatchMedia({ prefersReducedMotion: true });
    appearanceStore.reset();
    appearanceStore.setMotion('full');

    expect(appearanceStore.getSnapshot().motion).toBe('full');
    expect(appearanceStore.getSnapshot().effectiveMotion).toBe('off');
    expect(document.documentElement.getAttribute('data-motion')).toBe('off');
  });
});

describe('appearance store resilience', () => {
  it('keeps the in-memory appearance when local storage is unavailable', () => {
    vi.mocked(localStorage.getItem).mockImplementation(() => {
      throw new Error('storage disabled');
    });
    vi.mocked(localStorage.setItem).mockImplementation(() => {
      throw new Error('storage disabled');
    });

    expect(() => appearanceStore.reset()).not.toThrow();
    expect(() => appearanceStore.setTheme('dark')).not.toThrow();

    expect(appearanceStore.getSnapshot().theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});

describe('useTheme adapter', () => {
  it('re-renders consumers when the canonical appearance changes', () => {
    render(createElement(ThemeProbe));
    expect(screen.getByTestId('theme-probe')).toHaveAttribute('data-theme', 'light');

    act(() => {
      appearanceStore.setTheme('dark');
    });

    expect(screen.getByTestId('theme-probe')).toHaveAttribute('data-theme', 'dark');
  });
});
