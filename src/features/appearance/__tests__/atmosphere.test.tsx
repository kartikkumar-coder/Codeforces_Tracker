import { describe, expect, it } from 'vitest';
import { render } from '@/testing/setup';
import { Atmosphere, type AtmosphereId, type MotionLevel } from '@/features/appearance/components/Atmosphere';
import { AtmospherePreview } from '@/features/appearance/components/AtmospherePreview';

const LAYER_COUNTS: Record<AtmosphereId, number> = {
  meridian: 4,
  strata: 4,
  blueprint: 3,
  nebula: 4,
  contour: 3,
  aurora: 2,
  circuit: 2,
  prism: 2,
  paper: 2,
  void: 0,
};

const ATMOSPHERE_IDS = Object.keys(LAYER_COUNTS) as AtmosphereId[];

function rootOf(container: HTMLElement): HTMLElement {
  const root = container.querySelector('.atmosphere');
  expect(root).not.toBeNull();
  return root as HTMLElement;
}

describe('Atmosphere', () => {
  it('renders the root with the frozen class, attributes and aria state', () => {
    const { container } = render(<Atmosphere atmosphere="meridian" motion="full" />);
    const root = rootOf(container);

    expect(root.classList.contains('atmosphere')).toBe(true);
    expect(root.getAttribute('data-atmosphere')).toBe('meridian');
    expect(root.getAttribute('data-motion')).toBe('full');
    expect(root.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps the caller class alongside the atmosphere class', () => {
    const { container } = render(
      <Atmosphere atmosphere="strata" motion="subtle" className="custom-host" />
    );
    const root = rootOf(container);

    expect(root.classList.contains('atmosphere')).toBe(true);
    expect(root.classList.contains('custom-host')).toBe(true);
    expect(root.getAttribute('data-motion')).toBe('subtle');
  });

  it.each(ATMOSPHERE_IDS)('renders the specified layer count for %s', (atmosphere) => {
    const { container } = render(<Atmosphere atmosphere={atmosphere} motion="off" />);
    const root = rootOf(container);
    const layers = root.querySelectorAll('.atmosphere__layer');

    expect(layers).toHaveLength(LAYER_COUNTS[atmosphere]);
    expect(root.children).toHaveLength(LAYER_COUNTS[atmosphere]);
  });

  it.each(ATMOSPHERE_IDS)('numbers the %s layers 0..n-1 in order', (atmosphere) => {
    const { container } = render(<Atmosphere atmosphere={atmosphere} motion="off" />);
    const layers = Array.from(rootOf(container).querySelectorAll('.atmosphere__layer'));

    expect(layers.map((layer) => layer.getAttribute('data-layer'))).toEqual(
      layers.map((_, index) => String(index))
    );
  });

  it('renders the void atmosphere as a childless root', () => {
    const { container } = render(<Atmosphere atmosphere="void" motion="off" />);
    const root = rootOf(container);

    expect(root.childElementCount).toBe(0);
    expect(root.innerHTML).toBe('');
  });

  it.each(ATMOSPHERE_IDS)('renders no canvas for %s', (atmosphere) => {
    const { container } = render(<Atmosphere atmosphere={atmosphere} motion="full" />);

    expect(container.querySelectorAll('canvas')).toHaveLength(0);
  });

  it('renders nothing but the root element and its layers', () => {
    const { container } = render(<Atmosphere atmosphere="blueprint" motion="off" />);
    const root = rootOf(container);

    expect(root.parentElement).toBe(container);
    expect(root.querySelectorAll(':scope > *')).toHaveLength(3);
    Array.from(root.children).forEach((child) => {
      expect(child.tagName).toBe('DIV');
      expect(child.className).toBe('atmosphere__layer');
      expect(child.childElementCount).toBe(0);
      expect(child.textContent).toBe('');
    });
  });

  it('renders every motion level on the root without changing the structure', () => {
    const motions: MotionLevel[] = ['full', 'subtle', 'off'];

    motions.forEach((motion) => {
      const { container } = render(<Atmosphere atmosphere="nebula" motion={motion} />);
      const root = rootOf(container);

      expect(root.getAttribute('data-motion')).toBe(motion);
      expect(root.querySelectorAll('.atmosphere__layer')).toHaveLength(4);
    });
  });
});

describe('AtmospherePreview', () => {
  it('renders the real atmosphere with motion off inside a clipped frame', () => {
    const { container } = render(<AtmospherePreview atmosphere="contour" />);
    const frame = container.querySelector('[data-atmosphere-preview="contour"]');
    expect(frame).not.toBeNull();

    const root = rootOf(container);
    expect(root.getAttribute('data-atmosphere')).toBe('contour');
    expect(root.getAttribute('data-motion')).toBe('off');
    expect(root.querySelectorAll('.atmosphere__layer')).toHaveLength(3);
    expect(container.querySelectorAll('canvas')).toHaveLength(0);
  });

  it('sizes the frame and clips its overflow', () => {
    const { container } = render(<AtmospherePreview atmosphere="meridian" />);
    const frame = container.querySelector('[data-atmosphere-preview="meridian"]') as HTMLElement;

    expect(frame.classList.contains('h-16')).toBe(true);
    expect(frame.classList.contains('w-full')).toBe(true);
    expect(frame.classList.contains('overflow-hidden')).toBe(true);
  });
});
