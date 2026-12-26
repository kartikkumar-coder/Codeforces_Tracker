import { useId } from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { useTheme } from '@/shared/hooks/useTheme';
import { useReducedMotion } from '@/shared/hooks/useReducedMotion';
import { ATMOSPHERES, MOTION_LEVELS, type MotionLevel } from '@/shared/theme/appearance';
import { colorSchemeList, type ColorSchemeName } from '@/shared/theme/colorSchemes';
import { AtmospherePreview } from '@/features/appearance/components/AtmospherePreview';

const MOTION_DESCRIPTIONS: Record<MotionLevel, string> = {
  full: 'Every layer drifts, breathes and sweeps.',
  subtle: 'Only the primary layer drifts; the rest hold still.',
  off: 'A still field. Nothing animates.',
};

const SURFACE = 'rounded-xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))]/60 p-3 transition-colors';
const CHECKED = 'peer-checked:border-[rgb(var(--primary))] peer-checked:bg-[rgb(var(--primary))]/10';
const FOCUS = 'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[rgb(var(--primary))]';

function Legend({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <legend id={id} className="mb-2 text-sm font-medium text-[rgb(var(--foreground))]">
      {children}
    </legend>
  );
}

export function BackgroundSection() {
  const { atmosphere, setAtmosphere } = useTheme();
  const legendId = useId();
  const instanceId = useId();
  const groupName = `appearance-atmosphere-${instanceId}`;

  return (
    <fieldset role="radiogroup" aria-labelledby={legendId}>
      <Legend id={legendId}>Background</Legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {ATMOSPHERES.map(spec => {
          const selected = atmosphere === spec.id;
          return (
            <label key={spec.id} className="block cursor-pointer">
              <input
                type="radio"
                name={groupName}
                value={spec.id}
                checked={selected}
                onChange={() => setAtmosphere(spec.id)}
                className="peer sr-only"
              />
              <span className={`flex flex-col gap-2 ${SURFACE} ${CHECKED} ${FOCUS}`}>
                <AtmospherePreview atmosphere={spec.id} className="rounded-lg border border-[rgb(var(--card-border))]" />
                <span className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-[rgb(var(--foreground))]">{spec.label}</span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-[rgb(var(--primary))]" aria-hidden="true" />}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function MotionSection() {
  const { motion, effectiveMotion, setMotion } = useTheme();
  const osPrefersReduced = useReducedMotion();
  const legendId = useId();
  const instanceId = useId();
  const groupName = `appearance-motion-${instanceId}`;

  return (
    <fieldset role="radiogroup" aria-labelledby={legendId}>
      <Legend id={legendId}>Motion</Legend>

      {osPrefersReduced && (
        <p role="status" className="mb-3 rounded-lg border border-[rgb(var(--warning))]/40 bg-[rgb(var(--warning))]/10 px-3 py-2 text-sm text-[rgb(var(--foreground))]">
          Your system asks for reduced motion, so animation is off regardless of this setting.
        </p>
      )}

      <div className="space-y-2">
        {MOTION_LEVELS.map(spec => {
          const selected = motion === spec.id;
          return (
            <label key={spec.id} className="block cursor-pointer">
              <input
                type="radio"
                name={groupName}
                value={spec.id}
                checked={selected}
                onChange={() => setMotion(spec.id)}
                className="peer sr-only"
              />
              <span className={`flex items-start gap-3 ${SURFACE} ${CHECKED} ${FOCUS}`}>
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[rgb(var(--muted-foreground))] peer-checked:border-[rgb(var(--primary))]">
                  {selected && <span className="h-2 w-2 rounded-full bg-[rgb(var(--primary))]" />}
                </span>
                <span className="flex flex-col">
                  <span className="text-sm font-medium text-[rgb(var(--foreground))]">{spec.label}</span>
                  <span className="text-sm text-[rgb(var(--muted-foreground))]">{MOTION_DESCRIPTIONS[spec.id]}</span>
                </span>
              </span>
            </label>
          );
        })}
      </div>

      <p className="mt-2 text-xs text-[rgb(var(--muted-foreground))]">
        Effective motion: <span className="font-medium text-[rgb(var(--foreground))]">{effectiveMotion}</span>
      </p>
    </fieldset>
  );
}

export function AccentSection() {
  const { colorScheme, setColorScheme } = useTheme();
  const legendId = useId();
  const instanceId = useId();
  const groupName = `appearance-accent-${instanceId}`;

  return (
    <fieldset role="radiogroup" aria-labelledby={legendId}>
      <Legend id={legendId}>Accent</Legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {colorSchemeList.map(scheme => {
          const selected = colorScheme === scheme.name;
          return (
            <label key={scheme.name} className="block cursor-pointer">
              <input
                type="radio"
                name={groupName}
                value={scheme.name}
                checked={selected}
                onChange={() => setColorScheme(scheme.name as ColorSchemeName)}
                className="peer sr-only"
              />
              <span className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${CHECKED} ${FOCUS}`}>
                <span className="text-sm text-[rgb(var(--foreground))]">{scheme.label}</span>
                <span className="flex items-center gap-1">
                  <span className="h-4 w-4 rounded" style={{ backgroundColor: scheme.preview.primary }} />
                  <span className="h-4 w-4 rounded" style={{ backgroundColor: scheme.preview.accent }} />
                </span>
                {selected && <Check className="h-4 w-4 shrink-0 text-[rgb(var(--primary))]" aria-hidden="true" />}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ThemeSection() {
  const { theme, setLightTheme, setDarkTheme } = useTheme();
  const legendId = useId();
  const instanceId = useId();
  const groupName = `appearance-theme-${instanceId}`;

  return (
    <fieldset role="radiogroup" aria-labelledby={legendId}>
      <Legend id={legendId}>Theme</Legend>
      <div className="grid grid-cols-2 gap-3">
        {([
          { id: 'light', label: 'Light', icon: Sun, apply: setLightTheme },
          { id: 'dark', label: 'Dark', icon: Moon, apply: setDarkTheme },
        ] as const).map(option => {
          const selected = theme === option.id;
          const Icon = option.icon;
          return (
            <label key={option.id} className="block cursor-pointer">
              <input
                type="radio"
                name={groupName}
                value={option.id}
                checked={selected}
                onChange={option.apply}
                className="peer sr-only"
              />
              <span className={`flex items-center gap-3 ${SURFACE} ${CHECKED} ${FOCUS}`}>
                <Icon className="h-5 w-5 text-[rgb(var(--muted-foreground))]" aria-hidden="true" />
                <span className="text-sm font-medium text-[rgb(var(--foreground))]">{option.label}</span>
                {selected && <Check className="ml-auto h-4 w-4 text-[rgb(var(--primary))]" aria-hidden="true" />}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function AppearancePanel() {
  return (
    <div className="space-y-5">
      <BackgroundSection />
      <MotionSection />
      <ThemeSection />
      <AccentSection />
    </div>
  );
}
