/**
 * Reading the production atmosphere stylesheet through the CSSOM.
 *
 * The cascade regression guard needs to know which atmosphere art rules the browser would apply
 * to a given layer. That means asking the CSS engine - not grepping the stylesheet - so these
 * helpers read `document.styleSheets` and evaluate the real selectors against the real DOM.
 */

export interface ArtRule {
  readonly atmosphereId: string;
  readonly selectorText: string;
}

function hasStyleDeclaration(value: unknown): value is CSSStyleDeclaration {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getPropertyValue' in value &&
    typeof value.getPropertyValue === 'function'
  );
}

function isSelectorRule(rule: CSSRule): rule is CSSStyleRule {
  return (
    'selectorText' in rule &&
    typeof rule.selectorText === 'string' &&
    'style' in rule &&
    hasStyleDeclaration(rule.style)
  );
}

function atmosphereIdOf(selectorText: string): string | null {
  const atmosphereId = /^\[data-atmosphere=['"]?([a-z]+)['"]?\]/.exec(selectorText)?.[1];
  return atmosphereId === undefined ? null : atmosphereId;
}

/** Every atmosphere art rule of the production stylesheet, as parsed by the CSSOM. */
export function collectArtRules(): ArtRule[] {
  const artRules: ArtRule[] = [];

  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) {
      if (!isSelectorRule(rule)) continue;
      const atmosphereId = atmosphereIdOf(rule.selectorText);
      if (atmosphereId === null) continue;
      artRules.push({ atmosphereId, selectorText: rule.selectorText });
    }
  }

  return artRules;
}

/** The atmosphere ids whose art rules the CSS engine matches against the given element. */
export function matchedAtmosphereIds(artRules: readonly ArtRule[], element: Element): string[] {
  const matched = artRules
    .filter(rule => element.matches(rule.selectorText))
    .map(rule => rule.atmosphereId);
  return Array.from(new Set(matched));
}

/**
 * The background colours the production stylesheet declares for the preview swatch frame.
 *
 * Read from the CSSOM's AUTHORED values, which every engine preserves verbatim, so the assertion
 * holds in jsdom and in a browser alike - a computed value would resolve to `rgb(15, 18, 25)` in a
 * browser but stay `rgb(var(--background))` in jsdom.
 */
export function declaredPreviewBaseColors(): string[] {
  const declared: string[] = [];

  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) {
      if (!isSelectorRule(rule)) continue;
      if (!rule.selectorText.includes('[data-atmosphere-preview]')) continue;
      const value = rule.style.getPropertyValue('background-color');
      if (value !== '') declared.push(value);
    }
  }

  return declared;
}
