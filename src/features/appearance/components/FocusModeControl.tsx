import { useState } from 'react';
import { appearanceStore, ATMOSPHERES, type AppearanceState } from '@/shared/theme/appearance';
import { colorSchemes } from '@/shared/theme/colorSchemes';
import { useAccountStore } from '@/shared/state/accountStore';

function readPrevious(key: string): AppearanceState | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Partial<AppearanceState> | null;
    if (!value || !['light', 'dark'].includes(value.theme ?? '')
      || !Object.hasOwn(colorSchemes, value.colorScheme ?? '')
      || !ATMOSPHERES.some(item => item.id === value.atmosphere)
      || !['full', 'subtle', 'off'].includes(value.motion ?? '')) return null;
    return value as AppearanceState;
  } catch { return null; }
}

function FocusControl({ storageKey }: { storageKey: string }) {
  const [previous, setPrevious] = useState(() => readPrevious(storageKey));
  function toggle() {
    if (previous) {
      appearanceStore.applyPreferences(previous);
      setPrevious(null);
      try { sessionStorage.removeItem(storageKey); } catch { /* Storage may be disabled. */ }
    } else {
      const { theme, colorScheme, atmosphere, motion } = appearanceStore.getSnapshot();
      const before = { theme, colorScheme, atmosphere, motion };
      setPrevious(before);
      try { sessionStorage.setItem(storageKey, JSON.stringify(before)); } catch { /* Keep the in-memory restore. */ }
      appearanceStore.applyPreferences({ ...before, atmosphere: 'void', motion: 'off' });
    }
  }
  return <div className="appearance-studio__custom">
    <button type="button" className="appearance-studio__custom-toggle" onClick={toggle}>
      <span><strong>{previous ? 'Restore previous look' : 'Enable focus mode'}</strong>
        <small>{previous ? 'Restore the appearance saved before focus mode.' : 'Hide decorative backgrounds and turn motion off.'}</small></span>
    </button>
  </div>;
}

export function FocusModeControl() {
  const accountId = useAccountStore(state => state.account?.id ?? 'guest');
  const key = 'cf-focus-previous:' + encodeURIComponent(accountId);
  return <FocusControl key={key} storageKey={key} />;
}
