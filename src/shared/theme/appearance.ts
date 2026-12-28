/**
 * Canonical appearance state for the CF Tracker webapp.
 *
 * One module-level singleton owns theme, colour scheme, atmosphere and motion.
 * The DOM is written from exactly one place (`applyAppearanceToDocument`), so the
 * `<html>` class, `data-atmosphere` and `data-motion` attributes can never drift
 * apart from the React state that mirrors this store.
 */

import { getReducedMotionSnapshot, subscribeReducedMotion } from '@/shared/hooks/useReducedMotion';
import { applyColorScheme, colorSchemes, getColorScheme } from '@/shared/theme/colorSchemes';
import type { ColorSchemeName } from '@/shared/theme/colorSchemes';
import type { AppearanceSyncBridge } from '@/shared/theme/appearanceSync';
import { createAppearanceSync, startAppearanceSync } from '@/shared/theme/appearanceSync';
import { applyMotionTokens } from '@/shared/theme/motion';

export type Theme = 'light' | 'dark';

export type AtmosphereId = 'meridian' | 'strata' | 'blueprint' | 'nebula' | 'contour' | 'void' | 'aurora' | 'circuit' | 'prism' | 'paper';

export type MotionLevel = 'full' | 'subtle' | 'off';

export interface AtmosphereSpec {
  readonly id: AtmosphereId;
  readonly label: string;
  readonly layerCount: number;
}

export interface MotionSpec {
  readonly id: MotionLevel;
  readonly label: string;
}

export const ATMOSPHERES: readonly AtmosphereSpec[] = [
  { id: 'meridian', label: 'Meridian', layerCount: 4 },
  { id: 'strata', label: 'Strata', layerCount: 4 },
  { id: 'blueprint', label: 'Blueprint', layerCount: 3 },
  { id: 'nebula', label: 'Nebula', layerCount: 4 },
  { id: 'contour', label: 'Contour', layerCount: 3 },
  { id: 'aurora', label: 'Aurora', layerCount: 2 },
  { id: 'circuit', label: 'Circuit', layerCount: 2 },
  { id: 'prism', label: 'Prism', layerCount: 2 },
  { id: 'paper', label: 'Paper', layerCount: 2 },
  { id: 'void', label: 'Void', layerCount: 0 },
];

export const MOTION_LEVELS: readonly MotionSpec[] = [
  { id: 'full', label: 'Full' },
  { id: 'subtle', label: 'Subtle' },
  { id: 'off', label: 'Off' },
];

export const APPEARANCE_STORAGE_KEYS = {
  theme: 'theme',
  colorScheme: 'colorScheme',
  atmosphere: 'atmosphere',
  motion: 'motion',
} as const;

export interface AppearanceState {
  readonly theme: Theme;
  readonly colorScheme: ColorSchemeName;
  readonly atmosphere: AtmosphereId;
  readonly motion: MotionLevel;
}

export interface AppearanceSnapshot extends AppearanceState {
  readonly effectiveMotion: MotionLevel;
}

/** The OS "reduce motion" preference always wins over the user motion preference. */
export function resolveEffectiveMotion(userLevel: MotionLevel, osReduced: boolean): MotionLevel {
  return osReduced ? 'off' : userLevel;
}

function readStored(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode, disabled cookies): keep the in-memory value.
    return;
  }
}

function isTheme(value: string): value is Theme {
  return value === 'light' || value === 'dark';
}

function isAtmosphereId(value: string): value is AtmosphereId {
  return ATMOSPHERES.some(spec => spec.id === value);
}

function isMotionLevel(value: string): value is MotionLevel {
  return MOTION_LEVELS.some(spec => spec.id === value);
}

function isColorSchemeName(value: string): value is ColorSchemeName {
  return Object.prototype.hasOwnProperty.call(colorSchemes, value);
}

