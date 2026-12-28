import { describe, expect, it } from 'vitest';
import { parsePracticeSelection, practiceSelectionFromLocation, requestedTopic, requestedTopicLevel, updateTopicRequest } from '@/features/practice/model/topicRequest';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { PRACTICE_TOPIC_IDS } from '@/features/practice/model/topicIds';

describe('public topic practice requests', () => {
  it('keeps the lightweight route IDs in sync with the curriculum', () => {
    expect([...PRACTICE_TOPIC_IDS].sort()).toEqual(PRACTICE_TOPICS.map(topic => topic.id).sort());
  });

  it('accepts only curated topics on the Practice route', () => {
    expect(requestedTopic('/practice', '?topic=prefix-sums')).toBe('prefix-sums');
    expect(requestedTopic('/practice/', '?topic=unknown')).toBeNull();
    expect(requestedTopic('/practice', '?topic=%2Fother')).toBeNull();
    expect(requestedTopic('/settings', '?topic=prefix-sums')).toBeNull();
  });

  it('records explicit choices on ordinary and linked Practice URLs and preserves other URL state', () => {
    window.history.replaceState({ page: 'practice' }, '', '/practice?topic=prefix-sums&source=lesson#guide');
    try {
      updateTopicRequest('binary-search');
      expect(window.location.search).toBe('?topic=binary-search&source=lesson');
      expect(window.location.hash).toBe('#guide');
      expect(window.history.state).toEqual({ page: 'practice' });
      updateTopicRequest(null);
      expect(window.location.search).toBe('?source=lesson');
      updateTopicRequest('implementation');
      expect(window.location.search).toBe('?source=lesson&topic=implementation');
      updateTopicRequest('implementation', 'developing');
      expect(window.location.search).toBe('?source=lesson&topic=implementation&level=developing');
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it('validates history selections and ignores malformed or unrelated locations', () => {
    expect(parsePracticeSelection({ topicId: 'prefix-sums', level: 'advanced' }))
      .toEqual({ topicId: 'prefix-sums', level: 'advanced' });
    for (const value of [null, {}, { topicId: 'unknown' }, { topicId: 'prefix-sums', level: '/settings' },
      { topicId: 'prefix-sums', level: null }]) expect(parsePracticeSelection(value)).toBeNull();
    expect(practiceSelectionFromLocation('/practice/', '?topic=prefix-sums&level=foundation'))
      .toEqual({ topicId: 'prefix-sums', level: 'foundation' });
    expect(practiceSelectionFromLocation('/practice', '?topic=prefix-sums&level=unknown')).toBeNull();
    expect(practiceSelectionFromLocation('/solve/1/A', '?topic=prefix-sums')).toBeNull();
    expect(practiceSelectionFromLocation('/practice', '')).toBeNull();
  });

  it('accepts only known levels attached to a valid Practice topic', () => {
    expect(requestedTopicLevel('/practice', '?topic=prefix-sums&level=foundation')).toBe('foundation');
    expect(requestedTopicLevel('/practice/', '?topic=prefix-sums&level=developing')).toBe('developing');
    for (const search of ['?topic=unknown&level=foundation', '?level=advanced', '?topic=prefix-sums&level=unknown']) {
      expect(requestedTopicLevel('/practice', search)).toBeNull();
    }
    expect(requestedTopicLevel('/settings', '?topic=prefix-sums&level=foundation')).toBeNull();
  });

  it('updates or clears the level when the learner changes the linked topic or level', () => {
    window.history.replaceState({}, '', '/practice?topic=prefix-sums&level=foundation&source=lesson#practice-topic-problems');
    try {
      updateTopicRequest('prefix-sums', 'developing');
      expect(window.location.search).toBe('?topic=prefix-sums&level=developing&source=lesson');
      updateTopicRequest('binary-search');
      expect(window.location.search).toBe('?topic=binary-search&source=lesson');
      updateTopicRequest('binary-search', 'advanced');
      updateTopicRequest(null);
      expect(window.location.search).toBe('?source=lesson');
      expect(window.location.hash).toBe('#practice-topic-problems');
    } finally { window.history.replaceState({}, '', '/'); }
  });
});
