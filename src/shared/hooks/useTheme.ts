import { useCallback, useSyncExternalStore } from 'react';
import { appearanceStore } from '@/shared/theme/appearance';
import type { AtmosphereId, MotionLevel } from '@/shared/theme/appearance';
import type { ColorSchemeName } from '@/shared/theme/colorSchemes';

/**
 * Thin adapter over the canonical appearance store.
 *
 * The singleton owns persistence and the DOM writer; this hook only mirrors the
 * store into React and exposes the actions that mutate it.
 */
export function useTheme() {
  const snapshot = useSyncExternalStore(
    appearanceStore.subscribe,
    appearanceStore.getSnapshot,
    appearanceStore.getSnapshot
  );

  const toggleTheme = useCallback(() => appearanceStore.toggleTheme(), []);
  const setLightTheme = useCallback(() => appearanceStore.setTheme('light'), []);
  const setDarkTheme = useCallback(() => appearanceStore.setTheme('dark'), []);
  const setColorSchemeByName = useCallback((name: ColorSchemeName) => appearanceStore.setColorScheme(name), []);
  const setAtmosphereById = useCallback((id: AtmosphereId) => appearanceStore.setAtmosphere(id), []);
  const setMotionByLevel = useCallback((level: MotionLevel) => appearanceStore.setMotion(level), []);

  return {
    theme: snapshot.theme,
    colorScheme: snapshot.colorScheme,
    atmosphere: snapshot.atmosphere,
    motion: snapshot.motion,
    effectiveMotion: snapshot.effectiveMotion,
    toggleTheme,
    setLightTheme,
    setDarkTheme,
    setColorScheme: setColorSchemeByName,
    setAtmosphere: setAtmosphereById,
    setMotion: setMotionByLevel,
  };
}
