import { useId, useState, type CSSProperties } from 'react';
import { Check, ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useTheme } from '@/shared/hooks/useTheme';
import { appearanceStore, type AtmosphereId, type Theme } from '@/shared/theme/appearance';
import { APPEARANCE_LOOKS, matchesLook, type LookCollection } from '@/shared/theme/appearanceLooks';
import { getColorScheme, workspaceColorVariables, type ColorSchemeName } from '@/shared/theme/colorSchemes';
import { Atmosphere } from '@/features/appearance/components/Atmosphere';
import { AccentSection, BackgroundSection, MotionSection, ThemeSection } from '@/features/appearance/components/AppearancePanel';
import { FocusModeControl } from '@/features/appearance/components/FocusModeControl';

type Look = { theme: Theme; colorScheme: ColorSchemeName; atmosphere: AtmosphereId };
type Filter = 'All looks' | LookCollection;
const FILTERS: readonly Filter[] = ['All looks', 'Focus', 'Studio', 'Expressive'];

/** A miniature workspace using the actual surface tokens and atmosphere layers. */
function WorkspacePreview({ look, large = false }: { look: Look; large?: boolean }) {
  const variables = workspaceColorVariables(getColorScheme(look.colorScheme), look.theme) as CSSProperties;
  return (
    <div className={`appearance-art${large ? ' appearance-art--large' : ''}`} style={variables} aria-hidden="true">
      <Atmosphere atmosphere={look.atmosphere} motion="off" />
      <div className="appearance-art__window">
        <div className="appearance-art__rail">
          <span className="appearance-art__logo" />
          <span className="appearance-art__rail-line appearance-art__rail-line--active" />
          <span className="appearance-art__rail-line" />
          <span className="appearance-art__rail-line" />
        </div>
        <div className="appearance-art__body">
          <div className="appearance-art__top"><span /><i /></div>
          <div className="appearance-art__panels">
            <div className="appearance-art__chart">
              <span className="appearance-art__caption">Rating</span>
              <svg viewBox="0 0 160 48" preserveAspectRatio="none">
                <path d="M0 39H160 M0 23H160 M0 7H160" stroke="rgb(var(--card-border))" strokeWidth="1" />
                <path d="M0 42 L18 35 L34 38 L52 24 L68 28 L84 20 L100 24 L118 12 L137 16 L160 4 L160 48 L0 48Z" fill="rgb(var(--primary) / .15)" />
                <path d="M0 42 L18 35 L34 38 L52 24 L68 28 L84 20 L100 24 L118 12 L137 16 L160 4" fill="none" stroke="rgb(var(--primary))" strokeWidth="2.5" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="appearance-art__stat"><span /><i /><i /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppearanceStudio() {
  const { theme, colorScheme, atmosphere } = useTheme();
  const [filter, setFilter] = useState<Filter>('All looks');
  const [customize, setCustomize] = useState(false);
  const group = useId();
  const current = { theme, colorScheme, atmosphere };
  const selected = APPEARANCE_LOOKS.find(look => matchesLook(look, current));
  const visible = APPEARANCE_LOOKS.filter(look => filter === 'All looks' || look.collection === filter);

  return (
    <section className="appearance-studio" aria-label="Appearance studio">
      <div className="appearance-studio__hero">
        <WorkspacePreview look={current} large />
        <div className="appearance-studio__hero-copy">
          <span className="appearance-studio__eyebrow">Workspace preview</span>
          <h2>{selected?.name ?? 'Custom look'}</h2>
          <p>{selected?.description ?? 'Your own combination of theme, palette and background.'}</p>
          <div className="appearance-studio__meta">
            <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
            <span>{getColorScheme(colorScheme).label}</span>
            <span>{atmosphere.charAt(0).toUpperCase() + atmosphere.slice(1)}</span>
          </div>
        </div>
      </div>

      <div className="appearance-studio__heading">
        <div><h3>Explore looks</h3><p>Choose a complete look. Changes apply immediately.</p></div>
        <button className="appearance-studio__reset" type="button" onClick={() => appearanceStore.applyLook({ theme: 'light', colorScheme: 'default', atmosphere: 'meridian' })}>
          <RotateCcw size={15} /> Reset look
        </button>
      </div>
      <div className="appearance-studio__filters" aria-label="Filter looks">
        {FILTERS.map(item => (
          <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>
            {item} <span>{item === 'All looks' ? APPEARANCE_LOOKS.length : APPEARANCE_LOOKS.filter(look => look.collection === item).length}</span>
          </button>
        ))}
      </div>
      <fieldset className="appearance-studio__gallery">
        <legend className="sr-only">Workspace looks</legend>
        {visible.map(look => {
          const active = matchesLook(look, current);
          return (
            <label key={look.id} className="appearance-look" data-selected={active}>
              <input type="radio" name={group} checked={active} onChange={() => appearanceStore.applyLook({
                theme: look.theme, colorScheme: look.colorScheme, atmosphere: look.atmosphere,
              })} className="appearance-look__input" />
              <WorkspacePreview look={look} />
              <span className="appearance-look__copy">
                <span className="appearance-look__title">{look.name}{active && <Check size={16} aria-label="Selected" />}</span>
                <span className="appearance-look__description">{look.description}</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      <FocusModeControl />
      <div className="appearance-studio__custom">
        <button type="button" className="appearance-studio__custom-toggle" aria-expanded={customize} aria-controls="appearance-custom-controls" onClick={() => setCustomize(!customize)}>
          <SlidersHorizontal size={19} />
          <span><strong>Customize details</strong><small>Mix your own theme, palette, background and motion.</small></span>
          <ChevronDown size={18} className={customize ? 'rotate-180' : ''} />
        </button>
        {customize && <div id="appearance-custom-controls" className="appearance-studio__controls">
          <ThemeSection /><AccentSection /><BackgroundSection /><MotionSection />
        </div>}
      </div>
    </section>
  );
}
