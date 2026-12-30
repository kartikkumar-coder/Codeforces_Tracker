import { describe, expect, it } from 'vitest';
import { isLandingPage, landingPage } from '@/features/practice/model/landingPage';

const origin = 'https://tracker.example';

describe('consented landing categories', () => {
  it('uses the initial document or a same-origin lesson handoff without retaining URLs', () => {
    expect(landingPage('/?private=secret', origin, '')).toBe('home');
    expect(landingPage('/practice?topic=graphs', origin, 'https://elsewhere.example/private')).toBe('practice');
    expect(landingPage('/practice?topic=graphs', origin, origin + '/topics/graphs/?private=secret')).toBe('topic:graphs');
    expect(landingPage('/practice', origin, origin + '/topics/')).toBe('topics');
    expect(landingPage('/topics/binary-search/', origin, '')).toBe('topic:binary-search');
    expect(landingPage('/topics/unknown/', origin, '')).toBe('other');
    expect(landingPage('https://elsewhere.example/topics/graphs/', origin, '')).toBe('other');
    expect(landingPage('/practice', origin, 'not a URL')).toBe('other');
  });

  it('accepts only bounded categories', () => {
    for (const value of ['home', 'practice', 'topics', 'other', 'topic:graphs']) expect(isLandingPage(value)).toBe(true);
    for (const value of [null, '/topics/graphs/', 'topic:unknown', 'https://example.test', 'home?secret']) {
      expect(isLandingPage(value)).toBe(false);
    }
  });
});