function defaultTheme(): Theme {
  if (typeof window === 'undefined') return 'dark';
  if (typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readInitialState(): AppearanceState {
  const storedTheme = readStored(APPEARANCE_STORAGE_KEYS.theme);
  const storedColorScheme = readStored(APPEARANCE_STORAGE_KEYS.colorScheme);
  const storedAtmosphere = readStored(APPEARANCE_STORAGE_KEYS.atmosphere);
  const storedMotion = readStored(APPEARANCE_STORAGE_KEYS.motion);

  return {
    theme: storedTheme !== null && isTheme(storedTheme) ? storedTheme : defaultTheme(),
    colorScheme: storedColorScheme !== null && isColorSchemeName(storedColorScheme) ? storedColorScheme : 'default',
    atmosphere: storedAtmosphere !== null && isAtmosphereId(storedAtmosphere) ? storedAtmosphere : 'meridian',
    motion: storedMotion !== null && isMotionLevel(storedMotion) ? storedMotion : 'subtle',
  };
}

function createSnapshot(): AppearanceSnapshot {
  return {
    theme: state.theme,
    colorScheme: state.colorScheme,
    atmosphere: state.atmosphere,
    motion: state.motion,
    effectiveMotion: resolveEffectiveMotion(state.motion, osReducedMotion),
  };
}

/** The single DOM writer: theme class, atmosphere, effective motion and accent colour scheme. */
function applyAppearanceToDocument(next: AppearanceSnapshot): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  root.classList.add(next.theme);
  root.setAttribute('data-atmosphere', next.atmosphere);
  root.setAttribute('data-motion', next.effectiveMotion);
  applyMotionTokens(root);
  applyColorScheme(getColorScheme(next.colorScheme));
}

let state: AppearanceState = readInitialState();
let osReducedMotion = getReducedMotionSnapshot();
let snapshot: AppearanceSnapshot = createSnapshot();

const listeners = new Set<() => void>();

function refresh(): void {
  snapshot = createSnapshot();
  applyAppearanceToDocument(snapshot);
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isSameState(a: AppearanceState, b: AppearanceState): boolean {
  return a.theme === b.theme
    && a.colorScheme === b.colorScheme
    && a.atmosphere === b.atmosphere
    && a.motion === b.motion;
}

function updateState(next: AppearanceState, storageKey: string, storageValue: string): void {
  const changed = !isSameState(next, state);
  state = next;
  writeStored(storageKey, storageValue);
  if (changed) {
    refresh();
  }
}

function setTheme(theme: Theme): void {
  updateState({ ...state, theme }, APPEARANCE_STORAGE_KEYS.theme, theme);
}

function toggleTheme(): void {
  setTheme(state.theme === 'dark' ? 'light' : 'dark');
}

function setColorScheme(colorScheme: ColorSchemeName): void {
  updateState({ ...state, colorScheme }, APPEARANCE_STORAGE_KEYS.colorScheme, colorScheme);
}

function setAtmosphere(atmosphere: AtmosphereId): void {
  updateState({ ...state, atmosphere }, APPEARANCE_STORAGE_KEYS.atmosphere, atmosphere);
}

function setMotion(motion: MotionLevel): void {
  updateState({ ...state, motion }, APPEARANCE_STORAGE_KEYS.motion, motion);
}

/** Apply a coordinated look in one update, preserving the motion preference. */
function applyLook(look: Pick<AppearanceState, 'theme' | 'colorScheme' | 'atmosphere'>): void {
  const next = { ...state, ...look };
  const changed = !isSameState(next, state);
  state = next;
  writeStored(APPEARANCE_STORAGE_KEYS.theme, next.theme);
  writeStored(APPEARANCE_STORAGE_KEYS.colorScheme, next.colorScheme);
  writeStored(APPEARANCE_STORAGE_KEYS.atmosphere, next.atmosphere);
  if (changed) refresh();
}

/** Apply a full preference set with one notification, including motion. */
function applyPreferences(next: AppearanceState): void {
  const changed = !isSameState(next, state);
  state = { ...next };
  writeStored(APPEARANCE_STORAGE_KEYS.theme, next.theme);
  writeStored(APPEARANCE_STORAGE_KEYS.colorScheme, next.colorScheme);
  writeStored(APPEARANCE_STORAGE_KEYS.atmosphere, next.atmosphere);
  writeStored(APPEARANCE_STORAGE_KEYS.motion, next.motion);
  if (changed) refresh();
}

function cycleAtmosphere(): void {
  const index = ATMOSPHERES.findIndex(spec => spec.id === state.atmosphere);
  const next = ATMOSPHERES[(index + 1) % ATMOSPHERES.length];
  setAtmosphere(next.id);
}

function cycleMotion(): void {
  const index = MOTION_LEVELS.findIndex(spec => spec.id === state.motion);
  const next = MOTION_LEVELS[(index + 1) % MOTION_LEVELS.length];
  setMotion(next.id);
}

/** Re-reads the persisted preferences and the OS signal; used to reset the singleton. */
function reset(): void {
  state = readInitialState();
  osReducedMotion = getReducedMotionSnapshot();
  refresh();
}

export const appearanceStore = {
  getSnapshot: (): AppearanceSnapshot => snapshot,
  subscribe,
  setTheme,
  toggleTheme,
  setColorScheme,
  setAtmosphere,
  setMotion,
  applyLook,
  applyPreferences,
  cycleAtmosphere,
  cycleMotion,
  reset,
} as const;

applyAppearanceToDocument(snapshot);

subscribeReducedMotion(() => {
  const nextOsReduced = getReducedMotionSnapshot();
  if (nextOsReduced === osReducedMotion) return;
  osReducedMotion = nextOsReduced;
  refresh();
});

const appearanceBridge: AppearanceSyncBridge = {
  getState: () => {
    const snapshot = appearanceStore.getSnapshot();
    return {
      theme: snapshot.theme,
      colorScheme: snapshot.colorScheme,
      atmosphere: snapshot.atmosphere,
      motion: snapshot.motion,
    };
  },
  applyState: (next) => {
    appearanceStore.applyPreferences(next);
  },
};

const appearanceSync = createAppearanceSync(appearanceBridge);

startAppearanceSync(appearanceSync);

appearanceStore.subscribe(() => {
  void appearanceSync.push();
});
