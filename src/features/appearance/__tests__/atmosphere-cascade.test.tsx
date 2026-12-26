import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@/testing/setup';
import { appearanceStore, ATMOSPHERES, type AtmosphereId } from '@/shared/theme/appearance';
import { AppearancePanel } from '@/features/appearance/components/AppearancePanel';
import { Atmosphere } from '@/features/appearance/components/Atmosphere';
import {
  collectArtRules,
  declaredPreviewBaseColors,
  matchedAtmosphereIds,
} from '@/testing/fixtures/atmosphere-cssom';
import '@/features/appearance/styles/atmosphere.css';

/**
 * Regression guard for the atmosphere art cascade.
 *
 * The production stylesheet paints every atmosphere layer through a rule that
 * is scoped by the `[data-atmosphere]` attribute of an ANCESTOR. The document
 * level selection lives on `<html>`, so a bare descendant selector lets the
 * selected atmosphere's art rules match the preview swatches of every other
 * atmosphere. These tests exercise the real stylesheet through the CSSOM and
 * the real DOM, so they fail while that leak exists and pass once the art
 * rules are scoped to the element that declares the atmosphere.
 */

/** The stylesheet ships one art rule per atmosphere layer. */
const ART_RULE_COUNT = 26;

const storage = new Map<string, string>();

interface Swatch {
  readonly id: AtmosphereId;
  readonly layers: readonly HTMLElement[];
}

interface ResolvedArt {
  readonly background: string;
  readonly backgroundImage: string;
}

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

function requireElement<T extends Element>(element: T | null, description: string): T {
  if (element === null) throw new Error(`${description} is missing`);
  return element;
}

function requireAttribute(element: Element, name: string): string {
  const value = element.getAttribute(name);
  if (value === null) throw new Error(`element is missing the "${name}" attribute`);
  return value;
}

function swatchOf(container: HTMLElement, id: AtmosphereId): Swatch {
  const frame = requireElement(
    container.querySelector(`[data-atmosphere-preview="${id}"]`),
    `preview swatch for atmosphere "${id}"`
  );
  const layers = Array.from(frame.querySelectorAll<HTMLElement>('.atmosphere__layer'));
  return { id, layers };
}

function resolveArt(layer: HTMLElement): ResolvedArt {
  const style = getComputedStyle(layer);
  return { background: style.background, backgroundImage: style.backgroundImage };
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

describe('atmosphere art cascade', () => {
  it('keeps every atmosphere layer a direct child of the element that declares its atmosphere', () => {
    const { container } = render(<AppearancePanel />);
    const layers = Array.from(container.querySelectorAll<HTMLElement>('.atmosphere__layer'));

    expect(layers.length).toBeGreaterThan(0);

    for (const layer of layers) {
      const parent = requireElement(layer.parentElement, 'atmosphere layer parent');
      const frame = requireElement(
        layer.closest('[data-atmosphere-preview]'),
        'atmosphere preview frame'
      );

      expect(parent.classList.contains('atmosphere')).toBe(true);
      expect(parent.getAttribute('data-atmosphere')).toBe(
        requireAttribute(frame, 'data-atmosphere-preview')
      );
      expect(frame.querySelector('.atmosphere')).toBe(parent);
    }
  });

  it("matches only its own atmosphere's art rules", () => {
    const artRules = collectArtRules();
    expect(
      artRules,
      'the production atmosphere stylesheet must expose all 26 art rules'
    ).toHaveLength(ART_RULE_COUNT);

    const { container } = render(<AppearancePanel />);

    act(() => {
      appearanceStore.setAtmosphere('contour');
    });

    for (const spec of ATMOSPHERES) {
      const swatch = swatchOf(container, spec.id);

      swatch.layers.forEach((layer, index) => {
        const matchedIds = matchedAtmosphereIds(artRules, layer);
        const foreignIds = matchedIds.filter(id => id !== spec.id);

        expect(
          matchedIds,
          `swatch "${spec.id}" layer ${index} matched a foreign atmosphere art rule: ${foreignIds.join(', ')}`
        ).toEqual([spec.id]);
      });
    }
  });

  it("keeps a swatch's resolved art identical when the document-level selection changes", () => {
    const { container } = render(<AppearancePanel />);

    for (const spec of ATMOSPHERES) {
      const swatch = swatchOf(container, spec.id);

      act(() => {
        appearanceStore.setAtmosphere(spec.id);
      });
      const own = swatch.layers.map(layer => resolveArt(layer));

      act(() => {
        appearanceStore.setAtmosphere('contour');
      });
      const selected = swatch.layers.map(layer => resolveArt(layer));

      swatch.layers.forEach((_, index) => {
        const payload = `${own[index].background} ${own[index].backgroundImage}`;

        expect(
          payload,
          `swatch "${spec.id}" layer ${index} must resolve real CSS art`
        ).toContain('gradient');
        expect(
          own[index],
          `swatch "${spec.id}" layer ${index} changed its resolved art when the document-level atmosphere became "contour": the foreign "contour" art rule leaked in`
        ).toEqual(selected[index]);
      });
    }
  });

  it('paints every preview swatch on the app background so it cannot inherit the page tint', () => {
    const { container } = render(<AppearancePanel />);

    for (const spec of ATMOSPHERES) {
      const frame = requireElement(
        container.querySelector(`[data-atmosphere-preview="${spec.id}"]`),
        `preview swatch frame for atmosphere "${spec.id}"`
      );

      const backgroundColor = getComputedStyle(frame).backgroundColor;

      expect(
        backgroundColor,
        `preview swatch "${spec.id}" must sit on an opaque base, not on the page behind the chooser`
      ).not.toBe('');
      expect(
        backgroundColor,
        `preview swatch "${spec.id}" must sit on an opaque base, not on the page behind the chooser`
      ).not.toMatch(/transparent|rgba\(\s*0[\s,]+0[\s,]+0[\s,]+0\s*\)/i);
    }

    expect(
      declaredPreviewBaseColors(),
      'the production stylesheet must declare the preview base with the app background token'
    ).toEqual(['rgb(var(--background))']);
  });

  it('still paints the selected atmosphere for the app-root instance', () => {
    const artRules = collectArtRules();
    expect(
      artRules,
      'the production atmosphere stylesheet must expose all 26 art rules'
    ).toHaveLength(ART_RULE_COUNT);

    const { container } = render(
      <>
        <AppearancePanel />
        <Atmosphere atmosphere="meridian" motion="full" />
      </>
    );
    const appRoot = requireElement(
      container.querySelector(':scope > .atmosphere'),
      'app-root atmosphere'
    );
    const layer = requireElement(
      appRoot.querySelector<HTMLElement>('.atmosphere__layer[data-layer="0"]'),
      'app-root layer 0'
    );

    act(() => {
      appearanceStore.setAtmosphere('meridian');
    });
    expect(
      matchedAtmosphereIds(artRules, layer),
      'the selected app-root atmosphere must be painted by exactly its own art rule'
    ).toEqual(['meridian']);

    act(() => {
      appearanceStore.setAtmosphere('contour');
    });
    expect(
      matchedAtmosphereIds(artRules, layer),
      'the app-root instance must stay governed by its own art rule even when another atmosphere is selected'
    ).toEqual(['meridian']);
  });
});
