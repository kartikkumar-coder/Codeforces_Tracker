import { createContext, useContext, useEffect, useMemo, useCallback, useState, useRef, type ReactNode } from 'react';

export interface ShortcutAction {
  key: string;
  description: string;
  action: () => void;
  preventDefault?: boolean;
  stopPropagation?: boolean;
  category?: string;
}

export interface KeyboardShortcutsContextValue {
  shortcuts: ShortcutAction[];
  registerShortcut: (shortcut: ShortcutAction) => () => void;
  registerShortcuts: (shortcuts: ShortcutAction[]) => () => void;
  getShortcutsByCategory: (category: string) => ShortcutAction[];
  getAllCategories: () => string[];
}

const KeyboardShortcutsContext = createContext<KeyboardShortcutsContextValue | null>(null);
const MAX_CHORD_LENGTH = 4;

function normalizeKey(key: string): string {
  return key.length === 1 ? key.toUpperCase() : key;
}

function normalizeShortcutPart(part: string): string {
  const pieces = part.split('+').map(piece => piece.trim()).filter(Boolean);
  let hasPrimaryModifier = false;
  let hasShiftModifier = false;
  let hasAltModifier = false;
  let key = '';

  for (const piece of pieces) {
    const normalizedPiece = piece.toLowerCase();
    if (normalizedPiece === '⌘' || normalizedPiece === 'cmd' || normalizedPiece === 'meta' || normalizedPiece === 'ctrl' || normalizedPiece === 'control') {
      hasPrimaryModifier = true;
    } else if (normalizedPiece === 'shift') {
      hasShiftModifier = true;
    } else if (normalizedPiece === 'alt') {
      hasAltModifier = true;
    } else {
      key = normalizeKey(piece);
    }
  }

  const normalizedParts: string[] = [];
  if (hasPrimaryModifier) normalizedParts.push('Mod');
  if (hasShiftModifier) normalizedParts.push('Shift');
  if (hasAltModifier) normalizedParts.push('Alt');
  if (key) normalizedParts.push(key);
  return normalizedParts.join('+');
}

function normalizeShortcut(shortcut: string): string[] {
  return shortcut
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(normalizeShortcutPart);
}

function getEventKey(event: KeyboardEvent): string {
  const parts: string[] = [];
  if (event.metaKey || event.ctrlKey) parts.push('Mod');
  if (event.shiftKey) parts.push('Shift');
  if (event.altKey) parts.push('Alt');
  parts.push(normalizeKey(event.key));
  return parts.join('+');
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
}

function useLatestValue<T>(value: T) {
  const valueRef = useRef(value);

  useEffect(() => {
    valueRef.current = value;
  });

  return valueRef;
}

function serialiseDependencies(deps: readonly unknown[]): string {
  return deps.map(dep => {
    if (typeof dep === 'function' || typeof dep === 'symbol') return dep.toString();
    try {
      return JSON.stringify(dep) ?? String(dep);
    } catch {
      return String(dep);
    }
  }).join('\u001f');
}

export function KeyboardShortcutsProvider({ children }: { children: ReactNode }) {
  const [shortcuts, setShortcuts] = useState<ShortcutAction[]>([]);
  const pendingKeysRef = useRef<string[]>([]);

  const registerShortcut = useCallback((shortcut: ShortcutAction) => {
    setShortcuts(prev => [...prev, shortcut]);
    return () => {
      setShortcuts(prev => prev.filter(s => s !== shortcut));
    };
  }, []);

  const registerShortcuts = useCallback((newShortcuts: ShortcutAction[]) => {
    setShortcuts(prev => [...prev, ...newShortcuts]);
    return () => {
      setShortcuts(prev => prev.filter(s => !newShortcuts.includes(s)));
    };
  }, []);

  const getShortcutsByCategory = useCallback((category: string) => {
    return shortcuts.filter(s => s.category === category);
  }, [shortcuts]);

  const getAllCategories = useCallback(() => {
    const categories = shortcuts.map(s => s.category || 'Global').filter(Boolean);
    return [...new Set(categories)];
  }, [shortcuts]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;

      const eventKey = getEventKey(event);
      pendingKeysRef.current = [...pendingKeysRef.current, eventKey].slice(-MAX_CHORD_LENGTH);

      const singleKeyShortcut = shortcuts.find(shortcut => {
        const sequence = normalizeShortcut(shortcut.key);
        return sequence.length === 1 && sequence[0] === eventKey;
      });

      if (singleKeyShortcut) {
        if (singleKeyShortcut.preventDefault !== false) event.preventDefault();
        if (singleKeyShortcut.stopPropagation) event.stopPropagation();
        pendingKeysRef.current = [];
        singleKeyShortcut.action();
        return;
      }

      const chordShortcut = shortcuts.find(shortcut => {
        const sequence = normalizeShortcut(shortcut.key);
        if (sequence.length < 2 || sequence.length > pendingKeysRef.current.length) return false;
        const startIndex = pendingKeysRef.current.length - sequence.length;
        return sequence.every((key, index) => pendingKeysRef.current[startIndex + index] === key);
      });

      if (chordShortcut) {
        if (chordShortcut.preventDefault !== false) event.preventDefault();
        if (chordShortcut.stopPropagation) event.stopPropagation();
        pendingKeysRef.current = [];
        chordShortcut.action();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shortcuts]);

  const value = useMemo(() => ({
    shortcuts,
    registerShortcut,
    registerShortcuts,
    getShortcutsByCategory,
    getAllCategories,
  }), [shortcuts, registerShortcut, registerShortcuts, getShortcutsByCategory, getAllCategories]);

  return (
    <KeyboardShortcutsContext.Provider value={value}>
      {children}
    </KeyboardShortcutsContext.Provider>
  );
}

export function useKeyboardShortcuts() {
  const context = useContext(KeyboardShortcutsContext);
  if (!context) {
    throw new Error('useKeyboardShortcuts must be used within a KeyboardShortcutsProvider');
  }
  return context;
}

export function useShortcut(shortcut: ShortcutAction, deps: readonly unknown[] = []) {
  const { registerShortcut } = useKeyboardShortcuts();
  const shortcutRef = useLatestValue(shortcut);
  const depsKey = serialiseDependencies(deps);
  const shortcutSignature = [shortcut.key, shortcut.description, shortcut.preventDefault, shortcut.stopPropagation, shortcut.category].join('\u001e');

  useEffect(() => {
    const currentShortcut = shortcutRef.current;
    const unregister = registerShortcut({
      ...currentShortcut,
      action: () => shortcutRef.current.action(),
    });
    return unregister;
  }, [registerShortcut, shortcutRef, depsKey, shortcutSignature]);
}

export function useShortcuts(shortcuts: ShortcutAction[], deps: readonly unknown[] = []) {
  const { registerShortcuts } = useKeyboardShortcuts();
  const shortcutsRef = useLatestValue(shortcuts);
  const depsKey = serialiseDependencies(deps);
  const shortcutSignature = shortcuts
    .map(shortcut => [shortcut.key, shortcut.description, shortcut.preventDefault, shortcut.stopPropagation, shortcut.category].join('\u001e'))
    .join('\u001d');

  useEffect(() => {
    const registeredShortcuts = shortcutsRef.current.map((shortcut, index) => ({
      ...shortcut,
      action: () => {
        const currentShortcut = shortcutsRef.current[index];
        currentShortcut?.action();
      },
    }));
    const unregister = registerShortcuts(registeredShortcuts);
    return unregister;
  }, [registerShortcuts, shortcutsRef, depsKey, shortcutSignature]);
}
