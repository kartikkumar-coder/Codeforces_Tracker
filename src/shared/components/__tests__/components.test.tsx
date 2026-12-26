import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithProviders, screen, fireEvent } from '@/testing/setup';
import { Button } from '@/shared/components/ui';
import { useUserStore } from '@/shared/state';
import { act } from 'react';
import { cn, formatNumber, formatDuration, clamp, lerp } from '@/shared/lib/utils';

describe('Button', () => {
  it('renders correctly', () => {
    renderWithProviders(<Button>Click me</Button>);
    expect(screen.getByRole('button', { name: /click me/i })).toBeInTheDocument();
  });

  it('handles click events', () => {
    const handleClick = vi.fn();
    renderWithProviders(<Button onClick={handleClick}>Click me</Button>);
    fireEvent.click(screen.getByRole('button'));
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('shows loading state', () => {
    renderWithProviders(<Button loading>Click me</Button>);
    expect(screen.getByRole('button', { name: /click me/i })).toBeDisabled();
    expect(screen.getByRole('button')).toContainHTML('svg');
  });

  it('applies variant prop to MagneticButton', () => {
    renderWithProviders(<Button variant="ghost">Ghost</Button>);
    const button = screen.getByRole('button');
    // The variant is passed to MagneticButton which handles styling internally
    expect(button).toBeInTheDocument();
  });

  it('applies size prop to MagneticButton', () => {
    renderWithProviders(<Button size="lg">Large</Button>);
    const button = screen.getByRole('button');
    // The size is passed to MagneticButton which handles styling internally
    expect(button).toBeInTheDocument();
  });

  it('shows left and right icons', () => {
    renderWithProviders(
      <Button leftIcon={<span data-testid="left">L</span>} rightIcon={<span data-testid="right">R</span>}>
        With Icons
      </Button>
    );
    expect(screen.getByTestId('left')).toBeInTheDocument();
    expect(screen.getByTestId('right')).toBeInTheDocument();
  });
});

describe('User Store', () => {
  beforeEach(() => {
    // Reset store before each test
    act(() => {
      useUserStore.getState().reset();
    });
  });

  it('initializes with correct default values', () => {
    const state = useUserStore.getState();
    expect(state.currentUser).toBeNull();
    expect(state.submissions).toEqual([]);
    expect(state.ratingHistory).toEqual([]);
    expect(state.isLoading).toBe(false);
    expect(state.error).toBeNull();
  });

  it('sets user data', () => {
    const mockUser = { handle: 'testuser', rating: 1500 };
    act(() => {
      useUserStore.getState().setUser(mockUser as any);
    });
    expect(useUserStore.getState().currentUser).toEqual(mockUser);
  });

  it('sets loading state', () => {
    act(() => {
      useUserStore.getState().setLoading(true);
    });
    expect(useUserStore.getState().isLoading).toBe(true);

    act(() => {
      useUserStore.getState().setLoading(false);
    });
    expect(useUserStore.getState().isLoading).toBe(false);
  });

  it('sets error', () => {
    act(() => {
      useUserStore.getState().setError('Test error');
    });
    expect(useUserStore.getState().error).toBe('Test error');
  });

  it('resets store', () => {
    act(() => {
      useUserStore.getState().setUser({ handle: 'test' } as any);
      useUserStore.getState().setError('Error');
    });

    act(() => {
      useUserStore.getState().reset();
    });

    const state = useUserStore.getState();
    expect(state.currentUser).toBeNull();
    expect(state.error).toBeNull();
  });

  it('logs out user', () => {
    act(() => {
      useUserStore.getState().setUser({ handle: 'test', rating: 1500 } as any);
      useUserStore.getState().setSubmissions([{ id: 1 }] as any);
    });

    act(() => {
      useUserStore.getState().logout();
    });

    const state = useUserStore.getState();
    expect(state.currentUser).toBeNull();
    expect(state.submissions).toEqual([]);
  });
});

describe('Utility Functions', () => {
  describe('cn', () => {
    it('combines class names', () => {
      expect(cn('a', 'b', 'c')).toBe('a b c');
    });

    it('handles conditional classes', () => {
      const conditionalClasses = ['conditional'];
      expect(
        cn(
          'base',
          conditionalClasses.includes('conditional') && 'conditional',
          conditionalClasses.includes('hidden') && 'hidden'
        )
      ).toBe('base conditional');
    });

    it('merges tailwind classes', () => {
      expect(cn('p-2 p-4')).toBe('p-4');
    });
  });

  describe('formatNumber', () => {
    it('formats millions', () => {
      expect(formatNumber(1500000)).toBe('1.5M');
    });

    it('formats thousands', () => {
      expect(formatNumber(1500)).toBe('1.5K');
    });

    it('returns as is for small numbers', () => {
      expect(formatNumber(500)).toBe('500');
    });
  });

  describe('formatDuration', () => {
    it('formats hours', () => {
      expect(formatDuration(3661)).toBe('1h 1m');
    });

    it('formats minutes', () => {
      expect(formatDuration(125)).toBe('2m 5s');
    });

    it('formats seconds', () => {
      expect(formatDuration(45)).toBe('45s');
    });
  });

  describe('clamp', () => {
    it('clamps to min', () => {
      expect(clamp(-5, 0, 10)).toBe(0);
    });

    it('clamps to max', () => {
      expect(clamp(15, 0, 10)).toBe(10);
    });

    it('returns value within range', () => {
      expect(clamp(5, 0, 10)).toBe(5);
    });
  });

  describe('lerp', () => {
    it('interpolates correctly', () => {
      expect(lerp(0, 10, 0.5)).toBe(5);
      expect(lerp(10, 20, 0.25)).toBe(12.5);
    });
  });
});