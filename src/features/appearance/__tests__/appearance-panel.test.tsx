import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@/testing/setup';
import { appearanceStore, ATMOSPHERES } from '@/shared/theme/appearance';
import { colorSchemeList } from '@/shared/theme/colorSchemes';
import { AppearancePanel } from '@/features/appearance/components/AppearancePanel';
import { AppearanceTrigger } from '@/features/appearance/components/AppearanceTrigger';

const storage = new Map<string, string>();

function installStorage(): void {
  vi.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
    storage.set(key, value);
  });
}

function installMatchMedia(prefersReducedMotion = false): void {
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' && prefersReducedMotion,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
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

describe('background choice', () => {
  it('offers one radio per atmosphere and marks the current one as checked', () => {
    render(<AppearancePanel />);

    const group = screen.getByRole('radiogroup', { name: 'Background' });
    const radios = within(group).getAllByRole('radio');

    expect(radios).toHaveLength(ATMOSPHERES.length);
    expect(radios.find(radio => radio.getAttribute('value') === 'meridian')).toBeChecked();
  });

  it('changes the atmosphere when another radio is chosen', () => {
    render(<AppearancePanel />);

    fireEvent.click(screen.getByRole('radio', { name: 'Nebula' }));

    expect(appearanceStore.getSnapshot().atmosphere).toBe('nebula');
    expect(document.documentElement.getAttribute('data-atmosphere')).toBe('nebula');
  });
});

describe('motion choice', () => {
  it('offers one radio per motion level and marks the current one as checked', () => {
    render(<AppearancePanel />);

    const group = screen.getByRole('radiogroup', { name: 'Motion' });
    const radios = within(group).getAllByRole('radio');

    expect(radios).toHaveLength(3);
    expect(radios.find(radio => radio.getAttribute('value') === 'subtle')).toBeChecked();
  });

  it('changes the motion level when another radio is chosen', () => {
    render(<AppearancePanel />);

    fireEvent.click(screen.getByRole('radio', { name: /Off/ }));

    expect(appearanceStore.getSnapshot().motion).toBe('off');
    expect(document.documentElement.getAttribute('data-motion')).toBe('off');
  });

  it('explains that the system preference overrides the choice when reduced motion is on', () => {
    installMatchMedia(true);
    appearanceStore.reset();

    render(<AppearancePanel />);

    expect(screen.getByRole('status')).toHaveTextContent(/system asks for reduced motion/i);
    expect(screen.getByText('off')).toBeInTheDocument();
  });

  it('shows no override notice when the system does not ask for reduced motion', () => {
    render(<AppearancePanel />);

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('accent choice', () => {
  it('offers one radio per colour scheme', () => {
    render(<AppearancePanel />);

    const group = screen.getByRole('radiogroup', { name: 'Accent' });

    expect(within(group).getAllByRole('radio')).toHaveLength(colorSchemeList.length);
  });
});

describe('two mounted choosers stay independent', () => {
  it('gives each panel its own native radio group, so one selection cannot move the other', () => {
    render(
      <>
        <AppearancePanel />
        <AppearancePanel />
      </>
    );

    const groups = screen.getAllByRole('radiogroup', { name: 'Background' });
    expect(groups).toHaveLength(2);

    const firstNames = within(groups[0]).getAllByRole('radio').map(radio => radio.getAttribute('name'));
    const secondNames = within(groups[1]).getAllByRole('radio').map(radio => radio.getAttribute('name'));

    expect(new Set(firstNames).size).toBe(1);
    expect(new Set(secondNames).size).toBe(1);
    expect(firstNames[0]).not.toBe(secondNames[0]);

    fireEvent.click(within(groups[0]).getByRole('radio', { name: 'Nebula' }));

    const firstChecked = within(groups[0]).getAllByRole('radio').filter(radio => (radio as HTMLInputElement).checked);
    const secondChecked = within(groups[1]).getAllByRole('radio').filter(radio => (radio as HTMLInputElement).checked);

    expect(firstChecked).toHaveLength(1);
    expect(secondChecked).toHaveLength(1);
    expect(firstChecked[0].getAttribute('value')).toBe('nebula');
    expect(secondChecked[0].getAttribute('value')).toBe('nebula');
  });
});

describe('appearance trigger', () => {
  it('exposes its expanded state and opens the panel on activation', async () => {
    render(<AppearanceTrigger />);
    const trigger = screen.getByRole('button', { name: 'Appearance' });

    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('group', { name: 'Appearance' })).toBeInTheDocument();
    expect(await screen.findByRole('radiogroup', { name: 'Background' })).toBeVisible();
  });
  it('closes on Escape and returns focus to the trigger', () => {
    render(<AppearanceTrigger />);
    const trigger = screen.getByRole('button', { name: 'Appearance' });

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(trigger);
  });
});
