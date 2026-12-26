import type { AtmosphereId, Theme } from '@/shared/theme/appearance';
import type { ColorSchemeName } from '@/shared/theme/colorSchemes';

export type LookCollection = 'Focus' | 'Studio' | 'Expressive';

export interface AppearanceLook {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly collection: LookCollection;
  readonly theme: Theme;
  readonly colorScheme: ColorSchemeName;
  readonly atmosphere: AtmosphereId;
}

/** Curated combinations of the same settings available in Customize. */
export const APPEARANCE_LOOKS: readonly AppearanceLook[] = [
  { id: 'meridian', name: 'Meridian', description: 'The original violet workspace at night.', collection: 'Focus', theme: 'dark', colorScheme: 'default', atmosphere: 'meridian' },
  { id: 'graphite', name: 'Graphite', description: 'Quiet dark workspace with a precise grid.', collection: 'Focus', theme: 'dark', colorScheme: 'default', atmosphere: 'blueprint' },
  { id: 'porcelain', name: 'Porcelain', description: 'Clean daylight with a soft violet horizon.', collection: 'Focus', theme: 'light', colorScheme: 'default', atmosphere: 'meridian' },
  { id: 'terminal', name: 'Terminal', description: 'Green signals over a circuit board.', collection: 'Focus', theme: 'dark', colorScheme: 'emerald', atmosphere: 'circuit' },
  { id: 'field-notes', name: 'Field Notes', description: 'An airy dotted sheet with forest accents.', collection: 'Focus', theme: 'light', colorScheme: 'forest', atmosphere: 'paper' },
  { id: 'ocean-grid', name: 'Ocean Grid', description: 'Cool teal lines on a dark drafting grid.', collection: 'Focus', theme: 'dark', colorScheme: 'ocean', atmosphere: 'blueprint' },
  { id: 'ledger', name: 'Ledger', description: 'Warm amber against a ruled light surface.', collection: 'Focus', theme: 'light', colorScheme: 'amber', atmosphere: 'strata' },
  { id: 'alpine', name: 'Alpine', description: 'Mountain contours in cool blue light.', collection: 'Focus', theme: 'light', colorScheme: 'ocean', atmosphere: 'contour' },
  { id: 'oxide', name: 'Oxide', description: 'Red instrument traces on graphite.', collection: 'Focus', theme: 'dark', colorScheme: 'crimson', atmosphere: 'circuit' },
  { id: 'tidal', name: 'Tidal', description: 'Teal light drifting across a dark horizon.', collection: 'Studio', theme: 'dark', colorScheme: 'ocean', atmosphere: 'aurora' },
  { id: 'iris', name: 'Iris', description: 'Violet facets on a luminous canvas.', collection: 'Studio', theme: 'light', colorScheme: 'violet', atmosphere: 'prism' },
  { id: 'ember', name: 'Ember', description: 'Orange and pink over a warm horizon.', collection: 'Studio', theme: 'dark', colorScheme: 'sunset', atmosphere: 'meridian' },
  { id: 'botanical', name: 'Botanical', description: 'Layered green topography in daylight.', collection: 'Studio', theme: 'light', colorScheme: 'forest', atmosphere: 'contour' },
  { id: 'rose-quartz', name: 'Rose Quartz', description: 'Rose-tinted facets and pale surfaces.', collection: 'Studio', theme: 'light', colorScheme: 'rose', atmosphere: 'prism' },
  { id: 'gold-hour', name: 'Gold Hour', description: 'Amber ribbons over a warm canvas.', collection: 'Studio', theme: 'light', colorScheme: 'amber', atmosphere: 'aurora' },
  { id: 'indigo-ink', name: 'Indigo Ink', description: 'Deep indigo on a restrained ruled field.', collection: 'Studio', theme: 'dark', colorScheme: 'midnight', atmosphere: 'strata' },
  { id: 'monograph', name: 'Monograph', description: 'Violet ink on a minimal dotted sheet.', collection: 'Studio', theme: 'light', colorScheme: 'violet', atmosphere: 'paper' },
  { id: 'event-horizon', name: 'Event Horizon', description: 'Indigo and violet in a deep star field.', collection: 'Expressive', theme: 'dark', colorScheme: 'midnight', atmosphere: 'nebula' },
  { id: 'solar-flare', name: 'Solar Flare', description: 'Fiery orange ribbons in the dark.', collection: 'Expressive', theme: 'dark', colorScheme: 'sunset', atmosphere: 'aurora' },
  { id: 'laser-rose', name: 'Laser Rose', description: 'Electric rose facets on a dark field.', collection: 'Expressive', theme: 'dark', colorScheme: 'rose', atmosphere: 'prism' },
  { id: 'ion-storm', name: 'Ion Storm', description: 'Violet light scattered through space.', collection: 'Expressive', theme: 'dark', colorScheme: 'violet', atmosphere: 'nebula' },
  { id: 'deep-current', name: 'Deep Current', description: 'Ocean contours across a midnight field.', collection: 'Expressive', theme: 'dark', colorScheme: 'ocean', atmosphere: 'contour' },
  { id: 'solar-glass', name: 'Solar Glass', description: 'Crimson and amber cut into bright facets.', collection: 'Expressive', theme: 'light', colorScheme: 'crimson', atmosphere: 'prism' },
  { id: 'phosphor', name: 'Phosphor', description: 'Emerald glow against a distant star field.', collection: 'Expressive', theme: 'dark', colorScheme: 'emerald', atmosphere: 'nebula' },
  { id: 'violet-wave', name: 'Violet Wave', description: 'Sweeping violet light in a bright workspace.', collection: 'Expressive', theme: 'light', colorScheme: 'violet', atmosphere: 'aurora' },
];

export function matchesLook(look: AppearanceLook, state: Pick<AppearanceLook, 'theme' | 'colorScheme' | 'atmosphere'>): boolean {
  return look.theme === state.theme && look.colorScheme === state.colorScheme && look.atmosphere === state.atmosphere;
}
